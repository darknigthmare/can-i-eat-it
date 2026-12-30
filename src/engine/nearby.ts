export interface Coordinates { lat: number; lon: number }
export type NearbyDiet = 'vegetarian' | 'vegan' | 'halal' | 'kosher' | 'gluten_free' | 'lactose_free';
export type DietEvidence = 'supported' | 'unsupported' | 'unknown';
export interface NearbyRestaurant extends Coordinates {
  id: string;
  name: string;
  address: string;
  city: string;
  completeAddress?: boolean;
  cuisine: string[];
  distanceMeters: number;
  diets: Record<NearbyDiet, DietEvidence>;
  openingHours?: string;
  website?: string;
}
export interface NearbyPlace extends Coordinates { label: string }
export const NEARBY_DIETS: Record<NearbyDiet, string> = {
  vegetarian: 'Végétarien', vegan: 'Vegan', halal: 'Halal', kosher: 'Casher', gluten_free: 'Sans gluten', lactose_free: 'Sans lactose',
};

export function validCoordinates(value: Coordinates): boolean {
  return Number.isFinite(value.lat) && Number.isFinite(value.lon) && Math.abs(value.lat) <= 90 && Math.abs(value.lon) <= 180;
}

export function distanceMeters(a: Coordinates, b: Coordinates): number {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const h = Math.sin(radians(b.lat - a.lat) / 2) ** 2
    + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(radians(b.lon - a.lon) / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(Math.min(1, h)), Math.sqrt(Math.max(0, 1 - h)));
}

export function formatDistance(meters: number): string {
  return meters < 1000 ? `${Math.round(meters / 10) * 10} m` : `${(meters / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} km`;
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function text(value: unknown): string { return typeof value === 'string' ? value.trim().slice(0, 500) : ''; }

function dietEvidence(tags: Record<string, unknown>, diet: NearbyDiet): DietEvidence {
  const value = text(tags[`diet:${diet}`]).toLowerCase();
  if (['yes', 'only', 'designated'].includes(value)) return 'supported';
  if (value === 'no') return 'unsupported';
  if (diet === 'vegetarian' && ['yes', 'only'].includes(text(tags['diet:vegan']).toLowerCase())) return 'supported';
  return 'unknown';
}

export function parseOverpassRestaurants(payload: unknown, origin: Coordinates): NearbyRestaurant[] {
  if (!validCoordinates(origin)) return [];
  const elements = record(payload).elements;
  if (!Array.isArray(elements)) return [];
  const unique = new Map<string, NearbyRestaurant>();
  for (const raw of elements.slice(0, 5000)) {
    const element = record(raw);
    const tags = record(element.tags);
    if (!['restaurant', 'fast_food', 'cafe', 'food_court'].includes(text(tags.amenity))) continue;
    if (!['node', 'way', 'relation'].includes(text(element.type)) || !Number.isSafeInteger(element.id)) continue;
    const center = record(element.center);
    const lat = element.lat ?? center.lat;
    const lon = element.lon ?? center.lon;
    if (typeof lat !== 'number' || typeof lon !== 'number' || !validCoordinates({ lat, lon })) continue;
    const id = `${element.type}/${element.id}`;
    const street = [text(tags['addr:housenumber']), text(tags['addr:street'])].filter(Boolean).join(' ');
    const city = text(tags['addr:city']);
    const address = [street, [text(tags['addr:postcode']), city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    const website = safeWebsite(text(tags.website) || text(tags['contact:website']));
    unique.set(id, {
      id, name: text(tags.name) || text(tags.brand) || 'Adresse sans nom', lat, lon, city, address,
      completeAddress: Boolean(text(tags['addr:housenumber']) && text(tags['addr:street']) && city),
      cuisine: text(tags.cuisine).split(';').filter(Boolean).map(cuisine => cuisine.replace(/_/g, ' ')),
      distanceMeters: distanceMeters(origin, { lat, lon }),
      diets: Object.fromEntries(Object.keys(NEARBY_DIETS).map(diet => [diet, dietEvidence(tags, diet as NearbyDiet)])) as Record<NearbyDiet, DietEvidence>,
      openingHours: text(tags.opening_hours) || undefined, website,
    });
  }
  return [...unique.values()].sort((a, b) => a.distanceMeters - b.distanceMeters || a.name.localeCompare(b.name, 'fr'));
}

export function filterNearbyRestaurants(items: NearbyRestaurant[], radius: number, diet: NearbyDiet | 'all', includeUnknown = true): NearbyRestaurant[] {
  return items.filter(item => item.distanceMeters <= radius && (diet === 'all'
    || item.diets[diet] === 'supported' || (includeUnknown && item.diets[diet] === 'unknown')));
}

export function safeWebsite(value: string): string | undefined {
  try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : undefined; } catch { return undefined; }
}

export function directionsUrl(destination: Coordinates): string {
  if (!validCoordinates(destination)) return 'https://www.openstreetmap.org';
  return `https://www.openstreetmap.org/directions?to=${encodeURIComponent(`${destination.lat},${destination.lon}`)}`;
}

export function buildOverpassQuery(origin: Coordinates, radius: number): string {
  if (!validCoordinates(origin) || !Number.isFinite(radius) || radius < 100 || radius > 10000) throw new Error('Choisis des coordonnées valides et un rayon de 100 m à 10 km.');
  return `[out:json][timeout:25];nwr["amenity"~"^(restaurant|fast_food|cafe|food_court)$"](around:${Math.round(radius)},${origin.lat},${origin.lon});out center tags;`;
}

async function requestJson(url: string, init: RequestInit, signal?: AbortSignal): Promise<unknown> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener('abort', cancel, { once: true });
  const timeout = setTimeout(cancel, 30000);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal, credentials: 'omit', referrerPolicy: init.referrerPolicy ?? 'no-referrer' });
    if (!response.ok) throw new Error(response.status === 429 ? 'Le service est très sollicité. Réessaie dans un instant.' : `Recherche indisponible (HTTP ${response.status}).`);
    return await response.json();
  } catch (error) {
    if (controller.signal.aborted) throw new Error('Recherche interrompue ou trop longue. Réduis le rayon ou réessaie.');
    if (error instanceof TypeError) throw new Error('Connexion impossible au service de cartographie. Vérifie le réseau ou utilise une recherche enregistrée.');
    throw error;
  } finally { clearTimeout(timeout); signal?.removeEventListener('abort', cancel); }
}

