import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, json, fail } from '../_shared/cors.ts';

const MCP_VERSION = '2025-06-18';
const SUPPORTED_VERSIONS = new Set(['2024-11-05', '2025-03-26', '2025-06-18']);
const SLOTS = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];

type FoodTuple = [RegExp, string, string, number, number, number, number];
type Food = { re: RegExp; name: string; icon: string; p: number; c: number; f: number; q: number };
type CustomFood = { name: string; p: number; c: number; f: number };
type Auth = { userId: string; db: any; viaToken: boolean; timezone?: string };

/* Mirrors src/data.js so MCP estimates match the app. */
const BASE: FoodTuple[] = [
  [/\binjera fir ?fir\b/, 'injera firfir', '🥘', 7, 45, 9, 1],
  [/\b(dabo|bread) fir ?fir\b/, 'dabo firfir', '🍞', 7, 45, 10, 1],
  [/\bfir ?fir\b/, 'injera firfir', '🥘', 7, 45, 9, 1],
  [/\bsils\b/, 'sils', '🍅', 2, 9, 7, 1],
  [/\b(test[iy] )?soy[a]?\b/, 'testi soya', '🫘', 16, 10, 6, 1],
  [/\bkinche\b/, 'kinche', '🥣', 7, 35, 6, 1],
  [/\bkik\b/, 'kik wot', '🍲', 10, 24, 6, 1],
  [/\batkilt\b/, 'atkilt', '🥬', 3, 18, 7, 1],
  [/\bayib\b/, 'ayib', '🧀', 8, 2, 5, 1],
  [/\bkolo\b/, 'kolo', '🌾', 6, 30, 4, 1],
  [/\beggs?\b/, 'egg', '🍳', 6, .6, 5, 2],
  [/\b(kita|chechebsa)\b/, 'kita', '🫓', 4, 25, 3, 1],
  [/\binjera\b/, 'injera', '🫓', 4, 30, 1, 1],
  [/\b(misir|lentils?)\b/, 'misir', '🥘', 9, 20, 6, 1],
  [/\b(gomen|collards?)\b/, 'gomen', '🥬', 3, 6, 4, 1],
  [/\bshiro\b/, 'shiro', '🍲', 9, 18, 8, 1],
  [/\bdoro\b/, 'doro wot', '🍗', 20, 6, 12, 1],
  [/\b(tibs|kitfo)\b/, 'tibs', '🥩', 25, 2, 16, 1],
  [/\b(ful|foul|beans?|chickpeas?|hummus)\b/, 'beans', '🫘', 9, 22, 5, 1],
  [/\b(yogh?urt|laban)\b/, 'yoghurt', '🥣', 12, 7, 4, 1],
  [/\bmilk\b/, 'milk', '🥛', 8, 12, 5, 1],
  [/\b(coffee|tea|buna|shai)\b/, 'coffee', '☕', .3, 0, 0, 1],
  [/\bbananas?\b/, 'banana', '🍌', 1.3, 27, .4, 1],
  [/\b(apples?|oranges?|mango(es)?|papaya|fruit|berries)\b/, 'fruit', '🍎', 1, 22, .3, 1],
  [/\brice\b/, 'rice', '🍚', 4, 45, .5, 1],
  [/\b(pasta|spaghetti|macaroni|noodles)\b/, 'pasta', '🍝', 8, 43, 1, 1],
  [/\b(bread|toast|dabo)\b/, 'bread', '🍞', 4, 25, 1.5, 1],
  [/\b(oats|oatmeal|porridge|genfo)\b/, 'oats', '🥣', 6, 27, 3, 1],
  [/\bchicken\b/, 'chicken', '🍗', 30, 0, 7, 1],
  [/\b(beef|meat|lamb|goat)\b/, 'beef', '🥩', 26, 0, 15, 1],
  [/\b(fish|tuna|salmon)\b/, 'fish', '🐟', 22, 0, 5, 1],
  [/\b(salad|vegetables?|veggies|greens|cabbage|carrots?|tomato(es)?)\b/, 'veg', '🥗', 2, 8, .5, 1],
  [/\bpotato(es)?\b/, 'potato', '🥔', 3, 35, .3, 1],
  [/\bavocado\b/, 'avocado', '🥑', 2, 9, 15, 1],
  [/\b(nuts?|peanuts?|almonds?|cashews?)\b/, 'nuts', '🥜', 7, 6, 14, 1],
  [/\bcheese\b/, 'cheese', '🧀', 7, 1, 9, 1],
  [/\b(sambusa|samosa)\b/, 'sambusa', '🥟', 6, 20, 12, 1],
  [/\bpizza\b/, 'pizza', '🍕', 12, 33, 10, 1],
  [/\bburger\b/, 'burger', '🍔', 25, 35, 25, 1],
  [/\b(fries|chips)\b/, 'fries', '🍟', 4, 40, 17, 1],
  [/\bshake\b/, 'shake', '🥤', 25, 5, 2, 1],
  [/\b(soda|cola|fanta|sprite|juice)\b/, 'sugary drink', '🥤', 0, 28, 0, 1],
  [/\b(cakes?|biscuits?|cookies?|candy|chocolate|donuts?|ice cream|sweets?)\b/, 'sweets', '🍰', 3, 35, 12, 1]
];

