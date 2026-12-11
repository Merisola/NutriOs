export const titles = {
  overview: 'Your day, in perspective.',
  diary: 'Every meal tells a story.',
  insights: 'Patterns worth paying attention to.',
  planner: 'Make the next meal easier.',
  settings: 'Your rules, your rhythm.',
  kitchen: 'What can I cook today?',
  progress: 'You, compared to before.',
  vitamins: 'Vitamins and minerals.'
};

/* rough typical-serving estimates: [regex, name, icon, protein, carbs, fat, default qty] */
export const DB = [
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
export const BASE = DB.slice();

export const OPT = {
  Breakfast: ['Eggs, kita & fruit', 'Greek yoghurt, oats & banana', 'Ful & bread', 'Chechebsa & coffee'],
  Lunch: ['Misir, gomen & injera', 'Shiro & injera', 'Chicken, rice & salad', 'Beans, avocado & bread'],
  Snack: ['Yoghurt & banana', 'Handful of nuts & fruit', 'Two boiled eggs & fruit', 'Hummus & vegetables'],
  Dinner: ['Shiro & vegetables', 'Tibs, injera & salad', 'Lentil soup & bread', 'Fish, potato & greens']
};
export const TIMES = { Breakfast: '9:00', Lunch: '1:00', Snack: '4:00', Dinner: '7:30' };
export const DEFMIN = { Breakfast: 480, Lunch: 780, Snack: 960, Dinner: 1170 };
export const PLANT = ['veg', 'gomen', 'fruit', 'banana', 'beans', 'misir', 'oats', 'avocado', 'potato', 'shiro'];
export const LOWV = ['fries', 'pizza', 'burger', 'sambusa', 'sugary drink', 'sweets'];

export const SLOTS = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];
export const FONTS = {
  sans: 'Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif',
  serif: 'Georgia,"Iowan Old Style",Cambria,serif',
  mono: 'ui-monospace,"SF Mono",Menlo,Consolas,monospace',
  rounded: 'ui-rounded,"SF Pro Rounded",Nunito,"Trebuchet MS",system-ui,sans-serif'
};
export const ACC = [['Forest', '#315c43'], ['Ocean', '#2f5d8a'], ['Plum', '#6b4c8a'], ['Terracotta', '#b5563a'], ['Rose', '#b04a6a'], ['Ink', '#33403f']];
export const PAPERS = [['Soft', '#f6f7f2'], ['Cream', '#f6f0e4'], ['Cloud', '#f2f5f8'], ['White', '#ffffff']];
export const TWEAKS = [
  ['＋ Egg', 6, .6, 5, '1 egg'],
  ['＋ Yoghurt', 12, 7, 4, 'yoghurt'],
  ['＋ Beans', 9, 22, 5, 'beans'],
  ['＋ Lentils', 9, 20, 6, 'lentils'],
  ['＋ Chicken', 30, 0, 7, 'chicken'],
  ['− Less oil', 0, 0, -5, ''],
  ['− Smaller portion', 'x', .75],
  ['＋ Bigger portion', 'x', 1.25]
];
export const REC = [
  ['Tomato-onion pasta with egg', '🍝', ['pasta', 'tomato', 'onion', 'egg'], 24, 62, 14, 20, 'Boil pasta. Soften onion, add tomato, simmer 8 min. Stir in a soft-scrambled egg off the heat.', 'Add a second egg or a spoon of yoghurt for more protein.'],
  ['Shakshuka-style eggs', '🍳', ['egg', 'tomato', 'onion'], 16, 10, 14, 15, 'Cook onion and tomato into a sauce, crack in eggs, cover until set. Eat with bread or injera.', 'Use 3 eggs and go lighter on oil.'],
  ['Misir wot', '🥘', ['lentil|misir', 'onion', 'tomato'], 18, 38, 8, 35, 'Sauté onion dry, add tomato and spices, simmer red lentils until soft.', 'Lentils carry the protein; use less oil and add gomen.'],
  ['Shiro wot', '🍲', ['shiro', 'onion', 'tomato'], 17, 30, 10, 25, 'Sauté onion, whisk shiro into water, simmer until thick.', 'Add a boiled egg or yoghurt on the side.'],
  ['Gomen with injera', '🥬', ['gomen', 'onion', 'injera'], 8, 40, 5, 25, 'Steam collards with onion and a little oil. Serve on injera.', 'Add lentils or an egg to make it a full meal.'],
  ['Beef tibs', '🥩', ['beef|meat|tibs', 'onion', 'tomato'], 30, 8, 16, 20, 'Sear beef cubes hot, add onion and tomato for the last few minutes.', 'Trim visible fat and use a little less oil.'],
  ['Lentil pasta soup', '🍜', ['lentil|misir', 'pasta', 'onion', 'tomato'], 20, 55, 6, 30, 'Simmer lentils with onion and tomato, add small pasta for the last 10 minutes.', 'Great protein for the cost; add yoghurt on the side.'],
  ['Yoghurt oats with banana', '🥣', ['yoghurt|yogurt', 'oats|oatmeal', 'banana'], 20, 55, 8, 5, 'Stir oats into yoghurt, top with banana, rest 10 minutes.', 'Add nuts or a boiled egg for staying power.'],
  ['Chicken rice bowl', '🍗', ['chicken', 'rice', 'onion', 'tomato'], 38, 50, 9, 30, 'Cook chicken with onion and tomato, serve over rice.', 'Double the chicken, halve the rice for more protein.'],
  ['Ful on bread', '🫘', ['bean|ful|chickpea', 'bread', 'onion', 'tomato'], 18, 48, 10, 15, 'Warm beans with onion and tomato, mash lightly, serve on bread.', 'Top with an egg.'],
  ['Tuna tomato pasta', '🐟', ['fish|tuna', 'pasta', 'tomato', 'onion'], 32, 60, 8, 15, 'Cook pasta, fold in tuna with sautéed onion and tomato.', 'Use half the pasta and add a side salad.']
];

