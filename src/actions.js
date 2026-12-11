import {
  store, UI, seed, save, persist, tot, avoidList, touchStreak, applyTheme, curM, ok, ctx, resetState
} from './state.js';
import { DEFMIN, SLOTS, TWEAKS, titles } from './data.js';
import { $, esc, lbl, iso, fmt, mt, toast, uuid } from './utils.js';
import { parse } from './parser.js';
import { render, setTitle, sizes, pickers, mEst, mcpUI } from './render.js';
import { askHelperAI, analyzePhotoAI, suggestRecipeAI, deletePhoto, MCP } from './ai.js';
import { hasSupabase } from './supabase.js';
import {
  ensureMcpKey as ensureMcpKeyRemote,
  regenerateMcpKey as regenerateMcpKeyRemote,
  testMcpConnection as testMcpConnectionRemote,
  personalMcpUrl,
  mcpConfig
} from './mcp.js';
import { sendMagicLinkNow, signInNow, setPasswordNow, showAuthGate, hideAuthGate, setAuthMessage, signOutNow, syncNow as syncNowRemote, refreshFromRemote, clearQueue, clearRemoteData } from './sync.js';

/* The add/edit modal updates its estimate through data-input="updateEstimate". */
export function updateEstimate() { mEst(); }

export function navigate(page) {
  document.body.dataset.p = page;
  const tab = { diary: 'kitchen', vitamins: 'insights' }[page] || page;
  document.querySelectorAll('.page').forEach(p => p.classList.toggle('active', p.id === page));
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('active', b.dataset.page === tab));
  setTitle(titles[page]);
  window.scrollTo(0, 0);
  if (page === 'settings') ensureMcpKeyOnSettings();
}

export function setSlot(x) { UI.curSlot = x; render(); }

export function useText(t) { const i = $('foodInput'); i.value = t; i.focus(); }
export function quickLog() { navigate('overview'); $('foodInput').focus(); }

export function addMeal(txt, photo, min, slot, photoPath) {
  const S = store.S;
  const r = parse(txt), now = new Date(), nm = now.getHours() * 60 + now.getMinutes();
  slot = slot || mt(r.min ?? nm);
  S.meals.push({
    id: 'm' + Date.now() + Math.floor(Math.random() * 1e3),
    date: iso(now),
    text: txt.charAt(0).toUpperCase() + txt.slice(1),
    min: min ?? r.min ?? (slot === mt(nm) ? nm : DEFMIN[slot]),
    slot, items: r.items, reason: S.reason,
    p: r.p, c: r.c, f: r.f, icon: r.icon || '🍽️', photo, photo_path: photoPath || null, unk: r.unk
  });
  touchStreak();
  save();
  render();
  const bad = avoidList().find(a => txt.toLowerCase().includes(a));
  toast(bad ? `Heads up: this mentions “${bad}” from your avoid list.` : r.unk.length ? `Logged. Couldn’t estimate: ${r.unk.join(', ')}.` : r.items.length ? `Logged · about ${Math.round(r.p)} g protein.` : 'Logged, but no foods were recognised, so there is no estimate.');
}

export function logMeal() {
  const i = $('foodInput'), v = i.value.trim();
  if (!v) { toast('Add a meal description first.'); return; }
  addMeal(v, UI.pendingPhoto, null, UI.curSlot, UI.pendingPhotoPath);
  i.value = '';
  UI.pendingPhoto = null;
  UI.pendingPhotoPath = null;
  $('photoLbl').textContent = '▧ Add photo';
  $('photoInput').value = '';
}

export function delMeal(id) {
  const m = store.S.meals.find(x => x.id === id);
  if (UI.cur === id) closeAll();
  store.S.meals = store.S.meals.filter(x => x.id !== id);
  if (m?.photo_path) deletePhoto(m.photo_path);
  save();
  render();
  toast('Entry removed.');
}

export function selectPill(el) {
  const S = store.S, box = el.parentElement, v = lbl(el);
  if (box.id === 'energyPills') {
    if (S.energy !== v) { S.energy = v; S.checkins++; toast('Energy check-in saved.'); }
  } else {
    S.reason = v;
    toast(`Next meal will be tagged “${v}”.`);
  }
  save();
  render();
}

export function addWater() {
  store.S.water = +(store.S.water + .25).toFixed(2);
  save();
  render();
  toast('+250 ml logged.');
}

