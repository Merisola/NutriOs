import { store, UI, seed, persist, QUEUE_KEY, KEY } from './state.js';
import { supabase, hasSupabase, getSession } from './supabase.js';
import { render } from './render.js';
import { iso, todayISO, toast, uuid } from './utils.js';

let queue = loadQueue();
let baseline = null;
let applyingRemote = false;

/* One remote operation at a time: polling, sign-in sync, and refresh must not race. */
let remoteLock = Promise.resolve();
let refreshTimer = 0;
let refreshLoop = 0;
let flushLoop = 0;
let listenersBound = false;
let authSub = null;
const TEST_MODE = import.meta.env.MODE === 'smoke';

function withRemoteLock(fn) {
  const next = remoteLock.then(fn, fn);
  remoteLock = next.then(() => {}, () => {});
  return next;
}

function loadQueue() {
  try { return JSON.parse(localStorage.getItem(QUEUE_KEY)) || []; } catch (e) { return []; }
}
function saveQueue() {
  try { localStorage.setItem(QUEUE_KEY, JSON.stringify(queue)); } catch (e) { /* ignore */ }
  updateStatus();
}
function updateStatus() {
  if (!hasSupabase) { store.syncStatus = 'Local mode — data stays in this browser.'; return; }
  if (!store.auth.user) { store.syncStatus = queue.length ? `Signed out — ${queue.length} change(s) waiting.` : 'Signed out — data stays local.'; return; }
  store.syncStatus = queue.length ? `${queue.length} change(s) waiting to sync.` : 'All changes synced.';
}
function now() { return new Date().toISOString(); }
function uid() { return store.auth.user?.id || null; }
const j = v => JSON.stringify(v ?? null);

/* ---- queue operations ---- */
function enqueue(op) {
  const owner = uid();
  if (!owner) return;
  const qid = uuid();
  queue.push({ qid, owner, ...op });
  saveQueue();
}

function profilePayload(S) {
  return {
    user_id: uid(),
    goals: S.goals,
    theme: S.theme,
    prefs: {
      motto: S.motto, name: S.name, avoid: S.avoid, remind: S.remind, waterGoal: S.waterGoal,
      scale: S.scale, radius: S.radius, dark: S.dark, compact: S.compact, exact: S.exact,
      simple: S.simple, hide: S.hide, start: S.start, water: S.water, checkins: S.checkins,
      energy: S.energy, reason: S.reason, streak: S.streak, best: S.best, lastLog: S.lastLog,
      fast: S.fast, pick: S.pick, hist: S.hist, log: S.log, spice: S.spice, goalW: S.goalW,
      timezone: S.timezone,
      mcp: { ...(S.mcp || {}), token: undefined }
    }
  };
}

function mealRow(m) {
  return {
    id: m.id, user_id: uid(), date: m.date || iso(new Date()), slot: m.slot, min: m.min,
    text: m.text, p: m.p, c: m.c, f: m.f, items: m.items || [], icon: m.icon,
    photo_path: m.photo_path || null, ing: m.ing || null, note: m.note || null,
    unk: m.unk || [], reason: m.reason || 'Fuel', updated_at: now()
  };
}

function snapshot(S) {
  return {
    profile: j({ goals: S.goals, theme: S.theme, prefs: profilePayload(S).prefs }),
    meals: new Map(S.meals.map(m => [m.id, j(m)])),
    weights: new Map(S.weights.map(w => [w.d, j(w)])),
    pantry: new Map(S.pantry.map(x => [x, x])),
    shop: new Map(S.shop.map((x, i) => [x.id || ('legacy' + i), j(x)])),
    plan: new Map(S.plan.map(p => [p.slot, j(p)])),
    foods: new Map((S.foods || []).map(f => [f.n.toLowerCase(), j(f)])),
    recipes: new Map((S.mine || []).map(r => [r.n.toLowerCase(), j(r)])),
    skip: new Map((S.skip || []).map(k => [k.toLowerCase(), k]))
  };
}

