import {
  store, UI, tot, health, curStreak, ok, src, rebuildDB, ensureDefaults, persist
} from './state.js';
import { FONTS, ACC, PAPERS, NK, NV, COMMON, TRY, QUICK, SPICE, REC, PERM, SLOTS } from './data.js';
import { $, esc, lbl, iso, fmt, mt, today, ago } from './utils.js';
import { parse } from './parser.js';
import { hasSupabase } from './supabase.js';
import { mcpEndpoint } from './mcp.js';

/* ---- primary render ---- */
export function render() {
  const S = store.S, t = tot(), g = S.goals;
  const pp = t.p / g.p, rp = Math.min(pp, 1) * 100;
  const todayEl = $('today');
  if (todayEl) todayEl.textContent = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).replace(', ', ' · ').toUpperCase();
  const list = [...S.meals].sort((a, b) => a.min - b.min);
  $('proteinPct').textContent = Math.round(pp * 100) + '%';
  $('ring').style.background = `conic-gradient(var(--lime) 0 ${rp}%,#ffffff25 ${rp}% 100%)`;
  [['protein', 'p'], ['carb', 'c'], ['fat', 'f']].forEach(([n, k]) => {
    $(n + 'Text').textContent = `${Math.round(t[k])} / ${g[k]} g`;
    $(n + 'Bar').style.width = Math.min(100, t[k] / g[k] * 100) + '%';
  });
  const rows = list.map(row).join(''), kcal = Math.round(t.p * 4 + t.c * 4 + t.f * 9);
  $('mealList').innerHTML = rows || '<div class="empty">Nothing logged yet today. Add your first meal above.</div>';
  $('diaryContent').innerHTML = rows
    ? rows + `<p class="muted" style="font-size:11px;margin:14px 0 0">Today: <b>${kcal} kcal</b> · ${Math.round(t.p)} g protein · ${Math.round(t.c)} g carbs · ${Math.round(t.f)} g fat. Estimates use rough typical servings and are stored ${hasSupabase ? 'locally and synced to your account' : 'only in this browser'}.</p>`
    : '<p class="empty">Your entries appear here as you log them.</p>';
  const days = [...[...Array(6).fill(0), ...(S.hist || [])].slice(-6), Math.round(pp * 100)];
  const hits = days.filter(v => v >= 60).length;
  $('chart').innerHTML = days.map((v, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (days.length - 1 - i));
    return `<div class="day${v >= 60 ? ' hit' : ''}${i === days.length - 1 ? ' today' : ''}"><i style="height:${Math.min(100, Math.max(v, 0))}%" title="${v}% of protein goal"></i><small>${d.toLocaleDateString('en-US', { weekday: 'short' })}</small></div>`;
  }).join('');
  $('weekTag').textContent = `${hits} of ${days.length} days on track`;
  $('hitRate').textContent = Math.round(hits / days.length * 100) + '%';
  $('waterV').textContent = S.water;
  $('checkins').textContent = S.checkins + ' total';
  document.querySelectorAll('#energyPills .pill').forEach(p => p.classList.toggle('selected', lbl(p) === S.energy));
  document.querySelectorAll('#reasonPills .pill').forEach(p => p.classList.toggle('selected', lbl(p) === S.reason));
  $('planRows').innerHTML = S.plan.map((x, i) => `<div class="planrow"><span>${x.slot} · ${esc(x.t)}</span><span><b>${x.time}</b> &nbsp;<button class="link" data-click="logPlanned" data-arg="${i}">Log</button></span></div>`).join('');
  $('pantry').innerHTML = S.pantry.map((x, i) => `<button class="pill" title="Remove" data-click="rmPantry" data-arg="${i}">${esc(x)} <span class="rm">×</span></button>`).join('') || '<span class="empty">Pantry is empty.</span>';
  $('shop').innerHTML = S.shop.map((x, i) => `<div class="planrow shopitem${x.d ? ' done' : ''}" role="checkbox" aria-checked="${x.d}" tabindex="0" data-click="togShop" data-arg="${i}" data-keydown="togShop" data-args='[${i}]' data-keys="Enter Space"><span>${x.d ? '☑' : '☐'} ${esc(x.n)}</span><b>${esc(x.q)}</b></div>`).join('') || '<div class="empty">List is empty.</div>';
  $('gP').value = g.p;
  $('gC').value = g.c;
  $('gF').value = g.f;
  $('avoid').value = S.avoid || '';
  $('remind').checked = !!S.remind;
  $('gW').value = S.goalW || '';
  renderExtra();
  renderMore();
  extra();
  persist();
  window.dispatchEvent(new CustomEvent('nutrios:changed'));
}