export function runAudit() {
  const S = store.S, t = tot(), g = S.goals;
  const left = Math.max(0, Math.round(g.p - t.p));
  const bf = S.meals.filter(m => m.min < 660).reduce((a, m) => a + m.p, 0);
  let h, b;
  if (!S.meals.length) { h = 'Nothing to audit yet.'; b = 'Log a meal or two and I’ll look at today’s protein, carbs and fat.'; }
  else if (bf < 15) { h = 'Your morning protein looks light.'; b = `Only ${Math.round(bf)} g before 11 AM. Adding eggs, yoghurt or beans may help steady your afternoon. Compare how your hunger feels.`; }
  else if (t.p >= g.p) { h = 'Protein goal reached.'; b = `${Math.round(t.p)} g so far. Keep the rest of the day balanced with fibre-rich foods and water.`; }
  else { h = 'Steady so far.'; b = `You’re ${Math.round(t.p / g.p * 100)}% of the way to your protein goal, with about ${left} g to go. A protein-anchored dinner would close most of the gap.`; }
  $('auditTitle').textContent = h;
  $('auditText').textContent = b;
  toast('Audit updated from today’s diary.');
}

export function logPlanned(i) {
  const x = store.S.plan[i], [h, m] = x.time.split(':').map(Number);
  addMeal(x.t, null, (h < 7 ? h + 12 : h) * 60 + m, x.slot);
}

export function genPlan() {
  store.S.plan.forEach(x => {
    const o = OPT_FOR(x.slot).filter(v => v !== x.t);
    x.t = o[Math.floor(Math.random() * o.length)];
  });
  save();
  render();
  toast('Fresh plan ready.');
}
const OPT_FOR = slot => ({ Breakfast: ['Eggs, kita & fruit', 'Greek yoghurt, oats & banana', 'Ful & bread', 'Chechebsa & coffee'], Lunch: ['Misir, gomen & injera', 'Shiro & injera', 'Chicken, rice & salad', 'Beans, avocado & bread'], Snack: ['Yoghurt & banana', 'Handful of nuts & fruit', 'Two boiled eggs & fruit', 'Hummus & vegetables'], Dinner: ['Shiro & vegetables', 'Tibs, injera & salad', 'Lentil soup & bread', 'Fish, potato & greens'] }[slot]);

export function setDinner() { store.S.plan[3].t = 'Shiro, gomen & injera'; save(); render(); toast('Dinner set in your planner.'); }

export function addPantry() {
  const S = store.S, v = $('pantryIn').value.trim();
  if (!v) return;
  if (!S.pantry.some(x => x.toLowerCase() === v.toLowerCase())) S.pantry.push(v);
  $('pantryIn').value = '';
  save(); render();
}
export function rmPantry(i) { store.S.pantry.splice(i, 1); save(); render(); }
export function addShop() {
  const v = $('shopIn').value.trim();
  if (!v) return;
  store.S.shop.push({ n: v, q: '', d: false, id: uuid() });
  $('shopIn').value = '';
  save(); render();
}
export function togShop(i) { store.S.shop[i].d = !store.S.shop[i].d; save(); render(); }
export function clearShop() { store.S.shop = store.S.shop.filter(x => !x.d); save(); render(); }

export function setGoal(k, v) {
  const n = +v;
  if (!(n >= 10 && n <= 1000)) { toast('Enter a realistic target (10–1000 g).'); render(); return; }
  store.S.goals[k] = n;
  save(); render(); toast('Target updated.');
}
export function setAvoid(v) { store.S.avoid = v; save(); toast('Avoid list saved.'); }
export function setRemind(v) { store.S.remind = v; save(); toast('Preference saved.'); }

export function resetDemo() {
  const b = $('resetBtn');
  if (!UI.resetConfirm) {
    UI.resetConfirm = true;
    b.textContent = 'Tap again to confirm';
    UI.resetTimer = setTimeout(() => { UI.resetConfirm = false; b.textContent = 'Reset all data'; }, 4000);
    return;
  }
  clearTimeout(UI.resetTimer);
  UI.resetConfirm = false;
  b.textContent = 'Reset all data';
  clearQueue();
  clearRemoteData();
  UI.pendingPhoto = null;
  UI.pendingPhotoPath = null;
  resetState();
  applyTheme();
  render();
  toast('All data reset.');
}

