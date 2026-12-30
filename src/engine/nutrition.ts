import type { MenuItem } from '../types';
import { USDA_FOODS } from '../data/nutrition';
import { loadLocalList, saveLocalList } from './storage';
import { normalizeText } from './text';

export const nutrients = ['kcal', 'protein', 'carbs', 'fat', 'sugars', 'salt'] as const;
export type Nutrient = typeof nutrients[number];
export type Values = Partial<Record<Nutrient, number>>;
export const focuses = {
  balance: 'Équilibre',
  strength: 'Sport · renforcement',
  endurance: 'Sport · endurance',
  massGain: 'Prise de masse',
  weightLoss: 'Perte de poids',
  weight: 'Suivi du poids',
  carbs: 'Glucides et sucres',
  diabetes: 'Suivi du diabète · mode prudent',
  salt: 'Suivi du sel',
};
export type Goal = { profileId: string; focus: keyof typeof focuses; targets: Values };
export type Serving = {
  values: Values;
  unit: 'g' | 'portion';
  quantity: number;
  source: string;
  manual?: { values: Values; source: string };
};

const goalsKey = 'can-i-eat-it:nutrition-goals:v1';

function validGoal(value: Partial<Goal> | null): Goal | null {
  if (!value || typeof value.profileId !== 'string' || !value.profileId.trim()
    || typeof value.focus !== 'string' || !Object.hasOwn(focuses, value.focus)
    || !value.targets || typeof value.targets !== 'object' || Array.isArray(value.targets)
    || Object.keys(value.targets).some(key => !nutrients.includes(key as Nutrient))) return null;
  const targets: Values = {};
  for (const nutrient of nutrients) {
    const quantity = value.targets[nutrient];
    if (quantity === undefined) continue;
    if (typeof quantity !== 'number' || !Number.isFinite(quantity) || quantity <= 0
      || quantity > 100000 || Number(quantity.toFixed(3)) !== quantity) return null;
    targets[nutrient] = quantity;
  }
  return { profileId: value.profileId, focus: value.focus, targets };
}

export function exportGoals(): Goal[] {
  return loadLocalList<Goal>(goalsKey, validGoal);
}

export function importGoals(data: unknown, ids: string[], replace = false): void {
  if (!Array.isArray(data)) return;
  const allowed = new Set(ids);
  const goals = new Map((replace ? [] : exportGoals()).map(goal => [goal.profileId, goal]));
  let changed = replace;
  for (const entry of data) {
    const goal = validGoal(entry);
    if (!goal || !allowed.has(goal.profileId)) continue;
    goals.set(goal.profileId, goal);
    changed = true;
  }
  if (changed) saveLocalList(goalsKey, [...goals.values()]);
}

export function clearGoal(id: string) {
  saveLocalList(goalsKey, exportGoals().filter(goal => goal.profileId !== id));
}

// A partial sum can already exceed a personal target. Missing amounts never count as zero.
export function nutritionAlerts(values: Values, targets: Values) {
  return (['salt', 'sugars', 'fat'] as const).flatMap(key => {
    const amount = values[key];
    const target = targets[key];
    if (amount === undefined || target === undefined || target <= 0) return [];
    // Ignore floating-point noise from summing portions such as 0.1 g + 0.2 g.
    return Number(amount.toFixed(9)) > target ? [{ key, amount, target }] : [];
  });
}

// Only exact names and explicitly supported descriptions. Gram weights are editable examples.
type Recipe = Partial<Record<keyof typeof USDA_FOODS, number>>;
const recipes = new Map<string, Recipe>();
function add(names: string, recipe: Recipe) {
  for (const name of names.split('|')) recipes.set(normalizeText(name), recipe);
}