function diff(prev, next, S) {
  const ops = [];
  const T = now();
  if (prev.profile !== next.profile) {
    ops.push({ table: 'profiles', type: 'upsert', data: { ...profilePayload(S), updated_at: T }, onConflict: 'user_id' });
  }
  for (const [id, json] of next.meals) {
    if (prev.meals.get(id) !== json) {
      const m = S.meals.find(x => x.id === id);
      ops.push({ table: 'meals', type: 'upsert', data: mealRow(m), onConflict: 'id' });
    }
  }
  for (const id of prev.meals.keys()) {
    if (!next.meals.has(id)) ops.push({ table: 'meals', type: 'update', match: { user_id: uid(), id }, data: { deleted_at: T, updated_at: T } });
  }
  for (const [d, json] of next.weights) {
    if (prev.weights.get(d) !== json) {
      const w = S.weights.find(x => x.d === d);
      ops.push({ table: 'weights', type: 'upsert', data: { user_id: uid(), date: w.d, kg: w.kg, updated_at: T }, onConflict: 'user_id,date' });
    }
  }
  for (const d of prev.weights.keys()) {
    if (!next.weights.has(d)) ops.push({ table: 'weights', type: 'update', match: { user_id: uid(), date: d }, data: { deleted_at: T, updated_at: T } });
  }
  for (const [item, json] of next.pantry) {
    if (prev.pantry.get(item) !== json) ops.push({ table: 'pantry', type: 'upsert', data: { user_id: uid(), item, deleted_at: null, updated_at: T }, onConflict: 'user_id,item' });
  }
  for (const item of prev.pantry.keys()) {
    if (!next.pantry.has(item)) ops.push({ table: 'pantry', type: 'update', match: { user_id: uid(), item }, data: { deleted_at: T, updated_at: T } });
  }
  for (const [key, json] of next.shop) {
    if (prev.shop.get(key) !== json) {
      const x = S.shop.find((s, i) => (s.id || ('legacy' + i)) === key);
      if (!x.id) x.id = uuid();
      ops.push({ table: 'shop', type: 'upsert', data: { id: x.id, user_id: uid(), name: x.n, qty: x.q, done: !!x.d, deleted_at: null, updated_at: T }, onConflict: 'id' });
    }
  }
  for (const key of prev.shop.keys()) {
    if (!next.shop.has(key) && key !== 'legacyundefined') {
      const id = key.startsWith('legacy') ? null : key;
      if (id) ops.push({ table: 'shop', type: 'update', match: { user_id: uid(), id }, data: { deleted_at: T, updated_at: T } });
    }
  }
  for (const [slot, json] of next.plan) {
    if (prev.plan.get(slot) !== json) {
      const p = S.plan.find(x => x.slot === slot);
      ops.push({ table: 'plan', type: 'upsert', data: { user_id: uid(), slot, text: p.t, time: p.time, deleted_at: null, updated_at: T }, onConflict: 'user_id,slot' });
    }
  }
  for (const slot of prev.plan.keys()) {
    if (!next.plan.has(slot)) ops.push({ table: 'plan', type: 'update', match: { user_id: uid(), slot }, data: { deleted_at: T, updated_at: T } });
  }
  for (const [key, json] of next.foods) {
    if (prev.foods.get(key) !== json) {
      const f = S.foods.find(x => x.n.toLowerCase() === key);
      ops.push({ table: 'custom_foods', type: 'upsert', data: { user_id: uid(), name: f.n, p: f.p, c: f.c, f: f.f, deleted_at: null, updated_at: T }, onConflict: 'user_id,name' });
    }
  }
  for (const key of prev.foods.keys()) {
    if (!next.foods.has(key)) ops.push({ table: 'custom_foods', type: 'update', match: { user_id: uid(), name: key }, data: { deleted_at: T, updated_at: T } });
  }
  for (const [key, json] of next.recipes) {
    if (prev.recipes.get(key) !== json) {
      const r = S.mine.find(x => x.n.toLowerCase() === key);
      ops.push({
        table: 'recipes', type: 'upsert', onConflict: 'user_id,name',
        data: {
          user_id: uid(), name: r.n,
          ingredients: String(r.ing || '').split(/\s*,\s*/).filter(Boolean),
          steps: r.steps || '', p: r.p || 0, c: r.c || 0, f: r.f || 0, source: 'saved',
          deleted_at: null, updated_at: T
        }
      });
    }
  }
  for (const key of prev.recipes.keys()) {
    if (!next.recipes.has(key)) ops.push({ table: 'recipes', type: 'update', match: { user_id: uid(), name: key }, data: { deleted_at: T, updated_at: T } });
  }
  for (const [key, original] of next.skip) {
    if (!prev.skip.has(key) || prev.skip.get(key) !== original) {
      ops.push({ table: 'removed_recipes', type: 'upsert', data: { user_id: uid(), name_lower: key, deleted_at: null, updated_at: T }, onConflict: 'user_id,name_lower' });
    }
  }
  for (const key of prev.skip.keys()) {
    if (!next.skip.has(key)) ops.push({ table: 'removed_recipes', type: 'update', match: { user_id: uid(), name_lower: key }, data: { deleted_at: T, updated_at: T } });
  }
  return ops;
}