const FOODS: Food[] = BASE.map(([re, name, icon, p, c, f, q]) => ({ re, name, icon, p, c, f, q }));
const NUM: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, half: .5 };

const INSTRUCTIONS = `You are connected to NutriOS, a personal food and weight tracker.

Rules you must follow:
- Never invent foods, portions, nutrition numbers, dates, or user data. Only state what the tools return.
- If a request is ambiguous, missing an amount, or contains foods the estimator did not recognize, ask one short clarifying question before acting.
- Before adding or editing anything, show a draft and ask the user to confirm. Call estimate_meal first for meals. Only pass confirm:true after the user explicitly agrees.
- Never send protein, carbs, or fat values to log_meal. The server computes them from its own food data.
- If a tool returns needs_clarification or needs_confirmation, relay that question. Do not work around it.
- Dates default to the user's local date from their NutriOS profile timezone. Explicit date arguments win.
- Times are the user's local time. Use the tools' slot suggestions rather than assuming a timezone.
- Be encouraging and non-judgmental. Never give medical advice.`;

const TOOLS = [
  {
    name: 'estimate_meal',
    description: 'READ-ONLY draft. ALWAYS call this before log_meal. Returns recognized foods, unknown items, and rough per-serving nutrition. If needs_clarification is true, ask the user instead of logging.',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'What the user says they ate, e.g. "two eggs, kita and a banana"' },
        portion: { type: 'number', description: 'Portion multiplier from 0.5 to 3 (default 1)' },
        date: { type: 'string', description: 'YYYY-MM-DD; defaults to the user local date' },
        time: { type: 'string', description: 'Local time HH:MM, used to suggest a meal slot' }
      },
      required: ['text']
    }
  },
  {
    name: 'log_meal',
    description: 'WRITE. Only after the user confirms a draft from estimate_meal. Requires confirm:true. The server estimates nutrition itself; never send macros. If unknown foods were reported, either ask the user or pass confirm_unknown:true after they agree.',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Confirmed meal description' },
        slot: { type: 'string', enum: SLOTS, description: 'Optional meal slot; derived from time when omitted' },
        date: { type: 'string', description: 'YYYY-MM-DD; defaults to the user local date' },
        time: { type: 'string', description: 'Local time HH:MM' },
        portion: { type: 'number', description: 'Portion multiplier from 0.5 to 3' },
        note: { type: 'string', description: 'Optional note' },
        confirm: { type: 'boolean', description: 'Must be true, and only after the user agrees to the draft' },
        confirm_unknown: { type: 'boolean', description: 'Set true only after the user agrees to log unrecognized foods without an estimate' }
      },
      required: ['text', 'confirm']
    }
  },
  {
    name: 'get_meals',
    description: 'READ-ONLY. Get meals for one date or a date range. Defaults to the user local date.',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'YYYY-MM-DD (defaults to the user local date)' },
        start_date: { type: 'string', description: 'Range start YYYY-MM-DD' },
        end_date: { type: 'string', description: 'Range end YYYY-MM-DD' }
      }
    }
  },
  {
    name: 'get_nutrition_summary',
    description: 'READ-ONLY. Daily totals and how much remains against the user goals.',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    inputSchema: {
      type: 'object',
      properties: { date: { type: 'string', description: 'YYYY-MM-DD (defaults to the user local date)' } }
    }
  },
  {
    name: 'search_foods',
    description: 'READ-ONLY. Search the built-in food estimates and the user custom foods.',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Food name to search' },
        limit: { type: 'number', description: 'Max results, default 10' }
      },
      required: ['query']
    }
  },
  {
    name: 'get_weight_history',
    description: 'READ-ONLY. Recent weight entries, newest first.',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    inputSchema: {
      type: 'object',
      properties: { limit: { type: 'number', description: 'Max entries, default 30' } }
    }
  },
  {
    name: 'log_weight',
    description: 'WRITE. Only after the user confirms. Requires confirm:true. Refuses implausible values and unusually large jumps unless acknowledge_jump:true is passed after the user agrees.',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        kg: { type: 'number', description: 'Weight in kilograms' },
        date: { type: 'string', description: 'YYYY-MM-DD; defaults to the user local date' },
        confirm: { type: 'boolean', description: 'Must be true after the user agrees' },
        acknowledge_jump: { type: 'boolean', description: 'Set true only after the user confirms a >5 kg change' }
      },
      required: ['kg', 'confirm']
    }
  },
  {
    name: 'get_kitchen',
    description: 'READ-ONLY. Pantry, meal plan, shopping list, and saved recipes.',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'get_user_preferences',
    description: 'READ-ONLY. Goals, theme, and preferences, including foods to avoid and fasting mode.',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    inputSchema: { type: 'object', properties: {} }
  }
];