export function logWeight() {
  const v = parseFloat($('wIn').value), S = store.S;
  if (!(v >= 20 && v <= 400)) { toast('Enter your weight in kg (20–400).'); return; }
  const d = $('wDate').value || iso(new Date());
  S.weights = S.weights.filter(w => w.d !== d);
  S.weights.push({ d, kg: +v.toFixed(1) });
  S.weights.sort((a, b) => a.d < b.d ? -1 : 1);
  $('wIn').value = '';
  save(); render(); toast('Weight logged.');
}
export function delW(d) { store.S.weights = store.S.weights.filter(w => w.d !== d); save(); render(); }
export function setGoalW(v) {
  const n = parseFloat(v);
  store.S.goalW = n >= 20 && n <= 400 ? n : null;
  save(); render(); toast(store.S.goalW ? 'Goal weight saved.' : 'Goal weight cleared.');
}

export async function askHelper() {
  const S = store.S, out = $('helperOut'), btn = $('helperBtn');
  if (!S.meals.length) { out.textContent = 'Log at least one meal first.'; return; }
  const t = tot(), g = S.goals, W = S.weights.slice(-14).map(w => w.kg).join(', ');
  const log = [...S.meals].sort((a, b) => a.min - b.min).map(m => `- ${m.slot || mt(m.min)} ${fmt(m.min)}: ${m.text} (${Math.round(m.p)}g protein, ${Math.round(m.c)}g carbs, ${Math.round(m.f)}g fat)`).join('\n');
  const prompt = `You are a warm, practical nutrition helper inside a personal food-tracking app. The user says they rarely think about protein and may eat low-value foods (extra fat or sugar with little nutrition). Be encouraging and non-judgmental, never shame, no extreme dieting, and this is not medical advice. Their cuisine includes Ethiopian foods (injera, shiro, misir, gomen, kita, tibs).
Never invent foods, portions, or nutrition numbers; only use the values in this message. If the request is ambiguous or missing details, ask one short clarifying question instead of guessing. If you suggest an addition or swap, present it as a draft for the user to add themselves, and say plainly that you have not changed anything. Never claim to have logged, edited, or saved data.
Daily targets: ${g.p} g protein, ${g.c} g carbs, ${g.f} g fat. Foods they avoid: ${S.avoid || 'none stated'}.
Today's log (values are rough estimates):
${log}
Totals so far: ${Math.round(t.p)} g protein, ${Math.round(t.c)} g carbs, ${Math.round(t.f)} g fat.
Protein as % of goal on recent days: ${(S.hist || []).slice(-6).join(', ') || 'no history yet'}.
Weight in kg, oldest to newest: ${W || 'none logged'}; goal weight: ${S.goalW || 'not set'}.
Reply in plain text (no markdown), under 170 words: 1) what is working, 2) what is low-value or missing (protein, plants/fibre), 3) two or three specific additions or swaps for the rest of today, 4) one line on the weight trend if there are readings.`;
  out.textContent = 'Thinking…';
  btn.disabled = true;
  try {
    if (MCP.configured()) {
      try { out.textContent = await MCP.ask({ prompt, meals: S.meals, weights: S.weights, goals: S.goals }); return; }
      catch (e) { toast('MCP isn’t wired up yet, using the cloud helper instead.'); }
    }
    if (window.claude && window.claude.use) {
      const sample = await window.claude.use('sample');
      if (!sample) { out.textContent = 'The helper isn’t available here. The instant audit still works.'; return; }
      const r = await sample(prompt + ctx(), { modelTier: 'quick', cache: false, onText: ({ text }) => { out.textContent = text; } });
      out.textContent = r.text;
      return;
    }
    const r = await askHelperAI(prompt + ctx());
    if (r.text) out.textContent = r.text;
    else out.textContent = r.error === 'auth' ? 'Sign in under Preferences to use the cloud helper. The instant audit still works.' : r.error === 'limit' ? 'Daily AI limit reached. Try again tomorrow, or use the instant audit.' : 'The cloud helper needs the Supabase backend. The instant audit still works.';
  } catch (e) {
    out.textContent = e && e.code === 'not_granted' ? 'Helper permission was declined.' : e && e.code === 'rate_limited' ? 'Too many requests. Try again in a minute.' : 'The helper is unavailable right now. The instant audit still works.';
  } finally { btn.disabled = false; }
}

export async function photoSelected(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  if (UI.pendingPhotoPath) deletePhoto(UI.pendingPhotoPath);
  UI.pendingPhotoPath = null;
  UI.pendingPhoto = URL.createObjectURL(file);
  $('photoLbl').textContent = '▧ Photo ✓';
  try {
    const x = await analyzePhotoAI(file);
    if (x?.photo_path) UI.pendingPhotoPath = x.photo_path;
    if (!x || !x.foods) { toast('Photo attached. Type the food and pick how much.'); return; }
    $('foodInput').value = [].concat(x.foods).join(', ');
    UI.portion = { little: .6, lot: 1.5 }[x.size] || 1;
    sizes();
    toast('Check my guess, then add it.');
  } catch (e) {
    toast('Couldn’t read the photo. Type the food and pick how much.');
  }
}