function queueChanges() {
  if (!hasSupabase || !uid() || applyingRemote) return;
  const S = store.S;
  const next = snapshot(S);
  if (!baseline) { baseline = next; return; }
  diff(baseline, next, S).forEach(enqueue);
  baseline = next;
  scheduleFlush();
}

let flushing = false;
export async function flushQueue() {
  if (!hasSupabase || !queue.length || flushing) return { ok: queue.length === 0, remaining: queue.length };
  if (typeof navigator !== 'undefined' && !navigator.onLine) { updateStatus(); return { ok: false, remaining: queue.length }; }
  const session = await getSession();
  if (!session) { updateStatus(); return { ok: false, remaining: queue.length }; }
  flushing = true;
  try {
    while (queue.length) {
      const op = queue[0];
      if (op.owner && op.owner !== uid()) {
        updateStatus();
        return { ok: false, remaining: queue.length, error: 'Queued changes belong to another account.' };
      }
      let res = await applyOp(op, false);
      if (!res.ok && res.stale) res = await applyOp(op, true);
      if (!res.ok) {
        updateStatus();
        return { ok: false, remaining: queue.length, error: res.message };
      }
      queue.shift();
      saveQueue();
    }
    store.lastSync = Date.now();
    updateStatus();
    return { ok: true, remaining: 0 };
  } finally {
    flushing = false;
  }
}

async function applyOp(op, retry) {
  let error = null;
  if (op.type === 'upsert') {
    const { error: e } = await supabase.from(op.table).upsert(op.data, { onConflict: op.onConflict });
    error = e;
  } else if (op.type === 'update') {
    const { error: e } = await supabase.from(op.table).update(op.data).match(op.match);
    error = e;
  } else if (op.type === 'updateAll') {
    const { error: e } = await supabase.from(op.table).update(op.data).eq('user_id', op.user_id || uid());
    error = e;
  } else if (op.type === 'delete') {
    const { error: e } = await supabase.from(op.table).delete().match(op.match);
    error = e;
  }
  if (!error) return { ok: true };
  const msg = String(error.message || '');
  const stale = error.code === '40001' || /stale update/i.test(msg);
  if (stale && !retry) {
    await mergeServerRow(op);
    return { ok: false, stale: true, message: msg };
  }
  return { ok: false, message: msg };
}

async function mergeServerRow(op) {
  const keys = op.onConflict ? op.onConflict.split(',').map(k => k.trim()) : [];
  const match = op.match || (keys.length
    ? Object.fromEntries(keys.map(k => [k, op.data?.[k]]))
    : op.table === 'profiles' ? { user_id: uid() } : op.data?.id ? { id: op.data.id } : null);
  if (!match || Object.values(match).some(v => v == null)) return;
  try {
    const { data } = await supabase.from(op.table).select('*').match(match).limit(1).maybeSingle();
    if (!data) return;
    const merged = { ...op.data, ...data, updated_at: now() };
    for (const [k, v] of Object.entries(op.data || {})) {
      if (Array.isArray(v) && Array.isArray(data[k])) merged[k] = [...new Set([...data[k], ...v])];
    }
    /* A retried delete must stay a delete even though the server row is newer. */
    if (op.data?.deleted_at) merged.deleted_at = op.data.deleted_at;
    op.data = merged;
    if (op.match) op.match = { ...op.match };
  } catch (e) { /* leave op as-is */ }
}

let flushTimer = 0;
function scheduleFlush() {
  clearTimeout(flushTimer);
  flushTimer = setTimeout(() => { flushQueue(); }, 400);
}

export function clearQueue() {
  queue = [];
  saveQueue();
}

/* Explicit reset: mark every server table row deleted before the fresh seed is uploaded. */
export function clearRemoteData() {
  if (!hasSupabase || !uid()) return;
  const T = now();
  const owner = uid();
  for (const table of ['meals', 'weights', 'pantry', 'shop', 'plan', 'custom_foods', 'recipes', 'removed_recipes']) {
    enqueue({ table, type: 'updateAll', user_id: owner, data: { deleted_at: T, updated_at: T } });
  }
  scheduleFlush();
}