export async function fetchNearbyRestaurants(origin: Coordinates, radius: number, signal?: AbortSignal): Promise<unknown> {
  const data = await requestJson('https://overpass-api.de/api/interpreter', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ data: buildOverpassQuery(origin, radius) }).toString(),
  }, signal);
  if (!Array.isArray(record(data).elements) || record(data).remark) throw new Error('Le service a renvoyé une recherche incomplète. Réduis le rayon et réessaie.');
  return data;
}

export async function searchNearbyPlaces(query: string, signal?: AbortSignal): Promise<NearbyPlace[]> {
  const trimmed = query.trim().slice(0, 200);
  if (trimmed.length < 2) throw new Error('Indique au moins deux caractères pour une ville ou une adresse.');
  const params = new URLSearchParams({ q: trimmed, format: 'jsonv2', limit: '5', 'accept-language': 'fr' });
  // Nominatim needs an identifying origin; never send the page path or its query.
  const data = await requestJson(`https://nominatim.openstreetmap.org/search?${params}`, { referrerPolicy: 'origin' }, signal);
  if (!Array.isArray(data)) throw new Error('Réponse de localisation invalide. Essaie les coordonnées manuelles.');
  return data.flatMap(raw => {
    const item = record(raw);
    const lat = typeof item.lat === 'string' ? Number(item.lat) : NaN;
    const lon = typeof item.lon === 'string' ? Number(item.lon) : NaN;
    const label = text(item.display_name);
    return label && validCoordinates({ lat, lon }) ? [{ lat, lon, label }] : [];
  });
}