export function onPickerChange() { /* retained for direct wiring if needed */ }

/* ---- drawer ---- */
export function openMeal(id) {
  const m = store.S.meals.find(x => x.id === id);
  if (!m) return;
  UI.cur = id;
  const tv = `${String(Math.floor(m.min / 60)).padStart(2, '0')}:${String(m.min % 60).padStart(2, '0')}`;
  $('drawer').innerHTML = `<div class="cardhead"><div><div class="eyebrow">${esc(m.slot || mt(m.min))} · ${fmt(m.min)}</div><h2>${esc(m.icon || '🍽️')} Meal details</h2></div><button class="x" data-click="closeAll" aria-label="Close">✕</button></div>
<div class="fld"><label>Name</label><input value="${esc(m.text)}" data-change="upd" data-arg="text" data-value="value"></div>
<div class="row3" style="grid-template-columns:1fr 1fr"><div class="fld"><label>Meal</label><select data-change="upd" data-arg="slot" data-value="value">${SLOTS.map(x => `<option${x === (m.slot || mt(m.min)) ? ' selected' : ''}>${x}</option>`).join('')}</select></div><div class="fld"><label>Time</label><input type="time" value="${tv}" data-change="updT" data-value="value"></div></div>
<div class="fld"><label>Recipe / ingredients</label><textarea rows="4" data-change="upd" data-arg="ing" data-value="value" placeholder="Add the recipe here, e.g. 2 eggs, pasta, tomato…">${esc(m.ing || '')}</textarea></div>
<div class="fld"><label>Notes</label><textarea rows="2" data-change="upd" data-arg="note" data-value="value">${esc(m.note || '')}</textarea></div>
<div class="eyebrow" style="margin:4px 0 8px">NUTRITION (EDITABLE)</div>
<div class="row3">${['p', 'c', 'f'].map((k, i) => `<div class="fld"><label>${['Protein g', 'Carbs g', 'Fat g'][i]}</label><input type="number" step="0.5" value="${Math.round(m[k] * 10) / 10}" data-change="updM" data-arg="${k}" data-value="value"></div>`).join('')}</div>
<p class="muted" style="font-size:11px;margin:-4px 0 14px">≈ ${Math.round(m.p * 4 + m.c * 4 + m.f * 9)} kcal · rough estimate</p>
<div class="eyebrow" style="margin-bottom:8px">TWEAK THIS MEAL</div><div class="pills">${TWEAKS.map((t, i) => `<button class="pill" data-click="tweak" data-arg="${i}">${t[0]}</button>`).join('')}</div>
<div style="display:flex;gap:8px;margin-top:18px"><button class="btn secondary" data-click="reest">↻ Re-estimate from recipe</button><button class="btn ghost" data-click="delMeal" data-arg="${esc(m.id)}">Delete</button></div>`;
  $('drawer').classList.add('open');
  $('scrim').classList.add('open');
}

export function upd(k, v) { const m = curM(); if (!m) return; m[k] = v; save(); render(); }
export function updT(v) {
  const m = curM(), [h, mm] = v.split(':').map(Number);
  if (!m || isNaN(h)) return;
  m.min = h * 60 + mm; save(); render();
}
export function updM(k, v) { const m = curM(); if (!m) return; m[k] = Math.max(0, parseFloat(v) || 0); save(); render(); openMeal(UI.cur); }
export function tweak(i) {
  const m = curM(), t = TWEAKS[i];
  if (!m) return;
  if (t[1] === 'x') { m.p *= t[2]; m.c *= t[2]; m.f *= t[2]; }
  else {
    m.p = Math.max(0, m.p + t[1]); m.c = Math.max(0, m.c + t[2]); m.f = Math.max(0, m.f + t[3]);
    if (t[4]) { m.ing = (m.ing ? m.ing + ', ' : '') + t[4]; m.items = [...(m.items || []), ...parse(t[4]).items]; }
  }
  save(); render(); openMeal(UI.cur); toast('Meal updated.');
}
export function reest() {
  const m = curM();
  if (!m) return;
  const r = parse(m.text + ', ' + (m.ing || ''));
  Object.assign(m, { p: r.p, c: r.c, f: r.f, items: r.items, icon: r.icon || m.icon });
  save(); render(); openMeal(UI.cur); toast('Re-estimated from the recipe.');
}
export function closeAll() {
  UI.cur = null;
  $('drawer').classList.remove('open');
  $('scrim').classList.remove('open');
  closeModal();
}
export function closeModal() { $('modal').classList.remove('open'); }