/* ---- remote load ---- */
export function syncFromRemote() {
  return withRemoteLock(syncFromRemoteInner);
}

async function syncFromRemoteInner() {
  if (!hasSupabase) return { ok: false, error: 'Supabase is not configured.' };
  const session = await getSession();
  if (!session?.user) return { ok: false, error: 'Signed out.' };
  store.auth = { session, user: session.user };
  if (baseline) queueChanges();
  await flushQueue();
  if (queue.length) {
    store.syncStatus = `${queue.length} offline change(s) pending — local data kept.`;
    render();
    return { ok: false, error: 'Pending changes not sent.' };
  }
  const uidv = session.user.id;
  let profile = null;
  let profileLookupFailed = false;
  try {
    const { data, error } = await supabase.from('profiles').select('*').eq('user_id', uidv).maybeSingle();
    if (error) throw error;
    profile = data;
  } catch (e) {
    /* Network/RLS failure is not "new account": never queue local rows from an empty guess. */
    profileLookupFailed = true;
  }
  if (profileLookupFailed) {
    store.syncStatus = 'Could not reach the cloud. Local data kept.';
    render();
    return { ok: false, error: 'Cloud unavailable.' };
  }
  if (!profile) {
    queueChangesFromEmpty();
    await flushQueue();
    try {
      const { data } = await supabase.from('profiles').select('*').eq('user_id', uidv).maybeSingle();
      profile = data;
    } catch (e) { /* ignore */ }
  }
  if (!profile) {
    store.syncStatus = 'Could not load the cloud profile. Local data kept.';
    render();
    return { ok: false, error: 'No profile.' };
  }
  try {
    const [meals, weights, pantry, shop, plan, foods, recipes, removed] = await Promise.all([
      supabase.from('meals').select('*').gte('date', iso(new Date(Date.now() - 14 * 864e5))).order('min'),
      supabase.from('weights').select('*').order('date'),
      supabase.from('pantry').select('*'),
      supabase.from('shop').select('*'),
      supabase.from('plan').select('*'),
      supabase.from('custom_foods').select('*'),
      supabase.from('recipes').select('*'),
      supabase.from('removed_recipes').select('*')
    ]);
    const S = seed();
    const day = todayISO();
    S.date = day;
    S.goals = profile.goals || S.goals;
    S.theme = profile.theme || S.theme;
    const p = profile.prefs || {};
    for (const k of ['motto', 'name', 'avoid', 'remind', 'waterGoal', 'scale', 'radius', 'dark', 'compact', 'exact', 'simple', 'hide', 'start', 'water', 'checkins', 'energy', 'reason', 'streak', 'best', 'lastLog', 'fast', 'pick', 'hist', 'log', 'spice', 'goalW', 'timezone']) {
      if (p[k] !== undefined) S[k] = p[k];
    }
    S.timezone = S.timezone || p.timezone || 'UTC';
    if (p.mcp) S.mcp = { ...S.mcp, ...p.mcp, token: store.S?.mcp?.token || '' };
    /* Legacy saves may carry "Fri Dec 11 2026" in history; keep it historical, not today. */
    S.log = (Array.isArray(S.log) ? S.log : [])
      .map(x => ({ ...x, d: isoDay(x.d) }))
      .filter(x => x.d);
    S.meals = (meals.data || []).filter(m => !m.deleted_at && m.date === day).map(remoteMeal);
    S.weights = (weights.data || []).filter(w => !w.deleted_at).map(w => ({ d: w.date, kg: +w.kg }));
    S.pantry = (pantry.data || []).filter(x => !x.deleted_at).map(x => x.item);
    S.shop = (shop.data || []).filter(x => !x.deleted_at).map(x => ({ id: x.id, n: x.name, q: x.qty, d: !!x.done }));
    S.plan = (plan.data || []).filter(x => !x.deleted_at).map(x => ({ slot: x.slot, t: x.text, time: x.time }));
    S.foods = (foods.data || []).filter(x => !x.deleted_at).map(x => ({ n: x.name, p: +x.p, c: +x.c, f: +x.f }));
    S.mine = (recipes.data || []).filter(x => !x.deleted_at).map(x => ({ n: x.name, ing: (x.ingredients || []).join(', '), steps: x.steps || '', p: +x.p, c: +x.c, f: +x.f }));
    S.skip = (removed.data || []).filter(x => !x.deleted_at).map(x => x.name_lower);
    const old = (meals.data || []).filter(m => !m.deleted_at && m.date !== day).map(m => ({ d: m.date, slot: m.slot, items: m.items || [] }));
    if (old.length) {
      const merged = [...(S.log || []), ...old];
      const seen = new Set();
      S.log = merged.filter(x => {
        const key = x.d + '|' + x.slot + '|' + (x.items || []).join(',');
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }).slice(-400);
    }
    /* History means before today. Drop rows stranded there by the old date bug. */
    S.log = (S.log || []).filter(x => x.d && x.d < day).slice(-400);
    const backup = localStorage.getItem(KEY) || '';
    if (backup) {
      try { localStorage.setItem(KEY + '.backup.' + Date.now(), backup); } catch (e) { /* ignore */ }
    }
    applyingRemote = true;
    try {
      store.S = S;
      persist();
      store.lastSync = Date.now();
      updateStatus();
      if (!queue.length) store.syncStatus = 'All changes synced.';
      render();
      baseline = snapshot(S);
    } finally {
      applyingRemote = false;
    }
    /* Seed the server timezone once; MCP uses it to date meals in local time. */
    if (!p.timezone && S.timezone) {
      enqueue({ table: 'profiles', type: 'upsert', data: { ...profilePayload(S), updated_at: now() }, onConflict: 'user_id' });
      scheduleFlush();
    }
    return { ok: true };
  } catch (e) {
    applyingRemote = false;
    store.syncStatus = 'Cloud load failed — local data kept.';
    render();
    return { ok: false, error: e?.message || 'Cloud load failed.' };
  }
}

