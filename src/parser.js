import { DB, DEFMIN } from './data.js';
import { UI } from './state.js';

const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, half: .5 };

function qty(before, d) {
  const m = before.match(/(?:^|\s)(\d+(?:\.\d+)?|an?|one|two|three|four|five|six|half)\s+(?:[a-z]+\s+){0,2}$/);
  if (!m) return d;
  const n = NUM[m[1]] ?? parseFloat(m[1]);
  return Math.min(20, Math.max(.5, n));
}

function parseBase(text) {
  let t = ' ' + text.toLowerCase() + ' ', min = null;
  const tm = t.match(/\b(?:at|around|by)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/);
  if (tm) {
    let h = +tm[1], m = +(tm[2] || 0);
    if (h >= 1 && h <= 12 && m < 60) {
      if (tm[3]) h = h % 12 + (tm[3] === 'pm' ? 12 : 0);
      else if (h < 7) h += 12;
      min = h * 60 + m;
      t = t.replace(tm[0], ' , ');
    }
  }
  let p = 0, c = 0, f = 0, icon = null;
  const unk = [], items = [];
  t.split(/,|\n|\band\b|\+|&|\bwith\b|\bplus\b/).forEach(seg => {
    let hit = false;
    DB.forEach(([re, nm, ic, P, C, F, d]) => {
      const m = seg.match(re);
      if (!m) return;
      hit = true;
      const q = qty(seg.slice(0, m.index), d);
      p += P * q;
      c += C * q;
      f += F * q;
      icon = icon || ic;
      items.push(nm);
      seg = seg.replace(m[0], ' ');
    });
    const w = seg.replace(/\b(a|an|the|some|my|usual|piece|pieces|slice|slices|of|cup|glass|bowl|plate|then|also|for|breakfast|lunch|dinner|snack|i|had|ate|have|just|small|big|large|one|two|three|four|five|six|half|handful|\d+)\b/g, ' ').trim();
    if (!hit && /[a-z]{3,}/.test(w)) unk.push(w.replace(/\s+/g, ' '));
  });
  return { p, c, f, min, icon, unk, items };
}

/* Portion is global UI state; all callers get the current multiplier. */
export function parse(text) {
  const r = parseBase(text);
  return { ...r, p: r.p * UI.portion, c: r.c * UI.portion, f: r.f * UI.portion };
}

export { qty };