/* ---- add modal ---- */
export function openAdd() { openModal({ name: $('foodInput').value.trim() }); }
export function openModal(pre = {}) {
  UI.mSlot = pre.slot || UI.curSlot;
  UI.mEd = pre.p != null;
  const d = new Date(), nm = d.getHours() * 60 + d.getMinutes();
  const mn = UI.mSlot === mt(nm) ? nm : DEFMIN[UI.mSlot];
  const tv = `${String(Math.floor(mn / 60)).padStart(2, '0')}:${String(mn % 60).padStart(2, '0')}`;
  const v = k => UI.mEd ? Math.round(pre[k]) : '';
  $('modalBox').innerHTML = `<div class="cardhead"><h2 id="mTitle">Add to ${UI.mSlot}</h2><button class="x" data-click="closeModal" aria-label="Close">✕</button></div>
<div class="pills" id="mSlots" style="margin:0 0 14px">${SLOTS.map(x => `<button class="pill${x === UI.mSlot ? ' selected' : ''}" data-click="setMSlot" data-arg="${x}">${x}</button>`).join('')}</div>
<div class="fld"><label>What did you eat?</label><input id="mName" value="${esc(pre.name || '')}" data-input="updateEstimate" placeholder="e.g. Tomato pasta"></div>
<div class="portion"></div><div class="pills picker" data-for="mName" style="margin:0 0 12px"></div>
<div class="fld"><label>Recipe / ingredients (optional)</label><textarea id="mIng" rows="3" data-input="updateEstimate" placeholder="2 eggs, pasta, tomato, onion… add extra protein if you like">${esc(pre.ing || '')}</textarea></div>
<div class="fld"><label>Notes (optional)</label><input id="mNote" value="${esc(pre.note || '')}" placeholder="How it felt, where you ate…"></div>
<div class="row3"><div class="fld"><label>Time</label><input type="time" id="mTime" value="${tv}"></div><div class="fld"><label>Protein g</label><input type="number" id="mP" value="${v('p')}" data-input="markEdited"></div><div class="fld"><label>Carbs g</label><input type="number" id="mC" value="${v('c')}" data-input="markEdited"></div></div>
<div class="row3"><div class="fld"><label>Fat g</label><input type="number" id="mF" value="${v('f')}" data-input="markEdited"></div></div>
<p class="muted" style="font-size:11px;margin:0 0 14px">Nutrition is auto-estimated from the name and recipe. Edit it if you know better.</p>
<div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn ghost" data-click="closeModal">Cancel</button><button class="btn" data-click="saveModal">Add meal</button></div>`;
  $('modal').classList.add('open');
  pickers();
  sizes();
  mEst();
  setTimeout(() => $('mName')?.focus(), 50);
}
export function setMSlot(x) {
  UI.mSlot = x;
  $('mTitle').textContent = 'Add to ' + x;
  document.querySelectorAll('#mSlots .pill').forEach(p => p.classList.toggle('selected', p.textContent === x));
}
export function markEdited() { UI.mEd = true; }
export function saveModal() {
  const n = $('mName').value.trim();
  if (!n) { toast('Give the meal a name.'); return; }
  const [h, mm] = ($('mTime').value || '12:00').split(':').map(Number);
  const ing = $('mIng').value.trim(), r = parse(n + ', ' + ing);
  const num = i => Math.max(0, parseFloat($(i).value) || 0);
  store.S.meals.push({
    id: 'm' + Date.now() + Math.floor(Math.random() * 1e3),
    date: iso(new Date()),
    text: n.charAt(0).toUpperCase() + n.slice(1),
    slot: UI.mSlot, min: h * 60 + mm, items: r.items, reason: store.S.reason,
    p: num('mP'), c: num('mC'), f: num('mF'), icon: r.icon || '🍽️', ing,
    note: $('mNote').value.trim(), photo: UI.pendingPhoto, photo_path: UI.pendingPhotoPath || null, unk: []
  });
  touchStreak();
  save();
  $('foodInput').value = '';
  UI.pendingPhoto = null;
  UI.pendingPhotoPath = null;
  if ($('photoLbl')) $('photoLbl').textContent = '▧ Add photo';
  if ($('photoInput')) $('photoInput').value = '';
  closeModal();
  render();
  const bad = avoidList().find(a => (n + ' ' + ing).toLowerCase().includes(a));
  toast(bad ? `Added. Heads up: mentions “${bad}” from your avoid list.` : `Added to ${UI.mSlot}.`);
}

