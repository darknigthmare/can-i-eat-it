import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE } from '../data/rules';
import type { LearnedDish, RestaurantMemory, UserProfile, ScanRecord } from '../types';
import { makeContributionFromLearnedDish } from './community';
import { analyzeMenuItem } from './compatibility';
import { INGREDIENTS } from '../data/ingredients';
import { buildNearbyKnownSummary, matchesNearbyRestaurant } from './nearbyKnown';
import { parseOverpassRestaurants } from './nearby';

const origin = { lat: 48.8566, lon: 2.3522 };
const [nearby] = parseOverpassRestaurants({ elements: [{ type: 'node', id: 12, lat: 48.857, lon: 2.353, tags: {
  name: 'Le jardin', amenity: 'restaurant', 'addr:housenumber': '12', 'addr:street': 'rue du Test', 'addr:city': 'Paris', 'diet:vegan': 'yes', 'diet:lactose_free': 'no',
} }] }, origin);
const restaurant: RestaurantMemory = { id: 'local-12', name: 'Le jardin', normalizedName: 'le jardin', address: '12 rue du Test', city: 'Paris', updatedAt: '2026-01-01T00:00:00Z' };
const learned: LearnedDish = { id: 'dish-1', name: 'Bowl du jardin', normalizedName: 'bowl du jardin', aliases: [], restaurantId: restaurant.id,
  ingredientIds: ['legumes', 'riz'], confidence: 'confirmed', source: 'manual-correction', updatedAt: '2026-01-01T00:00:00Z', useCount: 0 };

describe('nearby local profile analysis', () => {
  it('requires an OSM identity or an exact name and complete address, never just a name', () => {
    expect(matchesNearbyRestaurant(nearby, restaurant)).toBe(true);
    expect(matchesNearbyRestaurant(nearby, { ...restaurant, address: undefined })).toBe(false);
    expect(matchesNearbyRestaurant(nearby, { ...restaurant, address: '13 rue du Test' })).toBe(false);
    expect(matchesNearbyRestaurant(nearby, { ...restaurant, name: 'Le jardinet' })).toBe(false);
    expect(matchesNearbyRestaurant({ ...nearby, completeAddress: false }, restaurant)).toBe(false);
    expect(matchesNearbyRestaurant(nearby, { ...restaurant, id: 'osm-node-12', address: undefined })).toBe(true);
  });
  it('keeps lactose-specific claims explicit without inferring them from vegan labels', () => {
    expect(nearby.diets.lactose_free).toBe('unsupported');
    const [unknown] = parseOverpassRestaurants({ elements: [{ type: 'node', id: 2, lat: 48.856, lon: 2.35, tags: { amenity: 'restaurant', 'diet:vegan': 'yes' } }] }, origin);
    expect(unknown.diets.lactose_free).toBe('unknown');
  });
  it('reanalyzes known compositions against every enabled profile and excludes an allergen conflict', () => {
    const allergy: UserProfile = { ...DEFAULT_PROFILE, id: 'milk', allergens: ['milk'] };
    const cheese = { ...learned, id: 'dish-2', name: 'Salade fromage', normalizedName: 'salade fromage', ingredientIds: ['fromage', 'legumes'] };
    const summary = buildNearbyKnownSummary(nearby, { restaurants: [restaurant], profiles: [DEFAULT_PROFILE, allergy], learnedDishes: [learned, cheese] });
    expect(summary.total).toBe(2);
    expect(summary.blockedCount).toBe(1);
    expect(summary.bestChoices.map(choice => choice.menuItem.rawName)).not.toContain('Salade fromage');
    expect(summary.menuText).toContain('Bowl du jardin');
    expect(summary.profileCount).toBe(2);
    expect(summary.compatibleCount).toBeLessThan(summary.total);
    expect(summary.score).not.toBeNull();
  });
  it('does not attach unscoped legacy dishes or assign a score to unknown restaurants and missing profiles', () => {
    expect(buildNearbyKnownSummary(nearby, { restaurants: [restaurant], profiles: [DEFAULT_PROFILE], learnedDishes: [{ ...learned, restaurantId: undefined, restaurantName: restaurant.name }] }).total).toBe(0);
    expect(buildNearbyKnownSummary(nearby, { restaurants: [], profiles: [DEFAULT_PROFILE] }).score).toBeNull();
    const noProfile = buildNearbyKnownSummary(nearby, { restaurants: [restaurant], profiles: [], learnedDishes: [learned] });
    expect(noProfile.total).toBe(1);
    expect(noProfile.compatibleCount).toBe(0);
    expect(noProfile.score).toBeNull();
  });
  it('only uses approved public compositions with a complete matching address', () => {
    const contribution = { ...makeContributionFromLearnedDish(learned), status: 'community_verified' as const, restaurantName: restaurant.name, restaurantAddress: restaurant.address, restaurantCity: restaurant.city };
    expect(buildNearbyKnownSummary(nearby, { restaurants: [], profiles: [DEFAULT_PROFILE], publicDishes: [contribution] }).total).toBe(1);
    expect(buildNearbyKnownSummary(nearby, { restaurants: [], profiles: [DEFAULT_PROFILE], publicDishes: [{ ...contribution, restaurantAddress: undefined }] }).total).toBe(0);
    expect(buildNearbyKnownSummary(nearby, { restaurants: [], profiles: [DEFAULT_PROFILE], publicDishes: [{ ...contribution, status: 'pending_review' }] }).total).toBe(0);
  });
  it('reanalyzes historical ingredients with current allergies and excludes other branches', () => {
    const result = analyzeMenuItem({ id: 'm1', rawName: 'Salade du jour', normalizedName: 'salade du jour' }, DEFAULT_PROFILE,
      { matchedBy: 'manual', confidence: 'confirmed', ingredients: INGREDIENTS.filter(ingredient => ['fromage', 'legumes'].includes(ingredient.id)), missingTerms: [] });
    const scan: ScanRecord = { id: 'scan1', createdAt: '2026-01-01T00:00:00Z', source: 'manual', rawText: 'Salade du jour', profile: DEFAULT_PROFILE, results: [result], restaurant };
    const options = { restaurants: [restaurant], profiles: [{ ...DEFAULT_PROFILE, allergens: ['milk'] } as UserProfile], history: [scan] };
    expect(buildNearbyKnownSummary(nearby, options).blockedCount).toBe(1);
    result.menuItem.description = 'Sauce au piment rouge';
    const custom = buildNearbyKnownSummary(nearby, { ...options, profiles: [{ ...DEFAULT_PROFILE, customForbiddenTerms: ['piment rouge'] }] });
    expect(custom.blockedCount).toBe(1);
    expect(custom.menuText).toContain('Sauce au piment rouge');
    expect(buildNearbyKnownSummary(nearby, { ...options, history: [{ ...scan, results: [{ ...result, matchedDish: undefined as never }] }] }).total).toBe(0);
    expect(buildNearbyKnownSummary(nearby, { ...options, history: [{ ...scan, restaurant: { ...restaurant, id: 'another', address: '13 rue du Test' } }] }).total).toBe(0);
  });
});