function round(n: number) { return Math.round(n * 10) / 10; }

function qty(before: string, d: number) {
  const m = before.match(/(?:^|\s)(\d+(?:\.\d+)?|an?|one|two|three|four|five|six|half)\s+(?:[a-z]+\s+){0,2}$/);
  if (!m) return d;
  const n = NUM[m[1]] ?? parseFloat(m[1]);
  return Math.min(20, Math.max(.5, n));
}

function escapeRe(s: string) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function buildFoods(custom: CustomFood[]): Food[] {
  const mine = (custom || []).map(f => ({
    re: new RegExp(`\\b${escapeRe(String(f.name).toLowerCase())}\\b`),
    name: String(f.name).toLowerCase(),
    icon: '✳️', p: Number(f.p) || 0, c: Number(f.c) || 0, f: Number(f.f) || 0, q: 1
  }));
  return [...mine, ...FOODS];
}

function parseMeal(text: string, custom: CustomFood[], portion = 1) {
  const foods = buildFoods(custom);
  let p = 0, c = 0, f = 0, icon = '';
  const items: { name: string; qty: number; protein: number; carbs: number; fat: number }[] = [];
  const unk: string[] = [];
  (' ' + String(text || '').toLowerCase() + ' ').split(/,|\n|\band\b|\+|&|\bwith\b|\bplus\b/).forEach(seg => {
    let hit = false;
    for (const food of foods) {
      const m = seg.match(food.re);
      if (!m) continue;
      hit = true;
      const q = qty(seg.slice(0, m.index ?? 0), food.q);
      const pr = food.p * q, ca = food.c * q, fa = food.f * q;
      p += pr; c += ca; f += fa;
      icon = icon || food.icon;
      items.push({ name: food.name, qty: q, protein: round(pr), carbs: round(ca), fat: round(fa) });
      seg = seg.replace(m[0], ' ');
    }
    const w = seg.replace(/\b(a|an|the|some|my|usual|piece|pieces|slice|slices|of|cup|glass|bowl|plate|then|also|for|breakfast|lunch|dinner|snack|i|had|ate|have|just|small|big|large|one|two|three|four|five|six|half|handful|\d+)\b/g, ' ').trim();
    if (!hit && /[a-z]{3,}/.test(w)) unk.push(w.replace(/\s+/g, ' '));
  });
  const mult = Math.min(3, Math.max(.5, Number(portion) || 1));
  return {
    items, unknown: unk, icon: icon || '🍽️', portion: mult,
    totals: {
      protein: round(p * mult), carbs: round(c * mult), fat: round(f * mult),
      calories: Math.round((p * 4 + c * 4 + f * 9) * mult)
    }
  };
}