/* ---- kitchen ---- */
export function addKitchen() {
  $('kIn').value.split(/,|\n/).map(x => x.trim()).filter(Boolean).forEach(x => {
    if (!store.S.pantry.some(y => y.toLowerCase() === x.toLowerCase())) store.S.pantry.push(x);
  });
  $('kIn').value = '';
  save(); render();
}
export function toggleEditing() { UI.editing = !UI.editing; render(); }
export function pickItem(i) {
  const x = store.S.pantry[i], p = store.S.pick.items;
  store.S.pick = { d: new Date().toDateString(), items: p.includes(x) ? p.filter(y => y !== x) : [...p, x] };
  save(); render();
}
export function addRecipe(r) {
  const n = String(r.name || '').trim();
  const ing = [].concat(r.ingredients || []).join(', ');
  const steps = [].concat(r.steps || []).join('\n');
  if (!n || !ing) { toast('Add a name and ingredients.'); return; }
  const k = n.toLowerCase();
  store.S.skip = (store.S.skip || []).filter(x => x !== k);
  chg('mine', [...(store.S.mine || []).filter(x => x.n.toLowerCase() !== k), { n, ing, steps, p: +r.protein || 0, c: +r.carbs || 0, f: +r.fat || 0 }]);
  toast('Recipe saved.');
}
export function saveRecipeForm() {
  addRecipe({ name: $('rN').value, ingredients: $('rI').value, steps: $('rS').value });
  $('rN').value = $('rI').value = $('rS').value = '';
}
export function forget(i) {
  const k = store.ALL[i][0].toLowerCase();
  store.S.skip.push(k);
  store.S.mine = (store.S.mine || []).filter(x => x.n.toLowerCase() !== k);
  save(); render();
}
export function cookLog(i) {
  const r = store.ALL[i];
  openModal({ name: r[0], ing: r[2].map(k => k.split('|')[0]).join(', '), note: r[7], p: r[3], c: r[4], f: r[5] });
}
export function nextSpice() { chg('spice', (store.S.spice || 0) + 1); }
export function tryAdd(n) { if (!store.S.pantry.includes(n)) chg('pantry', [...store.S.pantry, n]); }

export async function chef() {
  const o = $('aiOut');
  o.textContent = 'Thinking…';
  try {
    const prompt = `Suggest one recipe. Request: ${$('aiQ').value || 'anything good'}.${ctx()}\nPrefer kitchen ingredients. If the request is too vague or missing something that matters (ingredients on hand, time, foods to avoid), ask one short question instead. Never invent nutrition numbers; estimate conservatively. Reply with JSON only: {"name":"","ingredients":["ingredient name"],"steps":["step with amounts"],"protein":0,"carbs":0,"fat":0} or {"needs_clarification":"one short question"}`;
    if (window.claude && window.claude.use) {
      const sample = await window.claude.use('sample');
      if (!sample) { o.textContent = 'The AI helper isn’t connected in this copy. You can still add recipes below.'; return; }
      const r = await sample(prompt, { modelTier: 'quick', cache: false });
      const parsed = JSON.parse((r.text ?? r).match(/\{[\s\S]*\}/)[0]);
      if (parsed.needs_clarification) { o.textContent = parsed.needs_clarification; return; }
      showChefRecipe(parsed, o);
      return;
    }
    const x = await suggestRecipeAI(prompt);
    if (!x) { o.textContent = 'The AI recipe helper needs the Supabase backend (or an authenticated session). You can still add recipes below.'; return; }
    if (x.needs_clarification) { o.textContent = x.needs_clarification; return; }
    showChefRecipe(x, o);
  } catch (e) { o.textContent = 'Couldn’t get a recipe. Please try again.'; }
}
function showChefRecipe(x, o) {
  if (!ok([x.name, x.ingredients, x.steps].join(' '))) { o.textContent = 'That idea was not fasting-friendly. Ask again.'; return; }
  UI.chefRecipe = x;
  o.innerHTML = `<p><b>${esc(x.name)}</b></p><p>Ingredients: ${esc([].concat(x.ingredients).join(', '))}</p><p>${esc([].concat(x.steps).join('\n'))}</p><button class="btn secondary" data-click="saveChefRecipe">Save to my recipes</button>`;
}
export function saveChefRecipe() { if (UI.chefRecipe) addRecipe(UI.chefRecipe); }