add('Pizza Margherita|Margherita|Pizza Margarita|Pizza Margherita tomate, mozzarella, basilic|Pizza au fromage', { '21299': 300 });
add('Pizza Reine|Pizza Reine jambon champignons|Pizza Reine jambon, champignons et fromage', { '21304': 320 });
add('Pizza pepperoni|Pepperoni pizza', { '21302': 300 });
add('Pizza quatre fromages|Pizza 4 fromages|Pizza quatre fromages gorgonzola, chèvre, parmesan, mozzarella', { '21299': 300, '01032': 10, '01026': 30 });
add('Pizza végétarienne|Pizza végétarienne tomates, olives, légumes grillés', { '21299': 260, '11529': 40, '09193': 20, '11260': 30 });
add('Carbonara|Pâtes Carbonara|Spaghetti carbonara|Pâtes Carbonara guanciale, œuf et pecorino|Carbonara guanciale pecorino', { '20121': 220, '10862': 35, '01129': 45, '01032': 20 });
add('Pâtes à la tomate|Spaghetti sauce tomate|Spaghetti marinara', { '20121': 220, '06931': 90 });
add('Cheeseburger|Burger boeuf cheddar|Burger au cheddar', { '21091': 200 });
add('Hamburger|Burger boeuf', { '21109': 180 });
add('Double cheeseburger', { '21093': 240 });
add('Frites|Frites maison|French fries|Portion de frites', { '21138': 120 });
add('Houmous|Houmous maison|Hummus|Houmous pois chiches et tahini de sésame', { '16137': 100 });
add('Houmous maison et pain pita|Houmous et pita', { '16137': 100, '18041': 60 });
add('Falafel|Falafels|Falafels pois chiches, persil et épices', { '16138': 120 });
add('Pita au poulet|Pita au poulet pain de blé et sauce yaourt', { '18041': 65, '05747': 100, '01293': 35 });
add('Wrap falafel sauce blanche|Pita falafel', { '18041': 65, '16138': 100, '01293': 35 });
add('Salade grecque|Greek salad|Salade grecque tomates, feta, concombre et olives', { '11529': 130, '11205': 100, '01019': 60, '09193': 25, '04053': 15 });
add('Salade Caesar poulet|Salade César poulet|Chicken Caesar salad', { '11251': 120, '05747': 100, '01032': 15, '18242': 25, '43015': 30 });
add('Salade César|Salade Caesar|Caesar salad', { '11251': 120, '01032': 15, '18242': 25, '43015': 30 });
add('Tomate mozzarella|Salade caprese', { '11529': 150, '01026': 100, '04053': 10 });
add('Sushi saumon|Sushi saumon saumon cru et riz|Salmon sushi', { '15236': 60, '20045': 120, '19335': 4 });
add('Maki avocat sésame|Maki avocat', { '09037': 35, '20045': 105, '12023': 5, '19335': 3 });
add('California crevette|California crevette crevette, mayonnaise et concombre', { '15151': 40, '20045': 105, '04025': 10, '11205': 15, '19335': 3 });
add('Sashimi saumon|Salmon sashimi', { '15236': 120 });
add('Poke bowl saumon|Poké saumon|Poke bowl saumon soja sésame', { '15236': 100, '20045': 150, '12023': 5, '16123': 10, '09037': 50, '11205': 50 });
add('Edamame|Edamame fèves de soja', { '11212': 100 });
add('Tofu ferme', { '16426': 120 });
add('Riz|Riz blanc|Riz nature|Riz cuit|Riz blanc cuit|White rice', { '20045': 150 });
add('Riz complet|Riz complet cuit|Brown rice', { '20037': 150 });
add('Quinoa|Quinoa cuit', { '20137': 150 });
add('Lentilles|Lentilles cuites', { '16070': 150 });
add('Brocoli vapeur|Brocolis vapeur', { '11091': 150 });
add('Saumon grillé|Pavé de saumon grillé|Grilled salmon', { '15237': 150 });
add('Cabillaud grillé', { '15016': 150 });
add('Thon au naturel', { '15121': 100 });
add('Poisson grillé citron et riz|Cabillaud grillé et riz', { '15016': 150, '20045': 150 });
add('Blanc de poulet rôti', { '05064': 150 });
add('Poulet grillé|Blanc de poulet grillé|Filet de poulet grillé|Grilled chicken', { '05747': 150 });
add('Poulet grillé et riz|Riz poulet|Poulet riz', { '05747': 150, '20045': 150 });
add('Œuf dur|Boiled egg', { '01129': 50 });
add('Œufs brouillés|Scrambled eggs', { '01132': 120 });
add('Omelette|Omelette nature', { '01130': 150 });
add('Omelette au fromage|Omelette fromage', { '01130': 150, '01009': 30 });
add('Omelette fromage champignons', { '01130': 150, '01009': 30, '11260': 50 });
add('Pomme|Apple', { '09003': 150 });
add('Banane|Banana', { '09040': 120 });
add('Croissant|Croissant au beurre', { '18239': 60 });
add('Yaourt grec nature 0 %|Yaourt grec 0%', { '01256': 125 });
add('Yaourt grec nature|Yaourt grec', { '01293': 125 });
add('Glace vanille|Vanilla ice cream', { '19095': 100 });
add('Cheesecake|Cheesecake spéculoos|Cheese cake', { '18147': 120 });