function validTimezone(tz?: string) {
  if (!tz) return 'UTC';
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date()); return tz; } catch (e) { return 'UTC'; }
}

/* The app stores the browser timezone in profiles.prefs.timezone. Fall back to
   UTC only when the profile has never been opened or the zone is invalid. */
function localNow(timezone?: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: validTimezone(timezone), year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(new Date());
  const get = (t: string) => parts.find(p => p.type === t)?.value || '';
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    minutes: Number(get('hour')) * 60 + Number(get('minute'))
  };
}

function day(v?: string, timezone?: string) { return /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : localNow(timezone).date; }
function badDate(v?: string) { return !!v && !/^\d{4}-\d{2}-\d{2}$/.test(String(v)); }

function suggestedSlot(time?: string, timezone?: string) {
  const min = minutes(time, timezone);
  return min < 300 ? 'Snack' : min < 660 ? 'Breakfast' : min < 900 ? 'Lunch' : min < 1080 ? 'Snack' : 'Dinner';
}

function minutes(time?: string, timezone?: string) {
  if (/^\d{1,2}:\d{2}$/.test(String(time || ''))) {
    const [h, m] = String(time).split(':').map(Number);
    return h * 60 + m;
  }
  return localNow(timezone).minutes;
}

async function loadCustom(ctx: Auth) {
  const { data } = await ctx.db.from('custom_foods').select('name,p,c,f').eq('user_id', ctx.userId).is('deleted_at', null);
  return (data || []) as CustomFood[];
}

async function estimateMeal(ctx: Auth, args: any) {
  if (!String(args.text || '').trim()) throw new Error('A meal description is required.');
  const custom = await loadCustom(ctx);
  const parsed = parseMeal(args.text, custom, args.portion);
  const out: any = {
    draft: true,
    text: String(args.text).trim(),
    date: day(args.date, ctx.timezone),
    slot: suggestedSlot(args.time, ctx.timezone),
    ...parsed,
    needs_clarification: parsed.items.length === 0,
    question: parsed.items.length === 0
      ? 'I could not match any foods in that description. What was in it, and roughly how much?'
      : undefined,
    warnings: parsed.unknown.length
      ? [`No estimate for: ${parsed.unknown.join(', ')}. Ask the user before logging.`]
      : []
  };
  if (badDate(args.date)) out.warning = `Ignored invalid date "${args.date}"; using ${out.date}.`;
  return out;
}

async function logMeal(ctx: Auth, args: any) {
  if (args.confirm !== true) return { ok: false, needs_confirmation: true, question: 'Show the user the draft and ask them to confirm before logging.' };
  if (!String(args.text || '').trim()) throw new Error('A meal description is required.');
  if (badDate(args.date)) throw new Error('Date must be YYYY-MM-DD.');

  const custom = await loadCustom(ctx);
  const parsed = parseMeal(args.text, custom, args.portion);
  if (!parsed.items.length) {
    return { ok: false, needs_clarification: true, unknown: parsed.unknown, question: 'I could not match any foods. What was in the meal, and roughly how much?' };
  }
  if (parsed.unknown.length && args.confirm_unknown !== true) {
    return {
      ok: false, needs_clarification: true, unknown: parsed.unknown,
      draft: parsed,
      question: `I could not estimate ${parsed.unknown.join(', ')}. Should I log the meal without those, or can you describe them another way?`
    };
  }

  const slot = SLOTS.includes(args.slot) ? args.slot : suggestedSlot(args.time, ctx.timezone);
  const min = minutes(args.time, ctx.timezone);
  const date = day(args.date, ctx.timezone);
  const id = 'm' + Date.now() + Math.floor(Math.random() * 1000);
  const text = String(args.text).trim();
  const { error } = await ctx.db.from('meals').insert({
    id, user_id: ctx.userId, date, slot, min,
    text: text.charAt(0).toUpperCase() + text.slice(1),
    p: parsed.totals.protein, c: parsed.totals.carbs, f: parsed.totals.fat,
    items: parsed.items.map(i => i.name), icon: parsed.icon,
    note: args.note ? String(args.note) : null,
    unk: parsed.unknown, reason: 'Fuel',
    updated_at: new Date().toISOString()
  });
  if (error) throw error;
  return { ok: true, id, date, slot, text, items: parsed.items, unknown: parsed.unknown, totals: parsed.totals };
}