function remoteMeal(m) {
  return {
    id: m.id, date: m.date, slot: m.slot, min: m.min, text: m.text, p: +m.p, c: +m.c, f: +m.f,
    items: m.items || [], icon: m.icon || '🍽️', ing: m.ing || '', note: m.note || '',
    unk: m.unk || [], reason: m.reason || 'Fuel', photo_path: m.photo_path
  };
}

function isoDay(v) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(v || ''))) return String(v);
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '' : iso(d);
}

const MEAL_KEYS = ['date', 'slot', 'min', 'text', 'p', 'c', 'f', 'items', 'icon', 'photo_path', 'ing', 'note', 'unk', 'reason'];
function sameMeal(a, b) {
  return MEAL_KEYS.every(k => JSON.stringify(a[k] ?? null) === JSON.stringify(b[k] ?? null));
}

/* Pull today's additions/edits/deletes without replacing the local state.
   Merge by meal id and weight date; never by text/slot/time. */
let refreshBusy = false;
export function refreshFromRemote(opts = {}) {
  if (refreshBusy) return Promise.resolve({ ok: false, error: 'A refresh is already running.' });
  refreshBusy = true;
  return withRemoteLock(() => refreshFromRemoteInner(opts)).finally(() => { refreshBusy = false; });
}

async function refreshFromRemoteInner({ quiet = true, flush = false } = {}) {
  if (!hasSupabase || !store.S) return { ok: false, error: 'Supabase is not configured.' };
  if (!uid()) return { ok: false, error: 'Signed out.' };
  if (typeof navigator !== 'undefined' && !navigator.onLine) return { ok: false, error: 'Offline.' };

  /* Midnight: rebuild the day through the normal cloud load. Diffing yesterday's
     meals away would queue deletions for food the user did not remove. */
  if (store.S.date !== todayISO()) return syncFromRemoteInner();

  if (queue.length) {
    if (!flush) return { ok: false, error: 'Local changes are still queued.' };
    const f = await flushQueue();
    if (!f.ok || queue.length) return { ok: false, error: f.error || 'Changes are still queued.' };
  }
  if (flushing) return { ok: false, error: 'A sync is already in progress.' };

  const session = await getSession();
  if (!session?.user) return { ok: false, error: 'Signed out.' };

  try {
    const day = todayISO();
    const [mealsRes, weightsRes, profileRes] = await Promise.all([
      supabase.from('meals').select('*').eq('date', day).order('min'),
      supabase.from('weights').select('*').order('date'),
      supabase.from('profiles').select('prefs').eq('user_id', session.user.id).maybeSingle()
    ]);
    if (mealsRes.error) throw mealsRes.error;
    if (weightsRes.error) throw weightsRes.error;

    /* A local save can land while the request is in flight. Let the queue handle it first. */
    if (queue.length || flushing) return { ok: false, error: 'Local changes are still queued.' };
    if (store.S.date !== todayISO()) return syncFromRemoteInner();

    const S = store.S;
    let changed = false;
    let added = 0;

    /* Meals: stable id match. Explicit soft-deletes are authoritative; absence is not. */
    const byId = new Map(S.meals.map(m => [m.id, m]));
    for (const row of mealsRes.data || []) {
      const local = byId.get(row.id);
      if (row.deleted_at) {
        if (local) {
          S.meals = S.meals.filter(m => m.id !== row.id);
          byId.delete(row.id);
          changed = true;
        }
        continue;
      }
      const fresh = remoteMeal(row);
      if (!local) {
        S.meals.push(fresh);
        byId.set(fresh.id, fresh);
        added++;
        changed = true;
      } else if (!sameMeal(local, fresh)) {
        /* Queue is empty, so local edits already reached the server; remote wins. */
        Object.assign(local, fresh, { photo: local.photo });
        changed = true;
      }
    }
    S.meals.sort((a, b) => (a.min ?? 0) - (b.min ?? 0));

    /* Weights: unique by date, not by value. */
    const wmap = new Map(S.weights.map(w => [w.d, w]));
    for (const row of weightsRes.data || []) {
      const local = wmap.get(row.date);
      if (row.deleted_at) {
        if (local) {
          S.weights = S.weights.filter(w => w.d !== row.date);
          wmap.delete(row.date);
          changed = true;
        }
        continue;
      }
      if (!local) {
        const w = { d: row.date, kg: +row.kg };
        S.weights.push(w);
        wmap.set(w.d, w);
        changed = true;
      } else if (Number(local.kg) !== Number(row.kg)) {
        local.kg = +row.kg;
        changed = true;
      }
    }
    S.weights.sort((a, b) => a.d.localeCompare(b.d));

    const remoteTz = profileRes.data?.prefs?.timezone;
    if (remoteTz && S.timezone !== remoteTz) {
      S.timezone = remoteTz;
      changed = true;
    }

    if (changed) {
      applyingRemote = true;
      try {
        persist();
        render();
        baseline = snapshot(S);
      } finally {
        applyingRemote = false;
      }
    }

    store.lastSync = Date.now();
    updateStatus();
    if (!queue.length) store.syncStatus = 'All changes synced.';
    if (!changed && !quiet) render();
    if (added) toast(added === 1 ? 'New meal synced from another device.' : `${added} new meals synced.`);
    return { ok: true, added, changed };
  } catch (e) {
    if (!quiet) {
      store.syncStatus = 'Cloud refresh failed — local data kept.';
      render();
    }
    return { ok: false, error: e?.message || 'Cloud refresh failed.' };
  }
}

