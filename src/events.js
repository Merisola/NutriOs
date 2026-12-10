import * as A from './actions.js';
import { $ } from './utils.js';

const TYPE_ATTR = { click: 'click', change: 'change', input: 'input', keydown: 'keydown' };

function argsFor(el) {
  let args = [];
  if (el.dataset.args) {
    try { args = JSON.parse(el.dataset.args); } catch (e) { args = []; }
  } else if (el.dataset.arg !== undefined) {
    args = [el.dataset.arg];
  }
  const v = el.dataset.value;
  if (v === 'self') args.push(el);
  else if (v === 'value') args.push(el.value);
  else if (v === 'checked') args.push(el.checked);
  else if (v === 'number') args.push(Number(el.value));
  else if (v === 'files') args.push(el.files);
  return args;
}

function run(el, event, type) {
  const name = el.dataset[type];
  if (!name) return;
  const fn = A[name];
  if (typeof fn !== 'function') {
    console.warn('NutriOS: unknown action', name);
    return;
  }
  if (type === 'keydown') {
    const keys = (el.dataset.keys || 'Enter').split(/\s+/);
    if (!keys.includes(event.key)) return;
    if (event.key === ' ' || event.key === 'Enter') event.preventDefault();
  }
  if (el.dataset.stop === 'true') event.stopPropagation();
  fn(...argsFor(el));
}

function delegate(type, event) {
  const el = event.target.closest?.(`[data-${type}]`);
  if (!el) return;
  run(el, event, type);
}

export function initEvents() {
  ['click', 'change', 'input', 'keydown'].forEach(type => {
    document.addEventListener(type, e => delegate(type, e), type === 'keydown');
  });

  $('foodInput').addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      A.logMeal();
    }
  });

  $('modal').addEventListener('click', e => {
    if (e.target === $('modal')) A.closeModal();
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') A.closeAll();
  });
}
