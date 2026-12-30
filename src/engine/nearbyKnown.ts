import type { AnalysisResult, LearnedDish, MatchedDish, PublicDishContribution, RestaurantMemory, ScanRecord, UserProfile } from '../types';
import type { NearbyRestaurant } from './nearby';
import { INGREDIENTS } from '../data/ingredients';
import { publicContribution, buildPublicDatabaseExport } from './community';
import { analyzeMenuItem } from './compatibility';
import { rankSingleResults } from './recommendations';
import { buildKnownRestaurantDishes } from './restaurantIntelligence';
import { normalizeText } from './text';

export interface NearbyKnownOptions {
  restaurants: RestaurantMemory[];
  profiles: UserProfile[];
  history?: ScanRecord[];
  learnedDishes?: LearnedDish[];
  publicDishes?: PublicDishContribution[];
}
export interface NearbyKnownSummary {
  restaurant: RestaurantMemory;
  total: number;
  compatibleCount: number;
  blockedCount: number;
  score: number | null;
  profileCount: number;
  bestChoices: AnalysisResult[];
  menuText: string;
}
const addressText = (value: string) => normalizeText(value).replace(/[.,:;-]/g, ' ').replace(/\s+/g, ' ').trim();
function addressKey(address = '', city = ''): string {
  const street = addressText(address), town = addressText(city);
  return town && street !== town && !street.endsWith(` ${town}`) ? `${street} ${town}`.trim() : street;
}

export function matchesNearbyRestaurant(item: NearbyRestaurant, restaurant: RestaurantMemory): boolean {
  if ([item.id, `osm-${item.id.replace('/', '-')}`].includes(restaurant.id)) return true;
  return Boolean(item.completeAddress && restaurant.address && normalizeText(restaurant.name) === normalizeText(item.name)
    && addressKey(restaurant.address, restaurant.city) === addressKey(item.address, item.city));
}

export function buildNearbyKnownSummary(item: NearbyRestaurant, options: NearbyKnownOptions): NearbyKnownSummary {
  const restaurant = options.restaurants.find(local => matchesNearbyRestaurant(item, local))
    || { id: `osm-${item.id.replace('/', '-')}`, name: item.name, normalizedName: normalizeText(item.name), address: item.address, city: item.city, updatedAt: new Date().toISOString() };
  const profiles = options.profiles.filter(profile => profile.enabled !== false);
  const boundIds = new Set([restaurant.id, item.id, `osm-${item.id.replace('/', '-')}`]);
  // Legacy corrections attached only by name cannot identify a restaurant branch.
  const learned = (options.learnedDishes || []).filter(dish => dish.restaurantId && boundIds.has(dish.restaurantId))
    .map(dish => ({ ...dish, restaurantId: restaurant.id }));
  const uncertain = new Set<string>();
  const descriptions = new Map<string, Set<string>>();
  const historical: LearnedDish[] = (options.history || []).filter(scan => scan.restaurant
    && (boundIds.has(scan.restaurant.id) || matchesNearbyRestaurant(item, scan.restaurant))).flatMap(scan => {
      const results = scan.results.length ? scan.results : (scan.groupRows || []).flatMap(row => row.results.slice(0, 1));
      return results.filter(result => typeof result?.menuItem?.rawName === 'string'
        && Array.isArray(result.matchedDish?.ingredients) && result.matchedDish.ingredients.every(ingredient => typeof ingredient?.id === 'string'))
        .map(result => {
        const name = normalizeText(result.menuItem.rawName);
        if (!Array.isArray(result.matchedDish.missingTerms) || result.matchedDish.missingTerms.length
          || result.matchedDish.confidence === 'unknown') uncertain.add(name);
        if (typeof result.menuItem.description === 'string') {
          const values = descriptions.get(name) || new Set<string>();
          values.add(result.menuItem.description);
          descriptions.set(name, values);
        }
        return { id: `nearby-${scan.id}-${result.menuItem.id}`, name: result.menuItem.rawName, normalizedName: normalizeText(result.menuItem.rawName), aliases: [], restaurantId: restaurant.id,
          ingredientIds: result.matchedDish.ingredients.map(ingredient => ingredient.id), confidence: result.matchedDish.confidence,
          source: 'import' as const, updatedAt: scan.createdAt, useCount: 0 };
      });
    });
  const publicDishes = (options.publicDishes || []).filter(dish => ['trusted', 'community_verified'].includes(dish.status)
    && dish.restaurantName && dish.restaurantAddress && matchesNearbyRestaurant(item, {
      id: `public-${dish.id}`, name: dish.restaurantName, normalizedName: normalizeText(dish.restaurantName),
      address: dish.restaurantAddress, city: dish.restaurantCity, updatedAt: dish.updatedAt,
    })).map(dish => publicContribution({ ...dish, restaurantName: restaurant.name, restaurantAddress: restaurant.address, restaurantCity: restaurant.city }));
  const dishes = buildKnownRestaurantDishes(restaurant, [...historical, ...learned], buildPublicDatabaseExport(publicDishes));
  // Keep the text used by personal exclusions when the ingredients alone are ambiguous.
  const description = (name: string) => [...(descriptions.get(normalizeText(name)) ?? [])].join(', ');
  const rank = { safe: 0, caution: 1, unknown: 2, blocked: 3 };
  const results = profiles.length ? dishes.map((dish, index) => {
    const menuItem = { id: `nearby-known-${index}`, rawName: dish.name, normalizedName: dish.normalizedName, description: description(dish.name) };
    const ingredients = dish.ingredientIds.flatMap(id => { const ingredient = INGREDIENTS.find(ingredient => ingredient.id === id); return ingredient ? [ingredient] : []; });
    const matched: MatchedDish = { matchedBy: dish.source === 'learned' ? 'learned-db' : 'manual', ingredients,
      confidence: uncertain.has(normalizeText(dish.name)) ? 'estimated' : dish.trustScore >= 80 ? 'confirmed' : dish.trustScore >= 65 ? 'probable' : 'estimated',
      missingTerms: uncertain.has(normalizeText(dish.name)) ? ['Composition historique incomplète'] : [],
      sourceNotes: [`Composition connue du ${new Date(dish.updatedAt).toLocaleDateString('fr-FR')}, à reconfirmer au restaurant.`] };
    const analyses = profiles.map(profile => analyzeMenuItem(menuItem, profile, matched));
    const worst = [...analyses].sort((a, b) => rank[b.status] - rank[a.status] || a.score - b.score)[0];
    return { ...worst, score: Math.min(...analyses.map(result => result.score)), askServerQuestions: [...new Set(analyses.flatMap(result => result.askServerQuestions))] };
  }) : [];
  return { restaurant, total: dishes.length, profileCount: profiles.length,
    compatibleCount: results.filter(result => result.status === 'safe').length,
    blockedCount: results.filter(result => result.status === 'blocked').length,
    score: results.length ? Math.round(results.reduce((sum, result) => sum + result.score, 0) / results.length) : null,
    bestChoices: rankSingleResults(results.filter(result => result.status !== 'blocked')).slice(0, 3),
    menuText: dishes.map(dish => {
      const labels = dish.ingredientIds.map(id => INGREDIENTS.find(ingredient => ingredient.id === id)?.names[0]);
      const details = [description(dish.name), ...labels].filter(Boolean).join(', ');
      return `${dish.name} - ${details} (composition à reconfirmer)`;
    }).join('\n'),
  };
}
