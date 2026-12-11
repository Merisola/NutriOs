export const $ = id => document.getElementById(id);

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const lbl = p => p.textContent.replace(/^\S+\s+/, '').trim();

let toastTimer = 0;
export function toast(msg) {
  const el = $('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

export const today = () => new Date().toDateString();
export const iso = d => d.toLocaleDateString('en-CA');
export const todayISO = () => iso(new Date());
export const ago = d => Math.round((new Date(iso(new Date()) + 'T00:00') - new Date(d + 'T00:00')) / 864e5);

/* Valid UUID v4 even where crypto.randomUUID is unavailable (non-secure contexts). */
export const uuid = () => {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const b = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};

export const fmt = m => {
  const h = Math.floor(m / 60) % 24;
  return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

export const mt = m => m < 300 ? 'Snack' : m < 660 ? 'Breakfast' : m < 900 ? 'Lunch' : m < 1080 ? 'Snack' : 'Dinner';
