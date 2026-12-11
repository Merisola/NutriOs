import './styles.css';
import { store, UI, loadLocal, applyTheme } from './state.js';
import { render, setTitle } from './render.js';
import { navigate } from './actions.js';
import { initEvents } from './events.js';
import { initSync } from './sync.js';
import { hasSupabase } from './supabase.js';
import { GROUPS, titles } from './data.js';
import { $, iso, mt } from './utils.js';

loadLocal();

/* Forced login: keep the shell hidden while the stored session is checked.
   The smoke build skips the gate because it never signs in. */
const AUTH_GATE = hasSupabase && import.meta.env.MODE !== 'smoke';
if (AUTH_GATE) {
  document.body.classList.add('auth-locked');
  const gate = $('authGate');
  if (gate) gate.hidden = false;
}

GROUPS.forEach(g => g.forEach(([id]) => {
  $(id).insertAdjacentHTML('afterbegin', '<div class="subtabs">' + g.map(([p, n]) => `<button class="pill${p === id ? ' selected' : ''}" data-click="navigate" data-arg="${p}">${n}</button>`).join('') + '</div>');
}));

document.querySelector('nav [data-page=kitchen] .navtext').textContent = 'Food & Kitchen';

document.querySelectorAll('#overview .eyebrow').forEach(e => {
  if (e.textContent.includes('AUDITOR')) {
    const c = e.closest('.card');
    c.classList.add('audit');
    c.insertAdjacentHTML('beforeend', '<button class="link" data-click="toggleAudit" data-value="self">View full audit →</button>');
  }
});

let raf = 0;
document.addEventListener('pointermove', e => {
  if (raf) return;
  raf = requestAnimationFrame(() => {
    raf = 0;
    document.querySelectorAll('#pageTitle .kl').forEach(el => {
      const r = el.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const k = Math.exp(-(dx * dx + dy * dy) / 24200);
      el.style.fontWeight = Math.round(500 + k * 400);
      el.style.transform = `translateY(${-7 * k}px) scale(${1 + .1 * k})`;
    });
  });
});

const d = new Date();
UI.curSlot = mt(d.getHours() * 60 + d.getMinutes());
$('today').textContent = d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).replace(', ', ' · ').toUpperCase();

initEvents();
applyTheme();
render();
setTitle(titles.overview);
navigate(store.S.start);
$('wDate').value = iso(new Date());

initSync();