/* ---- generic ---- */
export function chg(k, v) { store.S[k] = v; save(); render(); }
export function setPortion(v) { UI.portion = +v; sizes(); if ($('mName')) mEst(); }
export function editMotto() {
  openBox('Your motto', `<div class="fld"><input id="mt" value="${esc(store.S.motto)}"></div><button class="btn" data-click="saveMotto">Save</button>`);
}
export function openBox(t, b) { $('modalBox').innerHTML = `<h2>${t}</h2>${b}`; $('modal').classList.add('open'); }
export function saveMotto() { chg('motto', $('mt').value); closeModal(); }
export function addFood() {
  const v = i => $(i).value.trim();
  if (!v('fn')) return;
  chg('foods', [...(store.S.foods || []), { n: v('fn'), p: +v('fp') || 0, c: +v('fc') || 0, f: +v('ff') || 0 }]);
}
export function delFood(i) { store.S.foods.splice(i, 1); save(); render(); }
export function setTheme(k, v) { store.S.theme[k] = v; applyTheme(); save(); render(); }
export function toggleHide(eyebrow, checked) {
  chg('hide', checked ? store.S.hide.filter(x => x !== eyebrow) : [...store.S.hide, eyebrow]);
}
export function toggleFast() { chg('fast', !store.S.fast); }
export function toggleAudit(el) {
  const open = el.parentNode.classList.toggle('open');
  el.textContent = open ? 'Show less' : 'View full audit →';
}

/* ---- export / import ---- */
export function exportData() {
  const data = { ...store.S, mcp: { ...store.S.mcp, token: undefined } };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  a.download = 'nutrios-backup-' + iso(new Date()) + '.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast('Backup downloaded. Keep it safe.');
}

export function importData(input) {
  const f = input.files && input.files[0];
  if (!f) return;
  const rd = new FileReader();
  rd.onload = () => {
    try {
      const incoming = JSON.parse(rd.result);
      if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) throw new Error('bad');
      const token = store.S.mcp && store.S.mcp.token;
      clearQueue();
      UI.pendingPhoto = null;
      UI.pendingPhotoPath = null;
      store.S = Object.assign(seed(), incoming);
      if (token) store.S.mcp.token = token;
      if (!store.S.mcp) store.S.mcp = { ...seed().mcp, token };
      store.S.meals = Array.isArray(store.S.meals) ? store.S.meals : [];
      store.S.weights = Array.isArray(store.S.weights) ? store.S.weights : [];
      store.S.pantry = Array.isArray(store.S.pantry) ? store.S.pantry : [];
      store.S.plan = Array.isArray(store.S.plan) && store.S.plan.length ? store.S.plan : seed().plan;
      store.S.shop = (Array.isArray(store.S.shop) ? store.S.shop : []).map(x => ({ ...x, id: x.id || uuid() }));
      applyTheme();
      save();
      render();
      toast('Backup imported.');
    } catch (e) { toast('That file is not a valid NutriOS backup.'); }
    finally { input.value = ''; }
  };
  rd.readAsText(f);
}

/* ---- MCP Server ---- */
export async function ensureMcpKeyOnSettings() {
  if (!hasSupabase || !store.auth.user) { UI.mcpKey = ''; UI.mcpToolsCache = null; mcpUI(); return; }
  if (UI.mcpKey) {
    mcpUI();
    /* Refresh last_used_at without a spinner; ignore failures silently. */
    ensureMcpKeyRemote().then(r => {
      if (r.error) return;
      if (r.key) UI.mcpKey = r.key;
      UI.mcpLastUsed = r.lastUsed || null;
      mcpUI();
    }).catch(() => {});
    return;
  }
  UI.mcpKeyBusy = true;
  mcpUI();
  const r = await ensureMcpKeyRemote();
  UI.mcpKeyBusy = false;
  if (r.error) { toast(r.error); UI.mcpKey = ''; mcpUI(); return; }
  UI.mcpKey = r.key;
  UI.mcpLastUsed = r.lastUsed || null;
  mcpUI();
}

export async function regenerateMcpKey() {
  if (UI.mcpKeyBusy) return;
  UI.mcpKeyBusy = true;
  UI.mcpToolsCache = null;
  mcpUI();
  const r = await regenerateMcpKeyRemote();
  UI.mcpKeyBusy = false;
  if (r.error) { toast(r.error); return; }
  UI.mcpKey = r.key;
  UI.mcpLastUsed = null;
  toast('Key regenerated. Old URL is invalid. Copy the new one.');
  mcpUI();
}