/* One timer each: scheduleRefresh replaces its pending timeout, and the loop
   is always cleared before a new one starts. */
export function scheduleRefresh(delay = 900) {
  if (!hasSupabase || !store.auth.user) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    refreshTimer = 0;
    if (document.visibilityState === 'visible') refreshFromRemote({ quiet: true });
  }, delay);
}

function startRefreshLoop() {
  stopRefreshLoop();
  if (!hasSupabase || !store.auth.user) return;
  refreshLoop = setInterval(() => {
    if (document.visibilityState === 'visible') scheduleRefresh(0);
  }, 15000);
  flushLoop = setInterval(() => {
    if (document.visibilityState === 'visible' && queue.length) flushQueue();
  }, 30000);
}

function stopRefreshLoop() {
  clearInterval(refreshLoop);
  clearInterval(flushLoop);
  clearTimeout(refreshTimer);
  refreshLoop = 0;
  flushLoop = 0;
  refreshTimer = 0;
}

function queueChangesFromEmpty() {
  const S = store.S;
  const empty = { profile: '', meals: new Map(), weights: new Map(), pantry: new Map(), shop: new Map(), plan: new Map(), foods: new Map(), recipes: new Map(), skip: new Map() };
  diff(empty, snapshot(S), S).forEach(enqueue);
}

