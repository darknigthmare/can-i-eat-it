import { describe, expect, it } from 'vitest';
import { parseMenuText } from './menuParser';
import { analyzeMenuForGroup, analyzeMenuItem, analyzeMenuItems, matchDish } from './compatibility';
import type { AllergenId, LearnedDish, UserProfile } from '../types';
import { DEFAULT_PROFILE } from '../data/rules';
import { buildSafeOrderPlan } from './safeOrder';

const halalVegetarian: UserProfile = {
  id: 'test-halal-veg',
  name: 'Test halal veg',
  rules: ['vegetarian', 'halal', 'no_alcohol', 'low_lactose'],
  allergens: [],
  intolerances: ['milk'],
  strictness: 'normal',
  customForbiddenTerms: [],
  customCautionTerms: [],
};

const peanutAllergy: UserProfile = {
  id: 'test-peanut',
  name: 'Test peanut',
  rules: [],
  allergens: ['peanuts'],
  intolerances: [],
  strictness: 'strict',
  customForbiddenTerms: [],
  customCautionTerms: [],
};

describe('menu compatibility engine', () => {
  const allergenCases: Record<AllergenId, string> = {
    gluten: 'Soupe, orge et légumes',
    crustaceans: 'Ravioli di gamberi',
    eggs: 'Crème (œufs, sucre)',
    fish: 'Salade de sardines, tomate',
    peanuts: 'Bowl aux cacahuètes, riz',
    soy: '豆腐サラダ',
    milk: 'Sauce au lait sans lactose',
    nuts: 'Brioche amandes / noisettes',
    celery: 'Gaspacho con apio',
    mustard: 'Kartoffelsalat mit Senf',
    sesame: 'سلطة مع سمسم',
    sulphites: 'Sauce (sulfites)',
    lupin: 'Petit pain à la farine de lupin',
    molluscs: 'Spaghetti alle vongole',
  };
  for (const [allergen, name] of Object.entries(allergenCases)) {
    it(`blocks a declared ${allergen} allergy in « ${name} »`, () => {
      const [result] = analyzeMenuItems(parseMenuText(name), { ...DEFAULT_PROFILE, allergens: [allergen as AllergenId] });
      expect(result.status).toBe('blocked');
      expect(result.reasons[0]).toMatchObject({ rule: allergen, severity: 'danger' });
    });
  }

  it('distinguishes exclusions and dairy alternatives from independent warnings', () => {
    const [without, traces, dairy] = analyzeMenuItems(parseMenuText([
      'Riz au lait de coco sans arachides 8€',
      'Riz sans arachides 9€\nPeut contenir des traces de cacahuètes.',
      'Dessert au lait, amandes, fraises 4€',
    ].join('\n')), { ...DEFAULT_PROFILE, allergens: ['peanuts', 'milk'] });
    expect(without.status).toBe('caution');
    expect(without.askServerQuestions.join(' ')).toMatch(/contamination croisée/i);
    expect(traces.status).toBe('blocked');
    expect(traces.reasons[0].rule).toBe('peanuts');
    expect(dairy.reasons[0].rule).toBe('milk');
  });

  it('distinguishes a gluten-free base from a separate warning or wheat ingredient', () => {
    const [claimed, traces, ingredient] = analyzeMenuItems(parseMenuText([
      'Pizza Margherita sans gluten 8€',
      'Gluten-free pizza Margherita 9€\nMay contain traces of gluten',
      'Pizza Margherita sans gluten, farine de blé 10€',
    ].join('\n')), { ...DEFAULT_PROFILE, allergens: ['gluten'] });
    expect(claimed.status).toBe('caution');
    expect(traces.status).toBe('blocked');
    expect(ingredient.status).toBe('blocked');
  });

  it('does not use a certification question or a negated label as a halal certificate', () => {
    const rows = analyzeMenuItems(parseMenuText('Poulet non halal 10€\nPoulet — certification halal à vérifier 9€'),
      { ...DEFAULT_PROFILE, rules: ['halal'], strictness: 'strict' });
    expect(rows.map((row) => row.status)).toEqual(['blocked', 'blocked']);
  });

  it('does not infer a forbidden food from another vegetable or an unrelated word', () => {
    const [carrot, condiment, prohibited] = analyzeMenuItems(parseMenuText('Salade grecque carottes 7€\nRiz vinaigré 5€\nMystère truffes 15€'), {
      ...DEFAULT_PROFILE, customForbiddenTerms: ['tomate', 'vin', 'truffe'],
    });
    expect(carrot.status).toBe('safe');
    expect(condiment.status).not.toBe('blocked');
    expect(prohibited.status).toBe('blocked');
  });

  it('keeps new warnings attached to learned dishes and asks about traces with an unknown recipe', () => {
    const [item, unknown] = parseMenuText('Bol du chef 9€\nMay contain peanuts.\nSurprise 6€');
    const correction: LearnedDish = {
      id: 'memory', name: 'Bol du chef', normalizedName: 'bol du chef', aliases: [],
      ingredientIds: ['riz'], updatedAt: '2026-07-09T08:00:00.000Z', useCount: 1,
      source: 'manual-correction', confidence: 'confirmed',
    };
    const result = analyzeMenuItem(item, peanutAllergy, matchDish(item, [correction]));
    expect(result.matchedDish.matchedBy).toBe('learned-db');
    expect(result.status).toBe('blocked');
    expect(result.confidence).not.toBe('confirmed');
    const unresolved = analyzeMenuItem(unknown, peanutAllergy);
    expect(unresolved.status).toBe('unknown');
    expect(unresolved.askServerQuestions.join(' ')).toMatch(/arachides/);
  });

  it('never promotes a dish unsuitable for one diner to a shared recommendation', () => {
    const profiles: UserProfile[] = [DEFAULT_PROFILE, { ...DEFAULT_PROFILE, name: 'Lina', allergens: ['milk'] }];
    const rows = analyzeMenuForGroup(parseMenuText('Pizza Margherita 11€\nSushi saumon 9€'), profiles);
    expect(rows[0]).toMatchObject({ aggregateStatus: 'blocked', safeCount: 1, blockedCount: 1 });
    expect(rows[1]).toMatchObject({ aggregateStatus: 'caution', safeCount: 1, cautionCount: 1 });
    const plan = buildSafeOrderPlan({ mode: 'group', activeProfile: DEFAULT_PROFILE, enabledProfiles: profiles, groupRows: rows, results: [] });
    expect(plan.bestChoices).toHaveLength(0);
    expect(plan.conditionalChoices.map((dish) => dish.itemName)).toEqual(['Sushi saumon']);
    expect(plan.avoidChoices[0].blockers[0]).toContain('Lina');
    expect(plan.avoidChoices[0].modifications).toEqual([]);
  });

  it('blocks pork for a halal vegetarian profile', () => {
    const items = parseMenuText('Pizza Reine jambon champignons 13€');
    const [result] = analyzeMenuItems(items, halalVegetarian);
    expect(result.status).toBe('blocked');
    expect(result.reasons.some((reason) => reason.message.toLowerCase().includes('porc'))).toBe(true);
  });

  it('flags dairy for lactose intolerance', () => {
    const items = parseMenuText('Tacos poulet sauce fromagère - 10,50€');
    const [result] = analyzeMenuItems(items, halalVegetarian);
    expect(['blocked', 'caution']).toContain(result.status);
    expect(result.reasons.some((reason) => reason.message.toLowerCase().includes('lactose'))).toBe(true);
  });

  it('blocks peanut allergy in pad thai', () => {
    const items = parseMenuText('Pad thaï tofu cacahuètes - 12€');
    const [result] = analyzeMenuItems(items, peanutAllergy);
    expect(result.status).toBe('blocked');
    expect(result.askServerQuestions.join(' ')).toContain('arachides');
  });

  it('always applies custom forbidden terms without a separate rule switch', () => {
    const items = parseMenuText('Pizza spéciale truffe - 12€');
    const [result] = analyzeMenuItems(items, {
      ...peanutAllergy,
      id: 'test-custom',
      allergens: [],
      strictness: 'normal',
      customForbiddenTerms: ['truffe'],
    });
    expect(result.status).toBe('blocked');
    expect(result.reasons.some((reason) => reason.rule === 'custom')).toBe(true);
  });
});
