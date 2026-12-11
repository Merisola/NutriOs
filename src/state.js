import { BASE, DB, D, OPT, TIMES, PLANT, LOWV, SRC, VEG, ANIMAL, FONTS } from './data.js';
import { iso, todayISO, toast, uuid } from './utils.js';

export const KEY = 'nutrios.v2';
export const QUEUE_KEY = 'nutrios.queue';

const isIsoDate = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
const normalizeDate = v => {
  if (isIsoDate(v)) return String(v);
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? todayISO() : iso(d);
};
/* History is immutable: drop unreadable dates instead of pretending they are today. */
const normalizeLogDate = v => {
  if (isIsoDate(v)) return String(v);
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '' : iso(d);
};
const browserTimezone = () => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (e) { return 'UTC'; }
};

export const store = {
  S: null,
  ALL: [],
  auth: { session: null, user: null },
  syncStatus: '',
  lastSync: 0
};

export const UI = {
  curSlot: 'Snack',
  cur: null,
  mSlot: 'Snack',
  mEd: false,
  portion: 1,
  editing: false,
  pendingPhoto: null,
  pendingPhotoPath: null,
  resetConfirm: false,
  resetTimer: 0,
  chefRecipe: null,
  mcpKey: '',
  mcpKeyBusy: false,
  mcpToolsCache: null,
  mcpLastUsed: null,
  authBusy: false,
  passwordBusy: false
};

const sid = () => uuid();

export const seed = () => ({
  date: todayISO(),
  goals: { p: 100, c: 210, f: 70 },
  weights: [],
  goalW: null,
  streak: 0,
  best: 0,
  lastLog: null,
  theme: { accent: '#315c43', paper: '#f6f7f2', font: 'sans' },
  timezone: browserTimezone(),
  mcp: { name: '', url: '', token: '', scopes: { meals: true, weight: true, kitchen: false }, enabled: false },
  hist: [],
  water: 0,
  energy: 'Steady',
  reason: 'Fuel',
  checkins: 0,
  avoid: '',
  remind: false,
  meals: [],
  plan: Object.keys(TIMES).map(k => ({ slot: k, t: OPT[k][0], time: TIMES[k] })),
  pantry: ['Eggs', 'Lentils', 'Injera', 'Gomen', 'Yoghurt', 'Bananas'],
  shop: [['Eggs', '1 tray'], ['Plain yoghurt', '1 tub'], ['Gomen', '1 bunch'], ['Lentils', '500 g']].map(([n, q]) => ({ n, q, d: false, id: sid() }))
});

const API = {
  load() {
    try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; }
  },
  save(st) {
    try {
      localStorage.setItem(KEY, JSON.stringify(st, (k, v) => (k === 'photo' || k === 'token' ? undefined : v)));
    } catch (e) { /* quota or private mode */ }
  }
};

export function persist() {
  API.save(store.S);
}

export function save() {
  persist();
  window.dispatchEvent(new CustomEvent('nutrios:save', { detail: store.S }));
}

function rollover(S) {
  const now = todayISO();
  if (S.date === now) return;
  const pc = Math.round(S.meals.reduce((a, m) => a + m.p, 0) / S.goals.p * 100);
  S.hist = [...(S.hist || []), pc].slice(-6);
  S.log = [...(S.log || []), ...S.meals.map(m => ({ d: m.date || S.date, slot: m.slot, items: m.items }))].slice(-400);
  S.meals = [];
  S.water = 0;
  S.date = now;
}

export function loadLocal() {
  const loaded = API.load();
  const base = seed();
  const S = { ...base, ...(loaded || {}) };
  S.goals = { ...base.goals, ...((loaded && loaded.goals) || {}) };
  S.theme = { ...base.theme, ...((loaded && loaded.theme) || {}) };
  S.mcp = { ...base.mcp, ...((loaded && loaded.mcp) || {}) };
  S.date = normalizeDate(S.date);
  S.timezone = S.timezone || browserTimezone();
  S.meals = Array.isArray(S.meals) ? S.meals : [];
  S.weights = Array.isArray(S.weights) ? S.weights : [];
  S.pantry = Array.isArray(S.pantry) ? S.pantry : [];
  S.plan = Array.isArray(S.plan) && S.plan.length ? S.plan : base.plan;
  S.shop = (Array.isArray(S.shop) ? S.shop : base.shop).map(x => ({ ...x, id: x.id || sid() }));
  S.meals = S.meals.map(m => ({ ...m, date: normalizeDate(m.date || S.date) }));
  S.log = (Array.isArray(S.log) ? S.log : [])
    .map(x => ({ ...x, d: normalizeLogDate(x.d || S.date) }))
    .filter(x => x.d);
  if (loaded) rollover(S);
  store.S = S;
  return S;
}