async function getMeals(ctx: Auth, args: any) {
  if (badDate(args.date) || badDate(args.start_date) || badDate(args.end_date)) throw new Error('Dates must be YYYY-MM-DD.');
  let q = ctx.db.from('meals')
    .select('id,date,slot,min,text,p,c,f,items,icon,note,unk,reason,photo_path')
    .eq('user_id', ctx.userId).is('deleted_at', null);
  if (args.date) q = q.eq('date', args.date);
  else if (args.start_date && args.end_date) q = q.gte('date', args.start_date).lte('date', args.end_date);
  else q = q.eq('date', day(undefined, ctx.timezone));
  const { data, error } = await q.order('date', { ascending: true }).order('min', { ascending: true });
  if (error) throw error;
  return { meals: data || [] };
}

async function nutritionSummary(ctx: Auth, args: any) {
  const date = day(args.date, ctx.timezone);
  const { data, error } = await ctx.db.from('meals').select('p,c,f')
    .eq('user_id', ctx.userId).eq('date', date).is('deleted_at', null);
  if (error) throw error;
  const t = (data || []).reduce((a: any, m: any) => ({ p: a.p + (Number(m.p) || 0), c: a.c + (Number(m.c) || 0), f: a.f + (Number(m.f) || 0) }), { p: 0, c: 0, f: 0 });
  const { data: profile } = await ctx.db.from('profiles').select('goals').eq('user_id', ctx.userId).maybeSingle();
  const goals = profile?.goals || { p: 100, c: 210, f: 70 };
  const totals = { protein: round(t.p), carbs: round(t.c), fat: round(t.f), calories: Math.round(t.p * 4 + t.c * 4 + t.f * 9) };
  return {
    date, totals, goals,
    remaining: {
      protein: Math.round((Number(goals.p) || 0) - t.p),
      carbs: Math.round((Number(goals.c) || 0) - t.c),
      fat: Math.round((Number(goals.f) || 0) - t.f)
    }
  };
}

async function searchFoods(ctx: Auth, args: any) {
  const q = String(args.query || '').trim().toLowerCase();
  if (!q) throw new Error('A search query is required.');
  const limit = Math.min(50, Math.max(1, Number(args.limit) || 10));
  const custom = await loadCustom(ctx);
  const results = [
    ...custom.filter(f => String(f.name).toLowerCase().includes(q)).map(f => ({ name: f.name, icon: '✳️', serving: '1 serving', protein: f.p, carbs: f.c, fat: f.f, source: 'custom' })),
    ...BASE.filter(([, name]) => name.includes(q)).map(([, name, icon, p, c, f]) => ({ name, icon, serving: '1 serving', protein: p, carbs: c, fat: f, source: 'builtin' }))
  ];
  return { query: q, results: results.slice(0, limit), total: results.length };
}

async function weightHistory(ctx: Auth, args: any) {
  const limit = Math.min(365, Math.max(1, Number(args.limit) || 30));
  const { data, error } = await ctx.db.from('weights').select('date,kg')
    .eq('user_id', ctx.userId).is('deleted_at', null)
    .order('date', { ascending: false }).limit(limit);
  if (error) throw error;
  return { entries: data || [] };
}