/* ---- auth entry points ---- */
export function setAuthMessage(text, kind = '') {
  const el = document.getElementById('authMessage');
  if (!el) return;
  el.textContent = String(text || '');
  el.dataset.kind = kind;
}

export function showAuthGate(message) {
  const gate = document.getElementById('authGate');
  if (!gate) return;
  document.body.classList.add('auth-locked');
  gate.hidden = false;
  gate.setAttribute('aria-busy', 'false');
  if (message !== undefined) setAuthMessage(message);
  setTimeout(() => {
    const email = document.getElementById('authEmail');
    if (email && !email.value) email.focus();
  }, 40);
}

export function hideAuthGate() {
  const gate = document.getElementById('authGate');
  if (gate) gate.hidden = true;
  document.body.classList.remove('auth-locked');
  const password = document.getElementById('authPassword');
  if (password) password.value = '';
}

export async function sendMagicLinkNow(email) {
  if (!supabase) return { ok: false, error: 'Supabase is not configured.' };
  try {
    const redirect = window.location.href.split('#')[0];
    const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect, shouldCreateUser: false } });
    return error ? { ok: false, error: error.message } : { ok: true };
  } catch (e) {
    return { ok: false, error: e?.message || 'Could not send the link.' };
  }
}

export async function signInNow(email, password) {
  if (!supabase) return { ok: false, error: 'Supabase is not configured.' };
  try {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { ok: false, error: error.message };
    return { ok: true, session: data.session };
  } catch (e) {
    return { ok: false, error: e?.message || 'Could not sign in.' };
  }
}

export async function setPasswordNow(password) {
  if (!supabase) return { ok: false, error: 'Supabase is not configured.' };
  try {
    const { error } = await supabase.auth.updateUser({ password });
    return error ? { ok: false, error: error.message } : { ok: true };
  } catch (e) {
    return { ok: false, error: e?.message || 'Could not save the password.' };
  }
}

export async function signOutNow() {
  try { if (supabase) await supabase.auth.signOut(); } catch (e) { /* clear the local session anyway */ }
  stopRefreshLoop();
  store.auth = { session: null, user: null };
  UI.mcpKey = '';
  UI.mcpToolsCache = null;
  UI.mcpLastUsed = null;
  updateStatus();
  if (!TEST_MODE) showAuthGate('You are signed out. Sign in again to sync.');
  return { ok: true };
}

export async function syncNow() {
  if (!hasSupabase) return { ok: false, error: 'Supabase is not configured.' };
  const flushed = await flushQueue();
  if (!flushed.ok) return { ok: false, error: flushed.error || 'Changes are still queued.' };
  return syncFromRemote();
}

async function applySession(session) {
  const prev = store.auth.user?.id;
  store.auth = { session, user: session?.user || null };
  if (session?.user) {
    hideAuthGate();
    if (session.user.id !== prev) {
      UI.mcpKey = '';
      UI.mcpToolsCache = null;
      UI.mcpLastUsed = null;
      queueChanges();
      await syncFromRemote();
    } else {
      updateStatus();
    }
    startRefreshLoop();
    render();
  } else {
    stopRefreshLoop();
    if (TEST_MODE) hideAuthGate();
    else showAuthGate();
    updateStatus();
    render();
  }
}

function bindSyncListeners() {
  if (listenersBound) return;
  listenersBound = true;
  window.addEventListener('nutrios:save', queueChanges);
  window.addEventListener('nutrios:changed', queueChanges);
  window.addEventListener('online', () => {
    flushQueue();
    scheduleRefresh(600);
  });
  window.addEventListener('focus', () => {
    if (queue.length) flushQueue();
    scheduleRefresh(250);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      if (store.auth.user) startRefreshLoop();
      if (queue.length) flushQueue();
      scheduleRefresh(150);
    } else {
      stopRefreshLoop();
    }
  });
  window.addEventListener('pageshow', () => {
    if (store.auth.user) startRefreshLoop();
    scheduleRefresh(150);
  });
  window.addEventListener('pagehide', stopRefreshLoop);
}

export async function initSync() {
  baseline = snapshot(store.S);
  if (!hasSupabase) { updateStatus(); render(); return; }
  bindSyncListeners();
  if (authSub) authSub.unsubscribe();
  authSub = supabase.auth.onAuthStateChange(async (event, s) => {
    if (event === 'INITIAL_SESSION') return;
    await applySession(s);
  }).data.subscription;

  const session = await getSession();
  await applySession(session);
}