/* ---- body / weight / score ---- */
export function renderExtra() {
  const S = store.S;
  document.querySelectorAll('#slotPills .pill').forEach(p => p.classList.toggle('selected', lbl(p) === UI.curSlot));
  $('addBtn').textContent = '＋ Add to ' + UI.curSlot;
  const H = health();
  $('scoreLine').textContent = H ? `Health score ${H.sc}/100 · ${H.plants} plant food${H.plants === 1 ? '' : 's'} · ${H.lowN} low-value item${H.lowN === 1 ? '' : 's'}` : 'Your health score appears once you log a meal.';
  $('hs').textContent = H ? H.sc : '—';
  $('hsNote').textContent = H ? (H.sc >= 70 ? 'Solid day' : H.sc >= 45 ? 'Room to grow' : 'Needs a boost') : '';
  $('plantN').textContent = H ? H.plants : '—';
  $('lowN').textContent = H ? H.lowN : '—';
  $('lowNote').textContent = H && H.low.length ? H.low.join(', ') : '';
  $('mealN').textContent = S.meals.length;
  const W = S.weights, last = W[W.length - 1];
  let chg = 'Log your first weight', gn = 'Set goal in Preferences';
  $('wNow').innerHTML = last ? `${last.kg}<small> kg</small>` : '—';
  if (last) {
    const r = new Date();
    r.setDate(r.getDate() - 7);
    const base = [...W].reverse().find(w => w.d <= iso(r)) || W[0];
    const dl = last.kg - base.kg;
    chg = base === last ? 'First reading' : `${dl > 0 ? '+' : ''}${dl.toFixed(1)} kg vs ${base.d.slice(5)}`;
  }
  $('wChg').textContent = chg;
  if (last && S.goalW) {
    const g = last.kg - S.goalW;
    $('wGoal').innerHTML = Math.abs(g).toFixed(1) + '<small> kg</small>';
    gn = Math.abs(g) < .3 ? 'At goal' : g > 0 ? 'to lose' : 'to gain';
  } else {
    $('wGoal').textContent = '—';
    if (S.goalW) gn = '';
  }
  $('wGoalNote').textContent = gn;
  const pts = W.slice(-14);
  let sv = '';
  if (pts.length > 1) {
    const ks = pts.map(w => w.kg), lo = Math.min(...ks), sp = Math.max(...ks) - lo || 1;
    const xy = pts.map((w, i) => [10 + i * 280 / (pts.length - 1), 50 - (w.kg - lo) / sp * 40]);
    sv = `<polyline fill="none" stroke="var(--green)" stroke-width="2" points="${xy.map(p => p.join(',')).join(' ')}"/>` + xy.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="3" fill="var(--green)"/>`).join('');
  }
  $('wSpark').innerHTML = sv;
  $('wLog').innerHTML = W.slice(-10).reverse().map(w => `<div class="planrow"><span>${esc(w.d)}</span><span><b>${w.kg} kg</b> <button class="x" aria-label="Delete" data-click="delW" data-arg="${esc(w.d)}">✕</button></span></div>`).join('') || '<div class="empty">No weigh-ins yet.</div>';
}

/* ---- meal row (used on overview and diary) ---- */
export function row(m) {
  const has = m.p || m.c || m.f;
  return `<div class="meal" tabindex="0" role="button" style="cursor:pointer" data-click="openMeal" data-arg="${esc(m.id)}" data-keydown="openMeal" data-keys="Enter"><div class="foodicon">${m.photo ? `<img src="${esc(m.photo)}" alt="">` : esc(m.icon || '🍽️')}</div><div class="mealinfo"><b>${esc(m.text)}</b><small>${esc(m.slot || mt(m.min))} · ${fmt(m.min)} · ${esc(m.reason)}${m.ing ? ' · 📝 recipe' : ''}${(m.items || []).some(x => LOWV_ITEMS.includes(x)) ? ' · ⚠ low-value' : ''}${m.unk && m.unk.length ? ' · no estimate for: ' + esc(m.unk.join(', ')) : ''}</small></div><div class="mealmeta">${has ? Math.round(m.p) + 'g <small>protein</small>' : '— <small>no estimate</small>'}</div><button class="x" aria-label="Delete entry" data-click="delMeal" data-arg="${esc(m.id)}" data-stop="true">✕</button></div>`;
}
const LOWV_ITEMS = ['fries', 'pizza', 'burger', 'sambusa', 'sugary drink', 'sweets'];

/* ---- tree, kitchen, compare, theme, foods ---- */
export function renderMore() {
  const S = store.S;
  const st = curStreak(), risk = st > 0 && S.lastLog !== iso(new Date());
  $('tree').innerHTML = treeSvg(st, risk);
  $('treeTag').textContent = st + (st === 1 ? ' day streak' : ' day streak');
  $('treeTitle').textContent = st ? ['Sprouting', 'Growing sapling', 'Young tree', 'Strong tree', 'Thriving tree'][st < 3 ? 0 : st < 7 ? 1 : st < 14 ? 2 : st < 30 ? 3 : 4] : 'Plant your seed';
  $('treeNote').textContent = risk ? 'Log a meal today to protect your tree.' : st ? `Protected today ✓ · best streak ${S.best} days` : S.best ? 'Your tree reset. Start a new one today.' : 'Log a meal to plant it.';
  const avg = (a, b) => {
    const r = S.weights.filter(w => { const g = ago(w.d); return g >= a && g < b; });
    return r.length ? r.reduce((x, w) => x + w.kg, 0) / r.length : null;
  };
  const rows = [['Last month', avg(30, 60)], ['This month', avg(0, 30)], ['Last week', avg(7, 14)], ['This week', avg(0, 7)], ['Goal', S.goalW]].filter(x => x[1] != null);
  if (rows.length < 2) $('cmpBars').innerHTML = '<div class="empty">Log your weight on a few different days to compare weeks and months. A goal weight in Preferences adds a target bar.</div>';
  else {
    const vs = rows.map(x => x[1]), lo = Math.min(...vs) - 1, sp = Math.max(...vs) + 1 - lo;
    $('cmpBars').innerHTML = rows.map(([n, v]) => `<div class="cmp${n === 'Goal' ? ' alt' : ''}"><span>${n}</span><div class="bar2"><i style="width:${(12 + (v - lo) / sp * 85).toFixed(0)}%"></i></div><b>${v.toFixed(1)} kg</b></div>`).join('');
  }
  const d = (a, b) => a != null && b != null ? `${a - b > 0 ? '+' : ''}${(a - b).toFixed(1)} kg` : null;
  const dw = d(avg(0, 7), avg(7, 14)), dm = d(avg(0, 30), avg(30, 60));
  $('cmpNote').textContent = [dw && `This week vs last week: ${dw}`, dm && `This month vs last month: ${dm}`].filter(Boolean).join('  ·  ');
  if (!S.pick || S.pick.d !== today()) S.pick = { d: today(), items: [] };
  S.pick.items = S.pick.items.filter(x => S.pantry.includes(x));
  $('kEdit').textContent = UI.editing ? 'Done' : 'Edit list';
  $('kPantry').innerHTML = S.pantry.map((x, i) => `<button class="pill${S.pick.items.includes(x) ? ' selected' : ''}" aria-pressed="${S.pick.items.includes(x)}" data-click="${UI.editing ? 'rmPantry' : 'pickItem'}" data-arg="${i}">${S.pick.items.includes(x) ? '✓ ' : ''}${esc(x)}${UI.editing ? ' ×' : ''}</button>`).join('') || '<span class="empty">Nothing saved yet.</span>';
  $('kQuick').innerHTML = QUICK.filter(q => ok(q) && !S.pantry.some(x => norm(x) === norm(q))).map(q => `<button class="pill" data-click="tryAdd" data-arg="${esc(q)}">+ ${q}</button>`).join('');
  const ideas = SPICE.filter(x => ok(x.join(' '))), idea = ideas[(S.spice || 0) % ideas.length];
  $('spice').innerHTML = `<p><b>${idea[0]}</b><br><span class="muted">${idea[1]}</span></p><button class="btn ghost" data-click="nextSpice">Another idea</button>`;
  const P = S.pantry.map(norm).filter(Boolean), has = k => k.split('|').some(a => P.some(x => x.includes(a) || a.includes(x)));
  S.mine = S.mine || [];
  S.skip = S.skip || [];
  S.meals.filter(m => m.ing && m.ing.trim()).forEach(m => {
    const n = m.text.trim(), key = n.toLowerCase();
    if (S.skip.includes(key) || REC.some(r => r[0].toLowerCase() === key)) return;
    const x = S.mine.find(y => y.n.toLowerCase() === key);
    if (x) Object.assign(x, { ing: m.ing, p: m.p, c: m.c, f: m.f });
    else S.mine.push({ n, ing: m.ing, p: m.p, c: m.c, f: m.f });
  });
  const ALL = [...REC, ...S.mine.map(x => [x.n, '⭐', x.ing.split(/,|\n|\band\b/).map(norm).filter(Boolean), Math.round(x.p), Math.round(x.c), Math.round(x.f), 0, x.steps || 'Your recipe: ' + x.ing, 'Saved from a meal you logged.', 1])];
  store.ALL = ALL;
  const picks = S.pick.items.map(norm), hit = k => k.split('|').some(a => picks.some(x => x.includes(a) || a.includes(x)));
  const list = ALL.map((r, i) => ({ r, i, u: r[2].filter(hit).length, ms: r[2].filter(k => !has(k)).map(k => k.split('|')[0]) })).filter(x => x.u && ok(x.r[0] + ' ' + x.r[2].join(' ') + ' ' + x.r[7])).sort((a, b) => b.u - a.u || a.ms.length - b.ms.length).slice(0, 5);
  $('recipes').innerHTML = list.map(({ r, i, ms }) => `<div class="item"><b>${r[1]} ${esc(r[0])}</b> <span class="tag">${r[3]} g protein</span><div class="muted">${ms.length ? 'Missing: ' + esc(ms.join(', ')) : 'You have everything.'}</div><div class="muted" style="white-space:pre-wrap">${esc(r[7])}</div><button class="btn secondary" data-click="cookLog" data-arg="${i}">Log it</button>${r[9] ? ` <button class="btn ghost" data-click="forget" data-arg="${i}">Remove</button>` : ''}</div>`).join('') || `<p class="empty">${picks.length ? 'No recipe uses that yet. Log a meal with those ingredients and it will show here.' : 'Tap an ingredient above to see ideas.'}</p>`;
  $('swatches').innerHTML = ACC.map(([n, c]) => `<button class="pill${S.theme.accent === c ? ' selected' : ''}" data-click="setTheme" data-args='["accent","${c}"]'><i style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${c};margin-right:6px"></i>${n}</button>`).join('') + `<label class="pill">Custom <input type="color" value="${S.theme.accent}" data-change="setTheme" data-args='["accent"]' data-value="value" style="vertical-align:middle;border:0;width:22px;height:18px;padding:0;background:none"></label>`;
  $('papers').innerHTML = PAPERS.map(([n, c]) => `<button class="pill${S.theme.paper === c ? ' selected' : ''}" data-click="setTheme" data-args='["paper","${c}"]'><i style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${c};border:1px solid #ccc;margin-right:6px"></i>${n}</button>`).join('');
  $('fonts').innerHTML = Object.keys(FONTS).map(k => `<button class="pill${S.theme.font === k ? ' selected' : ''}" style="font-family:${FONTS[k]};font-size:15px" data-click="setTheme" data-args='["font","${k}"]'>Aa ${k}</button>`).join('');
}

const norm = s => s.toLowerCase().replace(/[\d.\/]+\s*(g|kg|ml|cups?|tbsp|tsp)?\b/g, '').trim().replace(/oes$/, 'o').replace(/s$/, '');

/* ---- extras: vitamins, prefs, cards, fasting, backup ---- */
export function extra() {
  const S = store.S;
  ensureDefaults();
  rebuildDB();
  document.body.classList.toggle('dark', S.dark);
  document.body.classList.toggle('compact', S.compact);
  document.body.style.zoom = S.scale / 100;
  document.documentElement.style.setProperty('--r', S.radius + 'px');
  $('motto').textContent = S.motto;
  document.querySelector('.profile strong').textContent = S.name || 'Your space';
  pickers();
  const from = iso(new Date(Date.now() - 6 * 864e5));
  const week = [...(S.log || []).filter(m => m.d >= from), ...S.meals.map(m => ({ ...m, d: iso(new Date()) }))];
  const days = new Set(week.map(m => m.d)).size || 1;
  const pct = NK.map((_, i) => Math.round(week.flatMap(m => m.items || []).reduce((a, x) => a + (NV[x]?.[i] || 0), 0) / days));
  const low = pct.map((v, i) => v < 60 ? i : -1).filter(i => i >= 0);
  $('vit').innerHTML = week.length ? NK.map((n, i) => `<div class="cmp${pct[i] < 60 ? ' alt' : ''}"><span>${n}</span><div class="bar2"><i style="width:${Math.min(100, pct[i])}%"></i></div><b>${pct[i]}%${pct[i] < 60 ? ' low' : ''}</b></div>`).join('') + '<p class="muted">Rough daily average over logged days, from listed foods only. Not a diagnosis of deficiency.</p>' : '<p class="empty">Log a meal to see this.</p>';
  $('vitShort').innerHTML = !week.length ? '<p class="empty">Log a meal to see this.</p>' : low.length ? low.map(i => `<span class="pill">${NK[i]} ${pct[i]}%</span>`).join(' ') : '<p>Nothing is low.</p>';
  $('vitRec').innerHTML = week.length && low.length ? low.map(i => `<div class="planrow"><span><b>${NK[i]} is low</b><br>Try ${src(i)}</span></div>`).join('') : '<p class="empty">' + (week.length ? 'You are covering all six.' : 'Log meals to get recommendations.') + '</p>';
  mcpUI();
  sizes();
  document.body.classList.toggle('exact', !!S.exact);
  if (!S.exact) {
    const t = tot();
    for (const [n, k] of [['protein', 'p'], ['carb', 'c'], ['fat', 'f']]) {
      const q = t[k] / S.goals[k];
      $(n + 'Text').textContent = !q ? 'Nothing yet' : q < .4 ? 'A start' : q < .8 ? 'Getting there' : 'Plenty';
    }
  }
  if (!S.simple) {
    S.simple = true;
    S.hide = [...new Set([...(S.hide || []), 'VITAMINS & MINERALS', 'WEEKLY MOMENTUM', 'BODY & RECOVERY', 'AI DIET AUDITOR', "TONIGHT'S SUGGESTION"])];
    document.querySelectorAll('#overview .card .eyebrow').forEach(e => e.closest('.card').hidden = S.hide.includes(e.textContent));
  }
  document.querySelectorAll('.fastbox').forEach(b => b.innerHTML = `<button class="pill${S.fast ? ' selected' : ''}" aria-pressed="${!!S.fast}" data-click="toggleFast">${S.fast ? '✓ Fasting: vegan ideas only' : 'I’m fasting'}</button>`);
  if (S.fast) document.querySelectorAll('#overview .card .eyebrow').forEach(e => { if (e.textContent.startsWith('TONIGHT')) e.closest('.card').hidden = true; });
  $('mineList').innerHTML = (S.mine || []).map(x => [x, store.ALL.findIndex(r => r[9] && r[0] === x.n)]).filter(([x]) => ok(x.n + ' ' + x.ing + ' ' + (x.steps || ''))).map(([x, i]) => `<div class="item"><b>${esc(x.n)}</b><div class="muted">${esc(x.ing)}</div><div class="muted" style="white-space:pre-wrap">${esc(x.steps || '')}</div><button class="btn secondary" data-click="cookLog" data-arg="${i}">Log it</button> <button class="btn ghost" data-click="forget" data-arg="${i}">Remove</button></div>`).join('') || '<p class="empty">No saved recipes yet.</p>';
  const has = n => S.pantry.some(x => x.toLowerCase().includes(n.toLowerCase().replace(/(es|s)$/, '')));
  $('tryNext').innerHTML = TRY.filter(([n]) => ok(n) && !has(n)).sort((a, b) => low.includes(b[1]) - low.includes(a[1])).slice(0, 4).map(([n, i]) => `<div class="item"><b>${n}</b> <span class="tag">${NK[i]}</span><div class="muted">${low.includes(i) ? 'You have been low on this lately.' : 'A good source to keep around.'}</div><button class="btn ghost" data-click="tryAdd" data-arg="${esc(n)}">+ Add to my kitchen</button></div>`).join('') || '<p class="empty">Your kitchen covers these.</p>';
  const f14 = iso(new Date(Date.now() - 13 * 864e5)), cnt = {};
  [...(S.log || []).filter(m => m.d >= f14), ...S.meals].forEach(m => (m.items || []).forEach(x => { const k = x + ' (' + m.slot + ')'; cnt[k] = (cnt[k] || 0) + 1; }));
  $('pattern').innerHTML = Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `<div class="planrow"><span>${esc(k)}</span><b>${v}×</b></div>`).join('') || '<p class="empty">No pattern yet.</p>';
  const avg = (a, b) => { const r = S.weights.filter(w => ago(w.d) >= a && ago(w.d) < b); return r.length ? r.reduce((s, w) => s + w.kg, 0) / r.length : null; };
  const L = avg(7, 14), T = avg(0, 7), mx = Math.max(L || 0, T || 0), mn = Math.min(L || mx, T || mx) - 3;
  const bar = (n, v) => `<div><b>${v ? v.toFixed(1) + ' kg' : 'No entry'}</b><i style="height:${v ? Math.max(8, (v - mn) / (mx - mn) * 100) : 2}px"></i>${n}</div>`;
  $('wk').innerHTML = $('wk2').innerHTML = bar('Last week', L) + bar('This week', T) + (L && T ? `<b>${T > L ? '+' : ''}${(T - L).toFixed(1)} kg</b>` : '');
  document.querySelectorAll('#overview .card .eyebrow').forEach(e => e.closest('.card').hidden = S.hide.includes(e.textContent));
  $('prefs').innerHTML = inp('Your name', 'name', 'text') + inp('Motto', 'motto', 'text') + inp('Show grams and calories (optional)', 'exact', 'checkbox') + inp('Dark mode', 'dark', 'checkbox') + inp('Compact layout', 'compact', 'checkbox') + inp('Text size %', 'scale', 'number', 'min="80" max="140"') + inp('Corner roundness', 'radius', 'number', 'min="0" max="32"') + inp('Water goal (L)', 'waterGoal', 'number', 'step="0.25"') +
    `<div class="planrow"><span>Start page</span><select data-change="chg" data-arg="start" data-value="value">${Object.keys(titlesMap).map(p => `<option${p === S.start ? ' selected' : ''}>${p}</option>`).join('')}</select></div><p><b>Cards on Overview</b></p>` +
    [...document.querySelectorAll('#overview .card .eyebrow')].map(e => `<label class="pill"><input type="checkbox" ${e.closest('.card').hidden ? '' : 'checked'} data-change="toggleHide" data-arg="${esc(e.textContent)}" data-value="checked"> ${e.textContent.toLowerCase()}</label>`).join(' ') +
    `<p><b>My own foods</b> (protein, carbs, fat in grams)</p><div class="addrow"><input id="fn" placeholder="Food"><input id="fp" class="field" placeholder="P"><input id="fc" class="field" placeholder="C"><input id="ff" class="field" placeholder="F"><button class="btn" data-click="addFood">Add</button></div>` + (S.foods || []).map((f, i) => `<button class="pill" data-click="delFood" data-arg="${i}">${esc(f.n)} ×</button>`).join('');
  $('waterV').textContent = S.water + ' / ' + S.waterGoal;
  renderAccount();
}