export const NK = ['Iron', 'Vitamin A', 'Vitamin C', 'B12', 'Calcium', 'Fibre'];
export const NV = {
  injera: [25, 0, 0, 0, 10, 15],
  'injera firfir': [30, 10, 8, 0, 12, 18],
  'dabo firfir': [15, 8, 6, 0, 6, 8],
  sils: [6, 15, 20, 0, 3, 8],
  'testi soya': [30, 0, 0, 0, 15, 15],
  kinche: [10, 0, 0, 0, 3, 25],
  'kik wot': [20, 3, 5, 0, 4, 35],
  atkilt: [6, 60, 50, 0, 6, 18],
  ayib: [1, 5, 0, 20, 12, 0],
  kolo: [12, 0, 0, 0, 4, 25],
  shiro: [20, 5, 5, 0, 8, 25],
  misir: [30, 3, 8, 0, 4, 40],
  gomen: [10, 70, 60, 0, 20, 18],
  egg: [6, 10, 0, 40, 4, 0],
  milk: [0, 10, 0, 45, 25, 0],
  yoghurt: [0, 4, 0, 35, 25, 0],
  cheese: [1, 8, 0, 15, 20, 0],
  beef: [18, 0, 0, 90, 2, 0],
  tibs: [18, 5, 10, 90, 2, 3],
  'doro wot': [12, 15, 8, 20, 4, 8],
  fish: [8, 3, 0, 90, 3, 0],
  chicken: [6, 2, 0, 15, 2, 0],
  beans: [20, 0, 3, 0, 8, 35],
  fruit: [3, 10, 60, 0, 3, 10],
  banana: [2, 1, 12, 0, 1, 11],
  veg: [6, 50, 40, 0, 5, 15],
  avocado: [3, 3, 15, 0, 2, 35],
  potato: [6, 0, 25, 0, 2, 12],
  bread: [8, 0, 0, 0, 5, 8],
  oats: [10, 0, 0, 0, 3, 15],
  genfo: [10, 5, 0, 0, 4, 15]
};
export const SRC = ['lentils, teff injera, soya', 'carrot, gomen, sweet potato', 'orange, tomato, guava, green pepper', 'egg, milk, meat, fish', 'milk, yoghurt, ayib, gomen', 'beans, kolo, vegetables'];
export const VEG = ['lentils, teff injera, testi soya', 'carrot, gomen, sweet potato', 'orange, tomato, green pepper', 'fortified foods; on long fasts ask a pharmacist about B12', 'gomen, chickpeas, sesame', 'beans, kolo, vegetables'];
export const COMMON = ['Injera', 'Shiro', 'Sils', 'Injera firfir', 'Dabo firfir', 'Testi soya', 'Misir', 'Kik wot', 'Gomen', 'Atkilt', 'Doro wot', 'Tibs', 'Kinche', 'Genfo', 'Ayib', 'Kolo', 'Egg', 'Dabo', 'Coffee'];
export const TRY = [['Carrots', 1], ['Oranges', 2], ['Eggs', 3], ['Yoghurt', 4], ['Lentils', 0], ['Gomen', 1], ['Kolo', 5], ['Tomatoes', 2]];
export const QUICK = ['tomato', 'onion', 'injera', 'dabo', 'egg', 'lentil', 'shiro', 'pasta', 'rice', 'potato', 'cabbage', 'chicken', 'tuna', 'carrot', 'chickpea'];
export const SPICE = [
  ['Spice up shiro', 'Finish with a little niter kibbeh, garlic and sliced green chilli.'],
  ['Try: tomato egg sils', 'Cook onion, tomato and berbere, then crack in eggs. You would need: egg, tomato, onion.'],
  ['Brighten misir wot', 'A squeeze of lemon and fresh ginger right at the end.'],
  ['Upgrade pasta', 'Fry berbere and garlic in the oil before adding tomato.'],
  ['Better firfir', 'Add testi soya or a boiled egg for more protein.'],
  ['Fresher gomen', 'Add garlic, ginger and green pepper in the last 3 minutes.']
];
export const GROUPS = [
  [['kitchen', 'Kitchen'], ['diary', 'Food diary']],
  [['insights', 'Insights'], ['vitamins', 'Vitamins']]
];
export const PERM = { meals: 'Meals', weight: 'Weight', kitchen: 'Kitchen and shopping', plan: 'Meal planner', vitamins: 'Vitamins', motto: 'Motto', settings: 'Settings' };
export const ANIMAL = /\b(egg(?!plant)|yoghurt|yogurt|(?<!(soy|oat|coconut) )milk|cheese|ayib|beef|meat|lamb|chicken|doro|tibs|kitfo|fish|tuna|(?<!peanut )butter|kibbeh)/i;
export const D = {
  motto: 'Dir biyabir anbessa yasir.',
  name: '',
  log: [],
  foods: [],
  hide: [],
  dark: false,
  compact: false,
  scale: 100,
  radius: 19,
  start: 'overview',
  waterGoal: 2,
  timezone: '',
  mine: [],
  skip: [],
  pick: null,
  spice: 0
};