export async function testMcpConnection() {
  if (UI.mcpKeyBusy || !UI.mcpKey) return;
  UI.mcpKeyBusy = true;
  UI.mcpToolsCache = null;
  mcpUI();
  const r = await testMcpConnectionRemote(UI.mcpKey);
  UI.mcpKeyBusy = false;
  if (r.error) { toast('Test failed: ' + r.error); UI.mcpToolsCache = []; }
  else { toast('Connected — ' + r.toolCount + ' tools available'); UI.mcpToolsCache = r.tools || []; }
  mcpUI();
}

export async function copyMcpUrl() {
  if (!UI.mcpKey) { toast('No key generated yet.'); return; }
  const url = personalMcpUrl(UI.mcpKey);
  try {
    await navigator.clipboard.writeText(url);
    toast('Copied.');
  } catch (e) {
    toast('Copy failed. Select the URL and copy it manually.');
  }
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(String(text || ''));
    toast('Copied.');
  } catch (e) {
    toast('Copy failed. Select the text and copy it manually.');
  }
}

/* ---- auth / sync ---- */
export function openAuthGate() {
  if (store.auth.user) { toast('You are already signed in.'); return; }
  showAuthGate('');
  const email = $('authEmail');
  if (email) email.focus();
}

export async function signIn() {
  if (!hasSupabase) { toast('Add Supabase environment variables first.'); return; }
  if (UI.authBusy) return;
  const email = $('authEmail')?.value.trim() || '';
  const password = $('authPassword')?.value || '';
  if (!email || !password) { setAuthMessage('Enter your email and password.', 'error'); return; }

  UI.authBusy = true;
  const btn = $('authSignInBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Signing in…'; }
  setAuthMessage('Signing in…');
  const r = await signInNow(email, password);
  UI.authBusy = false;
  if (btn) { btn.disabled = false; btn.textContent = 'Sign in'; }

  if (!r.ok) { setAuthMessage(r.error || 'Could not sign in.', 'error'); return; }
  setAuthMessage('');
  hideAuthGate();
}

export async function sendMagicLink() {
  if (!hasSupabase) { toast('Add Supabase environment variables first.'); return; }
  const email = $('authEmail')?.value.trim() || '';
  if (!email) { setAuthMessage('Enter your email address first.', 'error'); return; }
  setAuthMessage('Sending the link…');
  const r = await sendMagicLinkNow(email);
  if (r.ok) {
    setAuthMessage('Check your email for a one-time sign-in link. Then set a password in Preferences.', 'ok');
    toast('Magic link sent. Check your email.');
  } else {
    setAuthMessage(r.error || 'Could not send the link.', 'error');
  }
}

export async function savePassword() {
  if (!hasSupabase || !store.auth.user) { toast('Sign in first.'); return; }
  if (UI.passwordBusy) return;
  const pw = $('newPassword')?.value || '';
  const confirm = $('confirmPassword')?.value || '';
  if (pw.length < 6) { toast('Use at least 6 characters for the password.'); return; }
  if (pw !== confirm) { toast('The passwords do not match.'); return; }

  UI.passwordBusy = true;
  const btn = document.querySelector('[data-click=savePassword]');
  if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
  const r = await setPasswordNow(pw);
  UI.passwordBusy = false;
  if (!r.ok) {
    if (btn) { btn.disabled = false; btn.textContent = 'Save password'; }
    toast(r.error || 'Could not save the password.');
    return;
  }
  if (document.activeElement && ['newPassword', 'confirmPassword'].includes(document.activeElement.id)) document.activeElement.blur();
  toast('Password saved. You can now sign in without email.');
  render();
}

export async function refreshFromCloud() {
  if (!hasSupabase) { toast('Supabase is not configured.'); return; }
  if (!store.auth.user) { showAuthGate(''); return; }
  store.syncStatus = 'Refreshing from cloud…';
  render();
  const r = await refreshFromRemote({ quiet: false, flush: true });
  if (r.ok) {
    store.syncStatus = 'All changes synced.';
    toast(r.added ? (r.added === 1 ? 'New meal pulled from the cloud.' : `${r.added} new meals pulled from the cloud.`) : 'Already up to date.');
  } else {
    store.syncStatus = r.error || 'Refresh failed.';
    toast(r.error || 'Refresh failed.');
  }
  render();
}

export async function signOut() {
  await signOutNow();
  UI.mcpKey = '';
  UI.mcpToolsCache = null;
  UI.mcpLastUsed = null;
  render();
}

export async function syncNow() {
  store.syncStatus = 'Syncing…';
  render();
  const r = await syncNowRemote();
  store.syncStatus = r.ok ? 'Sync complete.' : (r.error || 'Sync failed; changes stay queued.');
  render();
}