export function resetState() {
  store.S = seed();
  save();
}

export function tot() {
  return store.S.meals.reduce((a, m) => ({ p: a.p + m.p, c: a.c + m.c, f: a.f + m.f }), { p: 0, c: 0, f: 0 });
}

export function health() {
  const S = store.S;
  if (!S.meals.length) return null;
  const t = tot(), it = S.meals.flatMap(m => m.items || []);
  const pl = new Set(it.filter(x => PLANT.includes(x)));
  const low = it.filter(x => LOWV.includes(x));
  return {
    sc: Math.round(Math.min(t.p / S.goals.p, 1) * 45 + Math.min(pl.size / 4, 1) * 35 + Math.max(0, 20 - low.length * 10)),
    plants: pl.size,
    lowN: low.length,
    low: [...new Set(low)]
  };
}

export const avoidList = () => (store.S.avoid || '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean);

export function curStreak() {
  const S = store.S;
  if (!S.lastLog) return 0;
  const y = new Date();
  y.setDate(y.getDate() - 1);
  return S.lastLog === iso(new Date()) || S.lastLog === iso(y) ? S.streak : 0;
}

export function touchStreak() {
  const S = store.S, t = iso(new Date());
  if (S.lastLog === t) return;
  const y = new Date();
  y.setDate(y.getDate() - 1);
  S.streak = S.lastLog === iso(y) ? S.streak + 1 : 1;
  S.lastLog = t;
  S.best = Math.max(S.best || 0, S.streak);
}

export const ok = t => !store.S.fast || !ANIMAL.test(t);
export const src = i => (store.S.fast ? VEG : SRC)[i];

export function ctx() {
  const S = store.S;
  return `\nKitchen: ${S.pantry.join(', ') || 'empty'}. Selected today: ${S.pick?.items.join(', ') || 'none'}. ${S.fast ? 'The user is FASTING (Ethiopian fasting): suggest only vegan food, no meat, fish, eggs or dairy. Never push them to break the fast.' : 'The user is not fasting.'}`;
}

export const curM = () => store.S.meals.find(x => x.id === UI.cur);

export function rebuildDB() {
  const foods = (store.S.foods || []).map(f => [
    new RegExp('\\b' + f.n.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b'),
    f.n.toLowerCase(), '🍽️', f.p, f.c, f.f, 1
  ]);
  DB.splice(0, DB.length, ...foods, ...BASE);
}

export function mix(h, t, a) {
  const n = parseInt(h.slice(1), 16), T = parseInt(t.slice(1), 16);
  const m = (x, y) => Math.round(x + (y - x) * a);
  return '#' + [m(n >> 16, T >> 16), m(n >> 8 & 255, T >> 8 & 255), m(n & 255, T & 255)].map(v => v.toString(16).padStart(2, '0')).join('');
}

export function applyTheme() {
  const S = store.S;
  if (!S) return;
  const T = S.theme || {}, r = document.documentElement.style;
  const accent = T.accent || '#315c43';
  r.setProperty('--green', accent);
  r.setProperty('--green2', mix(accent, '#ffffff', .88));
  r.setProperty('--lime', mix(accent, '#ffffff', .72));
  r.setProperty('--paper', T.paper || '#f6f7f2');
  r.setProperty('--font', (FONTS[T.font] || FONTS.sans));
}

/* Convenience used by render when toggling preferences. */
export function ensureDefaults() {
  const S = store.S;
  for (const k in D) if (S[k] === undefined) S[k] = structuredClone(D[k]);
}