export function scale(values: Values, multiplier: number): Values {
  const result: Values = {};
  for (const key of nutrients) {
    const value = values[key];
    if (value !== undefined) result[key] = value * multiplier;
  }
  return result;
}

export function totals(entries: Array<Serving | undefined>) {
  const values: Values = {};
  const counts: Record<Nutrient, number> = { kcal: 0, protein: 0, fat: 0, carbs: 0, sugars: 0, salt: 0 };
  for (const item of entries) {
    if (!item) continue;
    for (const key of nutrients) {
      const value = item.values[key];
      if (value === undefined) continue;
      values[key] = (values[key] ?? 0) + value;
      counts[key]++;
    }
  }
  return { values, counts, size: entries.length };
}

export function estimate(item: MenuItem): Serving | undefined {
  const name = normalizeText([item.rawName, item.description].filter(Boolean).join(' '));
  const match = name.match(/^(.+?)\s+(\d{1,4})\s*g$/);
  const recipe = recipes.get(match?.[1] ?? name);
  if (!recipe || match && !Number(match[2])) return;
  const ingredients = Object.entries(recipe) as [keyof typeof USDA_FOODS, number][];
  const source: string[] = [];
  let grams = 0;
  const parts: Serving[] = ingredients.map(([id, amount]) => {
    const [foodName, kcal, protein, fat, total, fiber, sugars, sodium] = USDA_FOODS[id];
    grams += amount;
    source.push(`${foodName} ${amount} g (n° ${id})`);
    const values: Values = { kcal, protein, fat, salt: sodium * 0.0025 };
    if (fiber !== null) values.carbs = Math.max(total - fiber, sugars ?? 0);
    if (sugars !== null) values.sugars = sugars;
    return { source: foodName, quantity: amount, unit: 'g', values: scale(values, amount / 100) };
  });
  const { values, counts } = totals(parts);
  for (const key of nutrients) if (counts[key] < parts.length) delete values[key];
  const quantity = match ? Number(match[2]) : grams;
  return { source: `USDA SR28 · Recette type de ${grams} g · ${source.join(' + ')}`,
    values: scale(values, quantity / grams), quantity, unit: 'g' };
}

export function resizeServing(entry: Serving, quantity: number): Serving {
  if (!Number.isFinite(quantity) || quantity <= 0) throw new RangeError('Indique une quantité positive.');
  return { ...entry, quantity, values: scale(entry.values, quantity / entry.quantity) };
}

export function manualServing(values: Values, unit: Serving['unit'], source: string, previous?: Serving): Serving {
  const base = unit === 'g' ? 100 : 1;
  const quantity = previous?.unit === unit ? previous.quantity : base;
  return { manual: { source, values }, source, quantity, unit, values: scale(values, quantity / base) };
}