async function logWeight(ctx: Auth, args: any) {
  if (args.confirm !== true) return { ok: false, needs_confirmation: true, question: 'Ask the user to confirm the weight before logging.' };
  const kg = Number(args.kg);
  if (!Number.isFinite(kg) || kg < 20 || kg > 400) return { ok: false, needs_clarification: true, question: 'That weight looks implausible. Please confirm the value in kilograms.' };
  if (badDate(args.date)) throw new Error('Date must be YYYY-MM-DD.');
  const date = day(args.date, ctx.timezone);

  const { data: last } = await ctx.db.from('weights').select('date,kg')
    .eq('user_id', ctx.userId).is('deleted_at', null)
    .order('date', { ascending: false }).limit(1).maybeSingle();
  if (last && Math.abs(kg - Number(last.kg)) > 5 && args.acknowledge_jump !== true) {
    return {
      ok: false, needs_confirmation: true, last,
      question: `That is more than 5 kg from the last entry (${last.kg} kg on ${last.date}). Is ${kg} kg correct?`
    };
  }

  const { error } = await ctx.db.from('weights').upsert({
    user_id: ctx.userId, date, kg, deleted_at: null, updated_at: new Date().toISOString()
  }, { onConflict: 'user_id,date' });
  if (error) throw error;
  return { ok: true, date, kg };
}

async function getKitchen(ctx: Auth) {
  const [pantry, plan, shop, recipes] = await Promise.all([
    ctx.db.from('pantry').select('item').eq('user_id', ctx.userId).is('deleted_at', null),
    ctx.db.from('plan').select('slot,text,time').eq('user_id', ctx.userId).is('deleted_at', null),
    ctx.db.from('shop').select('id,name,qty,done').eq('user_id', ctx.userId).is('deleted_at', null),
    ctx.db.from('recipes').select('name,ingredients,steps,p,c,f').eq('user_id', ctx.userId).is('deleted_at', null)
  ]);
  return {
    pantry: (pantry.data || []).map((x: any) => x.item),
    plan: plan.data || [],
    shopping: shop.data || [],
    recipes: recipes.data || []
  };
}

async function getUserPreferences(ctx: Auth) {
  const { data, error } = await ctx.db.from('profiles').select('goals,theme,prefs').eq('user_id', ctx.userId).maybeSingle();
  if (error) throw error;
  return data || { goals: { p: 100, c: 210, f: 70 }, theme: {}, prefs: {} };
}

async function runTool(ctx: Auth, name: string, args: any) {
  switch (name) {
    case 'estimate_meal': return estimateMeal(ctx, args);
    case 'log_meal': return logMeal(ctx, args);
    case 'get_meals': return getMeals(ctx, args);
    case 'get_nutrition_summary': return nutritionSummary(ctx, args);
    case 'search_foods': return searchFoods(ctx, args);
    case 'get_weight_history': return weightHistory(ctx, args);
    case 'log_weight': return logWeight(ctx, args);
    case 'get_kitchen': return getKitchen(ctx);
    case 'get_user_preferences': return getUserPreferences(ctx);
    default: throw new Error(`Unknown tool: ${name}`);
  }
}

