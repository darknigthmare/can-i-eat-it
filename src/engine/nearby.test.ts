import { describe, expect, it, vi, afterEach } from 'vitest';
import { buildOverpassQuery, directionsUrl, distanceMeters, fetchNearbyRestaurants, filterNearbyRestaurants, parseOverpassRestaurants, safeWebsite, searchNearbyPlaces, validCoordinates } from './nearby';

const origin = { lat: 48.8566, lon: 2.3522 };
const fixtures = { elements: [
  { type: 'node', id: 1, lat: 48.857, lon: 2.353, tags: { amenity: 'restaurant', name: 'Le jardin', cuisine: 'french;vegetarian', 'diet:vegan': 'yes', website: 'javascript:alert(1)' } },
  { type: 'way', id: 2, center: { lat: 48.86, lon: 2.36 }, tags: { amenity: 'fast_food', name: 'Le comptoir', 'diet:vegan': 'no', 'addr:street': 'rue du Test', 'addr:housenumber': '12', 'addr:city': 'Paris' } },
  { type: 'node', id: 3, lat: 48.858, lon: 2.355, tags: { amenity: 'cafe', name: 'Le café', cuisine: 'vegan' } },
  { type: 'node', id: 4, lat: 145, lon: 2.35, tags: { amenity: 'restaurant', name: 'Coordonnées invalides' } },
  { type: 'node', id: 5, lat: 48.85, lon: 2.35, tags: { amenity: 'bank', name: 'Banque' } },
] };

afterEach(() => vi.unstubAllGlobals());

describe('nearby discovery', () => {
  it('calculates real distances, validates coordinates and handles the antimeridian', () => {
    expect(distanceMeters(origin, origin)).toBe(0);
    expect(distanceMeters({ lat: 0, lon: 0 }, { lat: 0, lon: 1 })).toBeCloseTo(111194.9, 0);
    expect(distanceMeters({ lat: 0, lon: 179.99 }, { lat: 0, lon: -179.99 })).toBeLessThan(2300);
    expect(validCoordinates({ lat: NaN, lon: 0 })).toBe(false);
  });
  it('parses nodes and centers without guessing dietary support from cuisine', () => {
    const items = parseOverpassRestaurants(fixtures, origin);
    expect(items.map(item => item.name)).toEqual(['Le jardin', 'Le café', 'Le comptoir']);
    expect(items[0].diets).toMatchObject({ vegan: 'supported', vegetarian: 'supported', halal: 'unknown' });
    expect(items[1].diets.vegan).toBe('unknown');
    expect(items[2].diets.vegan).toBe('unsupported');
    expect(items[2].address).toBe('12 rue du Test, Paris');
    expect(items[0].website).toBeUndefined();
  });
  it('separates unknown information from explicit negative claims and applies radius', () => {
    const items = parseOverpassRestaurants(fixtures, origin);
    expect(filterNearbyRestaurants(items, 2000, 'vegan', false).map(item => item.name)).toEqual(['Le jardin']);
    expect(filterNearbyRestaurants(items, 2000, 'vegan', true).map(item => item.name)).toEqual(['Le jardin', 'Le café']);
    expect(filterNearbyRestaurants(items, 10, 'all')).toEqual([]);
    expect(parseOverpassRestaurants({ elements: [{ ...fixtures.elements[0], lat: '<script>' }] }, origin)).toEqual([]);
  });
  it('builds bounded coordinate-only requests and safe external links', () => {
    expect(buildOverpassQuery(origin, 2000)).toContain('(around:2000,48.8566,2.3522)');
    expect(() => buildOverpassQuery(origin, 100000)).toThrow();
    expect(() => buildOverpassQuery({ lat: Infinity, lon: 2 }, 1000)).toThrow();
    expect(directionsUrl(origin)).toContain('48.8566%2C2.3522');
    expect(safeWebsite('https://example.org/menu')).toBe('https://example.org/menu');
    expect(safeWebsite('https://user:password@example.org')).toBeUndefined();
  });
  it('uses explicit OSM services without cookies, profile or allergy payloads', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => fixtures });
    vi.stubGlobal('fetch', fetch);
    await fetchNearbyRestaurants(origin, 2000);
    expect(fetch).toHaveBeenCalledWith('https://overpass-api.de/api/interpreter', expect.objectContaining({ credentials: 'omit', referrerPolicy: 'no-referrer', method: 'POST' }));
    expect(decodeURIComponent(fetch.mock.calls[0][1].body)).not.toMatch(/allerg|profil|token/i);
    fetch.mockResolvedValueOnce({ ok: true, json: async () => [{ lat: '48.85', lon: '2.35', display_name: 'Paris' }, { lat: 'bad', lon: '2', display_name: 'Bad' }] });
    expect(await searchNearbyPlaces('Paris')).toEqual([{ lat: 48.85, lon: 2.35, label: 'Paris' }]);
  });
  it('rejects throttling and partial Overpass results rather than presenting complete results', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ ok: false, status: 429 }).mockResolvedValueOnce({ ok: true, json: async () => ({ elements: [], remark: 'timeout' }) }));
    await expect(fetchNearbyRestaurants(origin, 2000)).rejects.toThrow('sollicité');
    await expect(fetchNearbyRestaurants(origin, 2000)).rejects.toThrow('incomplète');
  });
});
