import { describe, expect, it } from 'vitest';
import { cloneProfile } from '../data/profiles';
import { DEFAULT_PROFILE } from '../data/rules';
import type { LearnedDish, PublicDatabaseExport, RestaurantMemory, UserProfile } from '../types';
import {
  buildKnownMenuText, buildKnownRestaurantDishes, buildRestaurantCandidates,
  buildRestaurantCompatibilitySummary, searchRestaurantInsights,
} from './restaurantIntelligence';

const profile = cloneProfile(DEFAULT_PROFILE);
const restaurant: RestaurantMemory = {
  id: 'r1',
  name: 'Tacos Test',
  normalizedName: 'tacos test',
  city: 'Aubagne',
  updatedAt: '2026-07-09T08:00:00.000Z',
  favorite: true,
  visitCount: 2,
};

const learned: LearnedDish = {
  id: 'l1',
  name: 'Tacos falafel',
  normalizedName: 'tacos falafel',
  aliases: [],
  restaurantName: 'Tacos Test',
  ingredientIds: ['pois_chiche', 'legumes', 'sauce_maison'],
  confidence: 'confirmed',
  notes: 'Correction test',
  source: 'manual-correction',
  updatedAt: '2026-07-09T08:00:00.000Z',
  useCount: 1,
};

const publicDb: PublicDatabaseExport = {
  schemaVersion: 1,
  exportedAt: '2026-07-09T08:00:00.000Z',
  generatedBy: 'test',
  stats: { contributions: 1, restaurants: 1, trusted: 1, verified: 0, pending: 0 },
  restaurants: [{ name: 'Tacos Test', normalizedName: 'tacos test aubagne', city: 'Aubagne', dishCount: 1, updatedAt: '2026-07-09T08:00:00.000Z' }],
  dishes: [{
    id: 'p1',
    kind: 'dish-correction',
    status: 'trusted',
    createdAt: '2026-07-09T08:00:00.000Z',
    updatedAt: '2026-07-09T08:00:00.000Z',
    dishName: 'Bowl poulet',
    normalizedDishName: 'bowl poulet',
    aliases: [],
    restaurantName: 'Tacos Test',
    restaurantCity: 'Aubagne',
    ingredientIds: ['poulet', 'riz', 'legumes', 'certification_halal'],
    allergenTags: [],
    dietaryTags: [],
    sourceType: 'restaurant-confirmation',
    trustScore: 88,
    appVersion: '1.1.0',
  }],
};

describe('restaurantIntelligence', () => {
  it('ne mélange pas les menus de noms proches ou de villes différentes', () => {
    expect(buildKnownRestaurantDishes({ ...restaurant, name: 'Tacos' }, [learned], publicDb)).toEqual([]);
    expect(buildKnownRestaurantDishes({ ...restaurant, city: 'Marseille' }, [], publicDb)).toEqual([]);
  });

  it('retrouve les adresses suggérées et garde la fiche locale en cas de doublon', () => {
    const queued = { ...publicDb.dishes[0], restaurantName: 'Au marché', status: 'queued' as const };
    const candidates = buildRestaurantCandidates([], publicDb, [queued]);
    expect(candidates.map((item) => item.name)).toEqual(['Tacos Test', 'Au marché']);
    expect(buildRestaurantCandidates([restaurant], publicDb, [queued])).toEqual([restaurant, candidates[1]]);
  });

  it.each(['single', 'group'] as const)('classe les plats et exclut tout conflit des suggestions en mode %s', (mode) => {
    const noPork: UserProfile = { ...profile, id: 'without-pork', rules: ['no_pork'] };
    const dishes = buildKnownRestaurantDishes(restaurant, [
      { ...learned, name: 'Pizza Reine', normalizedName: 'pizza reine', ingredientIds: ['porc'] },
      { ...learned, name: 'Bol du marché', normalizedName: 'bol du marche', ingredientIds: ['riz'] },
      { ...learned, name: 'Salade grecque', normalizedName: 'salade grecque', ingredientIds: ['fromage', 'legumes'] },
    ]);
    const summary = buildRestaurantCompatibilitySummary(dishes, mode, noPork, [profile, noPork]);
    expect(summary.total).toBe(3);
    expect(summary.blocked).toBe(1);
    expect(summary.bestDishes.map((dish) => dish.name)).toEqual(['Salade grecque', 'Bol du marché']);
    expect(summary.bestDishes.map((dish) => dish.status)).toEqual(['safe', 'caution']);
    expect(summary.bestDishes.every((dish) => dish.score <= 100)).toBe(true);
  });

  it('regroupe les plats connus locaux et publics pour un restaurant', () => {
    const dishes = buildKnownRestaurantDishes(restaurant, [learned], publicDb, []);
    expect(dishes.map((dish) => dish.name)).toContain('Tacos falafel');
    expect(dishes.map((dish) => dish.name)).toContain('Bowl poulet');
    expect(buildKnownMenuText(dishes)).toContain('Tacos falafel');
  });

  it('score et filtre les restaurants selon recherche, favoris et compatibilité', () => {
    const insights = searchRestaurantInsights({
      query: 'tacos',
      city: 'aubagne',
      onlyFavorites: true,
      sortBy: 'smart',
      mode: 'single',
      activeProfile: profile,
      enabledProfiles: [profile],
      localRestaurants: [restaurant],
      learnedDishes: [learned],
      publicDb,
    });
    expect(insights).toHaveLength(1);
    expect(insights[0].restaurant.name).toBe('Tacos Test');
    expect(insights[0].knownDishes.length).toBeGreaterThanOrEqual(2);
    expect(insights[0].score).toBeGreaterThan(40);
  });
});