async function sha256Hex(input: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

async function withTimezone(base: Omit<Auth, 'timezone'>): Promise<Auth> {
  try {
    const { data } = await base.db.from('profiles').select('prefs').eq('user_id', base.userId).maybeSingle();
    const tz = data?.prefs?.timezone;
    if (typeof tz === 'string' && tz) return { ...base, timezone: validTimezone(tz) };
  } catch (e) { /* profile may not exist yet */ }
  return base;
}

async function authenticate(req: Request): Promise<Auth | null> {
  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!url || !serviceKey) return null;

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

  /* 1. ?key=<secret> query parameter (primary for personal URL) */
  const reqUrl = new URL(req.url);
  const keyParam = reqUrl.searchParams.get('key');
  if (keyParam && keyParam.startsWith('nt_mcp_')) {
    const { data, error } = await admin.from('mcp_keys')
      .select('user_id').eq('secret', keyParam).maybeSingle();
    if (!error && data) {
      admin.from('mcp_keys').update({ last_used_at: new Date().toISOString() }).eq('user_id', data.user_id).then(() => {}, () => {});
      return withTimezone({ userId: data.user_id, db: admin, viaToken: true });
    }
  }

  /* 2. Authorization: Bearer <same secret> (fallback) */
  const authHeader = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (authHeader && authHeader.startsWith('nt_mcp_')) {
    const { data, error } = await admin.from('mcp_keys')
      .select('user_id').eq('secret', authHeader).maybeSingle();
    if (!error && data) {
      admin.from('mcp_keys').update({ last_used_at: new Date().toISOString() }).eq('user_id', data.user_id).then(() => {}, () => {});
      return withTimezone({ userId: data.user_id, db: admin, viaToken: true });
    }
  }

  /* 3. Legacy long-lived tokens (nt_mcp_... stored as hash in mcp_tokens) */
  if (authHeader.startsWith('nt_mcp_')) {
    const hash = await sha256Hex(authHeader);
    const { data, error } = await admin.from('mcp_tokens')
      .select('id,user_id,revoked_at').eq('token_hash', hash).maybeSingle();
    if (error || !data || data.revoked_at) return null;
    admin.from('mcp_tokens').update({ last_used_at: new Date().toISOString() }).eq('id', data.id).then(() => {}, () => {});
    return withTimezone({ userId: data.user_id, db: admin, viaToken: true });
  }

  /* 4. Short-lived Supabase access token from the app session. */
  const { data, error } = await admin.auth.getUser(authHeader);
  if (error || !data?.user) return null;
  const userDb = anonKey
    ? createClient(url, anonKey, { global: { headers: { Authorization: `Bearer ${authHeader}` } }, auth: { persistSession: false } })
    : admin;
  return withTimezone({ userId: data.user.id, db: userDb, viaToken: false });
}

function rpcOk(id: any, result: unknown) { return { jsonrpc: '2.0', id, result }; }
function rpcErr(id: any, code: number, message: string) { return { jsonrpc: '2.0', id, error: { code, message } }; }

function fail403(message: string) {
  return new Response(JSON.stringify({ error: message }), {
    status: 403,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

async function handle(ctx: Auth, msg: any) {
  const { id, method, params } = msg || {};
  if (!method) return rpcErr(id, -32600, 'Invalid request');

  if (method === 'initialize') {
    const requested = params?.protocolVersion;
    return rpcOk(id, {
      protocolVersion: SUPPORTED_VERSIONS.has(requested) ? requested : MCP_VERSION,
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: 'NutriOS', version: '1.0.0' },
      instructions: INSTRUCTIONS + (ctx.timezone ? `\n- The user's profile timezone is ${ctx.timezone}. Default dates and times use this zone.` : '')
    });
  }
  if (method === 'notifications/initialized') return null;
  if (method === 'ping') return rpcOk(id, {});
  if (method === 'tools/list') return rpcOk(id, { tools: TOOLS });
  if (method === 'tools/call') {
    const name = params?.name;
    if (!TOOLS.some(t => t.name === name)) return rpcErr(id, -32601, `Unknown tool: ${name}`);
    try {
      const result = await runTool(ctx, name, params?.arguments || {});
      return rpcOk(id, { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }], structuredContent: result });
    } catch (e) {
      return rpcOk(id, { content: [{ type: 'text', text: String(e?.message || e) }], isError: true });
    }
  }
  return rpcErr(id, -32601, `Method not found: ${method}`);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return fail('Method not allowed', 405);

  const ctx = await authenticate(req);
  if (!ctx) return fail403('Invalid or missing MCP key');

  let body: any;
  try { body = await req.json(); } catch (e) { return fail('Invalid JSON', 400); }

  const batch = Array.isArray(body);
  const messages = batch ? body : [body];
  if (!messages.length) return fail('Empty request', 400);

  const responses = [];
  for (const msg of messages) {
    const r = await handle(ctx, msg);
    if (r) responses.push(r);
  }
  if (!responses.length) return new Response(null, { status: 202, headers: corsHeaders });
  return json(batch ? responses : responses[0]);
});
