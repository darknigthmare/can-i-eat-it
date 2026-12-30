import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PROFILE } from '../data/rules';
import { examples } from '../data/examples';
import { parseMenuText } from './menuParser';
import { analyzeMenuForGroup, analyzeMenuItems } from './compatibility';
import { clearAllLocalData } from './storage';
import { clearGoal, estimate, exportGoals, importGoals, manualServing, nutritionAlerts, resizeServing, totals } from './nutrition';
import { renderNutrition, renderNutritionBadge, renderNutritionSummary, renderProfileGoals } from '../nutrition';

vi.mock('../ui', async importOriginal => ({
  ...await importOriginal<typeof import('../ui')>(),
  icon: () => '',
}));

const item = (name: string) => parseMenuText(name)[0];

describe('nutrition du menu', () => {
  it('compare seulement le sel, les sucres et les lipides aux repères strictement dépassés', () => {
    const targets = { salt: 0.3, sugars: 8, fat: 12, kcal: 400, protein: 10, carbs: 20 };
    expect(nutritionAlerts({ salt: 0.1 + 0.2, sugars: 8, fat: 11, kcal: 600, protein: 20, carbs: 30 }, targets)).toEqual([]);
    expect(nutritionAlerts({}, targets)).toEqual([]);
    expect(nutritionAlerts({ salt: 3, sugars: 18 }, {})).toEqual([]);
    expect(nutritionAlerts({ salt: 0.31, sugars: 9, fat: 13 }, targets).map(alert => alert.key)).toEqual(['salt', 'sugars', 'fat']);
  });

  it('ne calcule rien à partir d’un mot isolé dans une recette inconnue', () => {
    for (const name of ['Mystère du chef', 'Frites sauce surprise', 'Frites – sauce cheddar', 'Burger boeuf et frites']) {
      expect(estimate(item(name))).toBeUndefined();
      expect(renderNutritionBadge(item(name))).toBe('');
    }
  });

  it('suit les quantités en grammes et convertit le sodium en sel sans arrondis intermédiaires', () => {
    const fries = estimate(item('Frites 150 g - 4,90 €'))!;
    expect(fries.source).toContain('21138');
    expect(fries.quantity).toBe(150);
    expect(fries.values.kcal).toBe(468);
    expect(fries.values.salt).toBeCloseTo(210 * 1.5 * 0.0025);
    expect(fries.values.carbs).toBeCloseTo((41.44 - 3.8) * 1.5);
    const half = resizeServing(fries, 75);
    expect(half.values.kcal).toBe(234);
    expect(half.values.protein).toBeCloseTo(3.43 * .75);
    expect(fries.values.kcal).toBe(468);
  });

  it('signale chaque valeur absente au lieu de la compter comme zéro', () => {
    const missing = estimate(item('Falafels'))!;
    expect(missing.values.sugars).toBeUndefined();
    expect(missing.values.carbs).toBeUndefined();
    const chicken = estimate(item('Poulet grillé'))!;
    expect(chicken.values.sugars).toBe(0);
    const sum = totals([missing, chicken, undefined]);
    expect(sum.counts).toMatchObject({ kcal: 2, sugars: 1 });
    expect(sum.values.sugars).toBe(0);
    expect(sum.size).toBe(3);
    expect(totals([undefined]).values).toEqual({});
    expect(renderNutritionSummary([item('Falafels'), item('Plat mystère')])).toContain('partiel (1/2)');
    expect(renderNutritionSummary([item('Plat mystère')])).not.toContain('0 kcal');
  });

  it('remplace une estimation par une étiquette sans mélanger les deux sources', () => {
    const fries = estimate(item('Frites 150 g'))!;
    const label = manualServing({ kcal: 200, fat: 10 }, 'g', 'Étiquette', fries);
    expect(label.quantity).toBe(150);
    expect(label.values).toEqual({ kcal: 300, fat: 15 });
    expect(label.manual?.values).toEqual({ kcal: 200, fat: 10 });
    const restaurant = manualServing({ carbs: 42, sugars: 3 }, 'portion', 'Restaurant', label);
    expect(restaurant.quantity).toBe(1);
    expect(resizeServing(restaurant, 0.5).values).toEqual({ carbs: 21, sugars: 1.5 });
    expect(() => resizeServing(restaurant, 0)).toThrow(RangeError);
  });

  it('utilise des recettes explicites pour les exemples, sans inventer de recette de dessert', () => {
    const dishes = parseMenuText(examples[0].text);
    expect(estimate(dishes[0])?.source).toContain('Pizza au fromage');
    expect(estimate(dishes[4])?.source).toContain('Parmesan');
    expect(estimate(dishes[5])).toBeUndefined();
    expect(renderNutritionBadge(dishes[0])).not.toMatch(/<button|<a /);
  });
});