export function setTitle(t) {
  const h = $('pageTitle');
  h.setAttribute('aria-label', t);
  h.innerHTML = t.split(' ').map(w => `<span style="white-space:nowrap">${[...w].map(c => `<span class="kl" aria-hidden="true">${esc(c)}</span>`).join('')}</span>`).join(' ');
}

export function treeSvg(st, risk) {
  const n = Math.min(st, 30), th = 18 + n * 2.2, lv = st ? Math.min(40, st * 2 + 2) : 0;
  let l = '';
  for (let i = 0; i < lv; i++) {
    const a = i * 2.399, r = (6 + (i % 7) * 3 + n * .6) * Math.sqrt((i + 1) / lv);
    l += `<circle cx="${(100 + Math.cos(a) * r * 1.5).toFixed(1)}" cy="${(140 - th + Math.sin(a) * r * .9).toFixed(1)}" r="${6 + (i % 3) * 2}" fill="${i % 3 ? 'var(--green)' : 'var(--lime)'}" opacity="${risk ? .5 : .92}"/>`;
  }
  return `<svg viewBox="0 0 200 170" style="width:100%;max-height:190px" role="img" aria-label="Tree grown from a ${st} day streak"><ellipse cx="100" cy="156" rx="62" ry="8" fill="var(--green2)"/>${st ? `<path d="M96 156 L98 ${150 - th} L102 ${150 - th} L104 156Z" fill="#8a6a4d"/>` : '<circle cx="100" cy="151" r="5" fill="#8a6a4d"/>'}<g class="sway">${l}</g></svg>`;
}

const SIZES = [['A little', .6], ['Normal plate', 1], ['A lot', 1.5]];
export function sizes() {
  document.querySelectorAll('.portion').forEach(b => b.innerHTML = '<span class="muted">How much?</span> ' + SIZES.map(([n, v]) => `<button type="button" class="pill${v === UI.portion ? ' selected' : ''}" data-click="setPortion" data-arg="${v}">${n}</button>`).join(' '));
}

export function pickers() {
  document.querySelectorAll('.picker').forEach(box => {
    const el = $(box.dataset.for);
    if (!el) return;
    const parts = () => el.value.split(',').map(x => x.trim()).filter(Boolean);
    box.innerHTML = '';
    [...COMMON, ...(store.S.foods || []).map(f => f.n)].forEach(n => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = n;
      b.className = 'pill' + (parts().includes(n) ? ' selected' : '');
      b.addEventListener('click', () => {
        const a = parts();
        el.value = (a.includes(n) ? a.filter(x => x !== n) : [...a, n]).join(', ');
        b.classList.toggle('selected');
        if (el.id === 'mName') mEst();
      });
      box.append(b);
    });
  });
}

export function mEst() {
  if (UI.mEd) return;
  const r = parse($('mName').value + ', ' + $('mIng').value);
  $('mP').value = r.p ? Math.round(r.p) : '';
  $('mC').value = r.c ? Math.round(r.c) : '';
  $('mF').value = r.f ? Math.round(r.f) : '';
}