describe('objectifs par profil', () => {
  const storage = {
    getItem(key: string) { return Reflect.get(this, key) ?? null; },
    setItem(key: string, value: string) { Reflect.set(this, key, value); },
    removeItem(key: string) { Reflect.deleteProperty(this, key); },
  };
  const strength = { profileId: 'user', focus: 'strength', targets: { protein: 32, kcal: 580 } };
  const weight = { profileId: 'other', focus: 'weight', targets: { kcal: 650 } };
  beforeEach(() => {
    vi.stubGlobal('localStorage', storage);
    clearAllLocalData();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('valide les profils autorisés et conserve les autres repères', () => {
    importGoals([strength, weight], ['user']);
    expect(exportGoals()).toEqual([strength]);
    importGoals([weight, { ...strength, focus: 'constructor' }, { ...strength, targets: { carbs: Infinity } },
      null, { ...strength, targets: { carbs: -1 } }, { ...strength, targets: { carbs: 'test' } }], ['user', 'other']);
    expect(exportGoals()).toEqual([strength, weight]);
    clearGoal('user');
    expect(exportGoals()).toEqual([weight]);
    clearAllLocalData();
    expect(exportGoals()).toEqual([]);
  });

  it('ne propose pas à la sélection un plat bloqué pour un membre du groupe et ne sauvegarde rien à la consultation', () => {
    const profile = { ...DEFAULT_PROFILE, id: 'user', name: '<Max>' };
    const dishes = [item('Pizza Margherita')];
    const results = analyzeMenuItems(dishes, profile);
    const groupRows = analyzeMenuForGroup(dishes, [profile, { ...profile, id: 'second', allergens: ['milk'] }]);
    const write = vi.spyOn(storage, 'setItem');
    const html = renderNutrition({ profile, results, groupRows, selectedIds: new Set([dishes[0].id]) });
    expect(html).toContain('À éviter');
    expect(html).toContain('&lt;Max&gt;');
    expect(html).not.toContain('data-action="toggle-dish"');
    expect(html).not.toContain('Ma sélection');
    expect(write).not.toHaveBeenCalled();
  });

  it('ne compare pas un total partiel aux objectifs sportifs', () => {
    importGoals([strength], ['user']);
    const profile = { ...DEFAULT_PROFILE, id: 'user' };
    const dishes = [item('Frites'), item('Surprise du chef')];
    const results = analyzeMenuItems(dishes, profile);
    const partial = renderNutrition({ profile, results, selectedIds: new Set(dishes.map(dish => dish.id)) });
    expect(partial).toContain('Partiel · 1/2');
    expect(partial).not.toContain('<progress');
    const full = renderNutrition({ profile, results, selectedIds: new Set([dishes[0].id]) });
    expect(full).toContain('<progress max="32"');
  });

  it.each([
    ['weightLoss', 'Perte de poids', 'Énergie'],
    ['massGain', 'Prise de masse', 'Protéines'],
    ['diabetes', 'Suivi du diabète · mode prudent', 'Glucides'],
  ])('rend accessible le mode %s sans seuil prédéfini', (focus, label, first) => {
    const profile = { ...DEFAULT_PROFILE, id: 'user' };
    importGoals([{ profileId: profile.id, focus, targets: {} }], ['user']);
    const goals = renderProfileGoals(profile, true);
    expect(goals).toContain(`value="${focus}" selected>${label}`);
    if (focus === 'diabetes') expect(goals).toContain('ne permettent pas de prévoir ta glycémie ni d’adapter un traitement');
    const dish = item('Frites');
    const html = renderNutrition({ profile, results: analyzeMenuItems([dish], profile), selectedIds: new Set([dish.id]) });
    expect(html.match(/class="nut-metric">\s*<span>([^<]+)/)?.[1]).toBe(first);
    expect(html).not.toContain('class="nut-alerts"');
    expect(html).not.toContain('<progress');
  });

  it('signale un dépassement dès le sous-total connu sans le confondre avec une portion individuelle', () => {
    const profile = { ...DEFAULT_PROFILE, id: 'user' };
    importGoals([{ profileId: profile.id, focus: 'salt', targets: { salt: 1 } }], ['user']);
    const dishes = [item('Frites 100 g'), item('Frites 120 g'), item('Surprise du chef')];
    const results = analyzeMenuItems(dishes, profile);
    const html = renderNutrition({ profile, results, selectedIds: new Set(dishes.map(dish => dish.id)) });
    expect(html).toContain('Repère personnel dépassé · sélection');
    expect(html).toContain('<b>Sel</b> · 1,155 g pour un repère de 1 g · total partiel');
    expect(html).not.toContain('dépassé · cette portion');
    expect(html).not.toContain('<progress');
  });

  it('distingue les trois alertes d’une portion des décisions de compatibilité', () => {
    const profile = { ...DEFAULT_PROFILE, id: 'user', allergens: ['milk' as const] };
    const dishes = [item('Pizza Margherita')];
    const results = analyzeMenuItems(dishes, profile);
    importGoals([{ profileId: profile.id, focus: 'diabetes', targets: { salt: 1, sugars: 3, fat: 10 } }], ['user']);
    const html = renderNutrition({ profile, results, selectedIds: new Set([dishes[0].id]) });
    expect(html).toContain('Repères personnels dépassés · cette portion');
    for (const label of ['Sel', 'Sucres', 'Lipides']) expect(html).toContain(`<b>${label}</b> ·`);
    expect(html).not.toContain('dépassés · sélection');
    expect(html).toContain('À éviter');
    expect(results[0].status).toBe('blocked');
  });
});