/* ---- settings pieces ---- */
const titlesMap = {
  overview: 1, diary: 1, insights: 1, planner: 1, settings: 1, kitchen: 1, progress: 1, vitamins: 1
};

function inp(l, k, t, x = '') {
  const S = store.S;
  const attr = t === 'checkbox'
    ? `data-change="chg" data-arg="${k}" data-value="checked" ${S[k] ? 'checked' : ''}`
    : `data-change="chg" data-arg="${k}" data-value="${t === 'text' ? 'value' : 'number'}" value="${esc(S[k] ?? '')}"`;
  return `<div class="planrow"><span>${l}</span><input class="field" type="${t}" ${attr} ${x}></div>`;
}

export function mcpUI() {
  const box = $('mcpBox');
  if (!box) return;
  const set = document.activeElement;
  if (box.contains(set) && set.matches('input[type=text],input[type=url],input[type=password]')) return;

  const signedIn = !!store.auth.user;
  const baseUrl = mcpEndpoint();
  const personalUrl = UI.mcpKey ? baseUrl + '?key=' + encodeURIComponent(UI.mcpKey) : '';
  const toolCount = UI.mcpToolsCache ? UI.mcpToolsCache.length : 9;

  let content;
  if (!hasSupabase) {
    content = '<div class="cardhead"><h2>MCP Server</h2><span class="tag">Off</span></div>' +
      '<p class="muted" style="font-size:12px">Add Supabase environment variables to enable the MCP server.</p>';
  } else if (!signedIn) {
    content = '<div class="cardhead"><h2>MCP Server</h2><span class="tag">Sign in required</span></div>' +
      '<p class="muted" style="font-size:12px">Sign in to generate your personal MCP URL and test the connection.</p>' +
      '<button class="btn" data-click="openAuthGate">Open sign in</button>';
  } else {
    const status = UI.mcpKeyBusy ? 'Preparing…' : (UI.mcpKey ? 'Ready' : 'Off');
    const statusTag = UI.mcpKeyBusy ? 'tag' : (UI.mcpKey ? 'tag ok' : 'tag warn');
    const testResult = UI.mcpToolsCache !== null && !UI.mcpKeyBusy
      ? '<div class="muted" style="font-size:11px;margin-top:6px">' + (UI.mcpToolsCache.length > 0 ? '✅ Connected — ' + toolCount + ' tools available' : '❌ Test failed') + '</div>'
      : '';
    const lastUsed = UI.mcpLastUsed ? 'Last used ' + esc(new Date(UI.mcpLastUsed).toLocaleString()) : 'Not used yet';
    const owner = store.auth.user?.email ? 'Signed in as ' + esc(store.auth.user.email) : '';

    const keyHidden = UI.mcpKey ? '' : ' style="display:none"';
    const btnDisabled = (UI.mcpKeyBusy || !UI.mcpKey) ? ' disabled' : '';

    let toolsHtml;
    if (UI.mcpToolsCache && UI.mcpToolsCache.length) {
      toolsHtml = UI.mcpToolsCache.map(t => '<div style="margin:4px 0"><code>' + esc(t.name) + '</code> — ' + esc(t.description || '') + (t.annotations?.readOnlyHint ? ' (read-only)' : '') + '</div>').join('');
    } else {
      toolsHtml = '<div>estimate_meal (read-only) — Draft a meal, recognize foods, show rough macros.</div>' +
        '<div>log_meal (write) — Confirm a draft to log; server computes macros.</div>' +
        '<div>get_meals (read-only) — Meals for a date or range.</div>' +
        '<div>get_nutrition_summary (read-only) — Daily totals, goals, remaining.</div>' +
        '<div>search_foods (read-only) — Built-in + custom foods.</div>' +
        '<div>get_weight_history (read-only) — Recent weights.</div>' +
        '<div>log_weight (write) — Confirm weight; guards on implausible values and &gt;5 kg jumps.</div>' +
        '<div>get_kitchen (read-only) — Pantry, plan, shopping, recipes.</div>' +
        '<div>get_user_preferences (read-only) — Goals, theme, preferences, fasting mode.</div>';
    }

    content = '<div class="cardhead"><h2>MCP Server</h2><span class="' + statusTag + '">' + status + '</span></div>' +
      (owner ? '<div class="muted" style="font-size:11px">' + owner + ' · ' + lastUsed + '</div>' : '') +
      '<div class="fld"><label>Your personal MCP URL</label><div class="addrow"><input id="mcpPersonalUrl" type="text" value="' + esc(personalUrl) + '" readonly' + keyHidden + '><button class="btn ghost" data-click="copyMcpUrl"' + keyHidden + '>Copy</button></div></div>' +
      (!UI.mcpKey && !UI.mcpKeyBusy ? '<p class="muted" style="font-size:12px;margin-top:0">Your key will be generated automatically.</p>' : '') +
      (UI.mcpKeyBusy ? '<div class="muted" style="font-size:11px;margin-top:6px">Generating key…</div>' : '') +
      testResult +
      '<div class="addrow" style="margin-top:8px"><button class="btn secondary" data-click="regenerateMcpKey"' + btnDisabled + '>Regenerate key</button><button class="btn" data-click="testMcpConnection"' + btnDisabled + '>Test connection</button></div>' +
      '<div class="addrow" style="margin-top:8px"><button class="btn ghost" data-click="refreshFromCloud">Refresh meals from cloud</button></div>' +
      '<details style="margin-top:16px"><summary style="cursor:pointer;font-weight:600">Claude Desktop setup</summary>' +
      '<div class="muted" style="font-size:12px;margin-top:8px;line-height:1.5">' +
      '<b>Do not edit <code>claude_desktop_config.json</code></b> — that file is for local stdio servers only.<br>' +
      '<b>Remote servers use Custom Connectors</b> (Settings → Customize → Connectors → + Add → Add custom connector).' +
      '<ol style="margin:8px 0 0 1.2em;padding:0">' +
      '<li>Open <b>Customize → Connectors</b> in Claude Desktop (or <a href="https://claude.ai/settings/connectors" target="_blank" rel="noopener">claude.ai/settings/connectors</a>).</li>' +
      '<li>Click <b>+ Add</b> → <b>Add custom connector</b>.</li>' +
      '<li>Name it (e.g. "NutriOS") and paste your personal MCP URL above.</li>' +
      '<li>Under <b>Authentication</b>, choose <b>No sign in</b> (the key is in the URL).</li>' +
      '<li>Click <b>Add</b>, then enable it from the <b>+</b> menu in a chat.</li>' +
      '</ol>' +
      'Free plan allows one custom connector. The server is called from Anthropic\'s cloud, so it must be a public HTTPS URL.' +
      '</div></details>' +
      '<details style="margin-top:12px"><summary style="cursor:pointer;font-weight:600">Gemini CLI setup</summary>' +
      '<div class="muted" style="font-size:12px;margin-top:8px;line-height:1.5">' +
      'The key is already in the URL, so no header is needed.' +
      '<pre style="background:#111;color:#0f0;padding:8px;border-radius:4px;overflow:auto;margin:8px 0;font-size:11px"><code>gemini mcp add --scope user --transport http nutrios "' + esc(personalUrl) + '"</code></pre>' +
      'Or in <code>~/.gemini/settings.json</code>:' +
      '<pre style="background:#111;color:#0f0;padding:8px;border-radius:4px;overflow:auto;margin:8px 0;font-size:11px"><code>{' +
      '\n  "mcpServers": {' +
      '\n    "nutrios": { "httpUrl": "' + esc(personalUrl) + '" }' +
      '\n  }' +
      '\n}</code></pre>' +
      'Run <code>gemini</code>, then <code>/mcp</code> to verify.' +
      '</div></details>' +
      '<details style="margin-top:12px"><summary style="cursor:pointer;font-weight:600">ChatGPT / OpenAI setup</summary>' +
      '<div class="muted" style="font-size:12px;margin-top:8px;line-height:1.5">' +
      '<b>ChatGPT web (chatgpt.com/plugins)</b> — Add as a plugin:' +
      '<ol style="margin:8px 0 0 1.2em;padding:0">' +
      '<li>Open <b>Plugins</b> → <b>+</b> → <b>Add custom MCP server</b>.</li>' +
      '<li>Paste your personal MCP URL. Choose <b>No authentication</b>.</li>' +
      '<li>Create and install the plugin. Use <code>@NutriOS</code> in chat.</li>' +
      '</ol>' +
      '<b>OpenAI API</b> — Use the Bearer header fallback with the same key:' +
      '<pre style="background:#111;color:#0f0;padding:8px;border-radius:4px;overflow:auto;margin:8px 0;font-size:11px"><code>Authorization: Bearer ' + esc(UI.mcpKey) + '</code></pre>' +
      'Note: ChatGPT has no static-header field, so the query key is what makes it work on the web. Full MCP (including write tools) requires Business/Enterprise workspace; Pro gets read/fetch only.' +
      '</div></details>' +
      '<details style="margin-top:12px"><summary style="cursor:pointer;font-weight:600">Available tools (' + toolCount + ')</summary>' +
      '<div class="muted" style="font-size:12px;margin-top:8px;line-height:1.5">' +
      toolsHtml +
      '<p style="margin-top:8px">All write tools require <code>confirm:true</code>. Unknown foods need <code>confirm_unknown:true</code>. Weight jumps &gt;5 kg need <code>acknowledge_jump:true</code>. The server never trusts client-supplied macros.</p>' +
      '</details>';
  }

  box.innerHTML = content;
}

function renderAccount() {
  const box = $('accountBox');
  if (!box) return;
  /* A polling refresh must not wipe what the user is typing. */
  const active = document.activeElement;
  if (box.contains(active) && active.matches('input')) return;
  if (UI.passwordBusy) return;
  if (!hasSupabase) {
    box.innerHTML = `<div class="eyebrow">CLOUD SYNC</div><h2 style="margin:5px 0 10px">Local mode</h2><p class="muted" style="font-size:12px">This copy stores data in this browser only. Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> to <code>.env.local</code>, then run the SQL in <code>supabase/migrations</code> to enable accounts and sync.</p><div id="syncStatus" class="muted" style="font-size:11px"></div>`;
    return;
  }
  const user = store.auth.user;
  if (!user) {
    box.innerHTML = `<div class="eyebrow">CLOUD SYNC</div><h2 style="margin:5px 0 10px">Signed out</h2><p class="muted" style="font-size:12px">The sign-in page opens automatically when the app is locked. Use your email and password, or a one-time email link.</p><button class="btn" data-click="openAuthGate">Open sign in</button><div id="syncStatus" class="muted" style="font-size:11px;margin-top:10px">${esc(store.syncStatus || '')}</div>`;
    return;
  }
  const last = store.lastSync ? new Date(store.lastSync).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'not yet this session';
  box.innerHTML = `<div class="eyebrow">CLOUD SYNC</div><h2 style="margin:5px 0 10px">Signed in</h2><p class="muted" style="font-size:12px;margin:0">${esc(user.email || '')}</p><div id="syncStatus" class="muted" style="font-size:11px;margin:6px 0 2px">${esc(store.syncStatus || 'Synced locally')}</div><div class="muted" style="font-size:11px;margin-bottom:10px">Last refresh: ${esc(last)}</div><div class="addrow" style="margin-top:0"><button class="btn secondary" data-click="syncNow">Sync now</button><button class="btn" data-click="refreshFromCloud">Refresh from cloud</button><button class="btn ghost" data-click="signOut">Sign out</button></div>` +
    `<div style="margin-top:18px;padding-top:14px;border-top:1px solid var(--line)"><h3 style="margin:0 0 4px;font-size:13px">Set or change password</h3><p class="muted" style="font-size:11px;margin:0 0 10px">Once a password is set, signing in needs no email. Use at least 6 characters.</p><div class="fld"><label for="newPassword">New password</label><input id="newPassword" type="password" autocomplete="new-password" placeholder="New password" data-keydown="savePassword" data-keys="Enter"></div><div class="fld"><label for="confirmPassword">Confirm password</label><input id="confirmPassword" type="password" autocomplete="new-password" placeholder="Repeat password" data-keydown="savePassword" data-keys="Enter"></div><button class="btn" data-click="savePassword"${UI.passwordBusy ? ' disabled' : ''}>${UI.passwordBusy ? 'Saving…' : 'Save password'}</button></div>`;
}
