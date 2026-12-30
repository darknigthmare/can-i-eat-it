import { cloneProfile } from '../data/profiles';
import { DEFAULT_PROFILE } from '../data/rules';
import { isValidProfile } from './profileTransfer';
import { buildPublicDatabaseExport } from './community';
import type { AppSettings, PublicDatabaseExport, PublicDishContribution, RestaurantMemory, ScanRecord, UserProfile } from '../types';

const PROFILE_KEY = 'can-i-eat-it:profile';
const PROFILES_KEY = 'can-i-eat-it:profiles:v2';
const HISTORY_KEY = 'can-i-eat-it:history';
const SETTINGS_KEY = 'can-i-eat-it:settings:v2';
const RESTAURANTS_KEY = 'can-i-eat-it:restaurants:v5';
const ACTIVE_RESTAURANT_KEY = 'can-i-eat-it:active-restaurant:v5';
const COMMUNITY_QUEUE_KEY = 'can-i-eat-it:community-queue:v7';
const PUBLIC_DB_CACHE_KEY = 'can-i-eat-it:public-db-cache:v7';
const ONBOARDING_KEY = 'can-i-eat-it:onboarding:v1';

// Keep unsaved changes for this session if the browser blocks storage or runs out of space.
const unsaved = new Map<string, string | null>();
const damaged = new Set<string>();
let inaccessible = false;

export function getStorageWarning(): string {
  if (inaccessible || unsaved.size) {
    return 'Stockage indisponible ou plein. Certaines modifications restent temporaires. Exporte tes profils avant de fermer cette page.';
  }
  if (damaged.size) return 'Certaines données locales sont illisibles. Vérifie ton profil et tes allergies avant toute analyse.';
  return '';
}

function read(key: string): string | null {
  if (unsaved.has(key)) return unsaved.get(key) ?? null;
  try {
    return localStorage.getItem(key);
  } catch {
    inaccessible = true;
    return null;
  }
}

function write(key: string, value: string | null): boolean {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    unsaved.delete(key);
    damaged.delete(key);
    return true;
  } catch {
    unsaved.set(key, value);
    return false;
  }
}

export function saveLocalList(key: string, items: unknown[]): boolean {
  return write(key, JSON.stringify(items));
}

export function loadLocalList<T>(key: string, migrate: (item: Partial<T> | null) => T | null): T[] {
  const raw = read(key);
  if (raw === null) return [];
  let items: unknown;
  try {
    items = JSON.parse(raw);
  } catch {
    damaged.add(key);
    return [];
  }
  if (!Array.isArray(items)) {
    damaged.add(key);
    return [];
  }
  const valid: T[] = [];
  for (const item of items) {
    try {
      const clean = migrate(item);
      if (clean) valid.push(clean);
      else damaged.add(key);
    } catch {
      damaged.add(key);
    }
  }
  return valid;
}

export const DEFAULT_SETTINGS: AppSettings = {
  mode: 'single',
  activeProfileId: DEFAULT_PROFILE.id ?? 'profile-default',
  enabledProfileIds: [DEFAULT_PROFILE.id ?? 'profile-default'],
  riskFirst: false,
  statusFilter: 'all',
  resultSearch: '',
  restaurantSearch: '',
  restaurantCityFilter: '',
  restaurantOnlyFavorites: false,
  restaurantSort: 'smart',
};

export function loadProfile(): UserProfile {
  const profiles = loadProfiles();
  const settings = loadSettings();
  return profiles.find((profile) => profile.id === settings.activeProfileId) ?? profiles[0] ?? cloneProfile(DEFAULT_PROFILE);
}

export function saveProfile(profile: UserProfile): void {
  const profiles = loadProfiles();
  const profileId = profile.id ?? DEFAULT_SETTINGS.activeProfileId;
  const nextProfile = { ...profile, id: profileId };
  const next = profiles.some((item) => item.id === profileId)
    ? profiles.map((item) => item.id === profileId ? nextProfile : item)
    : [nextProfile, ...profiles];

  saveProfiles(next);
}

export function loadProfiles(): UserProfile[] {
  const profiles = loadLocalList(PROFILES_KEY, migrateProfile);
  if (profiles.length) {
    const ids = new Set<string>();
    for (const profile of profiles) {
      if (!profile.id || ids.has(profile.id)) profile.id = newProfileId();
      ids.add(profile.id);
    }
    return profiles;
  }
  const legacy = read(PROFILE_KEY);
  if (legacy && read(PROFILES_KEY) === null) {
    try {
      const profile = migrateProfile(JSON.parse(legacy));
      if (profile) {
        saveProfiles([profile]);
        return [profile];
      }
      damaged.add(PROFILE_KEY);
    } catch {
      damaged.add(PROFILE_KEY);
    }
  }
  return [cloneProfile(DEFAULT_PROFILE)];
}

export function saveProfiles(profiles: UserProfile[]): void {
  if (!profiles.length || !profiles.every(isValidProfile)) {
    damaged.add(PROFILES_KEY);
    return;
  }
  if (saveLocalList(PROFILES_KEY, profiles) && read(PROFILE_KEY) !== null) write(PROFILE_KEY, null);
}

export function loadSettings(): AppSettings {
  const raw = read(SETTINGS_KEY);
  const settings = { ...DEFAULT_SETTINGS, enabledProfileIds: [...DEFAULT_SETTINGS.enabledProfileIds] };
  if (!raw) return settings;
  try {
    const value = JSON.parse(raw);
    if (value.mode === 'group') settings.mode = 'group';
    if (typeof value.activeProfileId === 'string') settings.activeProfileId = value.activeProfileId;
    if (Array.isArray(value.enabledProfileIds)) settings.enabledProfileIds = value.enabledProfileIds.filter(isString);
    if (['all', 'safe', 'blocked', 'caution', 'unknown'].includes(value.statusFilter)) settings.statusFilter = value.statusFilter;
    if (['smart', 'recent', 'safe', 'name'].includes(value.restaurantSort)) settings.restaurantSort = value.restaurantSort;
    settings.riskFirst = value.riskFirst === true;
    settings.restaurantOnlyFavorites = value.restaurantOnlyFavorites === true;
    for (const field of ['resultSearch', 'restaurantSearch', 'restaurantCityFilter'] as const) {
      if (typeof value[field] === 'string') settings[field] = value[field];
    }
  } catch {
    damaged.add(SETTINGS_KEY);
  }
  return settings;
}

export function saveSettings(settings: AppSettings): void {
  write(SETTINGS_KEY, JSON.stringify(settings));
}


export function loadRestaurants(): RestaurantMemory[] {
  return loadLocalList(RESTAURANTS_KEY, migrateRestaurant);
}

export function saveRestaurants(restaurants: RestaurantMemory[]): void {
  const clean = restaurants
    .map(migrateRestaurant)
    .filter((item): item is RestaurantMemory => Boolean(item))
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, 300);
  saveLocalList(RESTAURANTS_KEY, clean);
}

export function upsertRestaurantMemory(restaurant: RestaurantMemory): RestaurantMemory[] {
  const clean = migrateRestaurant(restaurant);
  if (!clean) return loadRestaurants();

  const normalizedName = clean.normalizedName;
  const next = [
    clean,
    ...loadRestaurants().filter((item) => item.id !== clean.id && item.normalizedName !== normalizedName),
  ];
  saveRestaurants(next);
  return next;
}

export function importRestaurants(restaurants: RestaurantMemory[]): RestaurantMemory[] {
  const byName = new Map<string, RestaurantMemory>();
  for (const restaurant of [...loadRestaurants(), ...restaurants]) {
    const migrated = migrateRestaurant(restaurant);
    if (!migrated) continue;
    const current = byName.get(migrated.normalizedName);
    if (!current || new Date(migrated.updatedAt).getTime() >= new Date(current.updatedAt).getTime()) {
      byName.set(migrated.normalizedName, migrated);
    }
  }
  const merged = Array.from(byName.values());
  saveRestaurants(merged);
  return merged;
}

export function removeRestaurantMemory(id: string): RestaurantMemory[] {
  const next = loadRestaurants().filter((item) => item.id !== id);
  saveRestaurants(next);
  if (loadActiveRestaurantId() === id) saveActiveRestaurantId('');
  return next;
}

export function loadActiveRestaurantId(): string {
  return read(ACTIVE_RESTAURANT_KEY) || '';
}

export function saveActiveRestaurantId(id: string): void {
  write(ACTIVE_RESTAURANT_KEY, id || null);
}


export function loadCommunityQueue(): PublicDishContribution[] {
  return loadLocalList(COMMUNITY_QUEUE_KEY, migrateContribution);
}

export function saveCommunityQueue(items: PublicDishContribution[]): void {
  const clean = items
    .map(migrateContribution)
    .filter((item): item is PublicDishContribution => Boolean(item))
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, 800);
  saveLocalList(COMMUNITY_QUEUE_KEY, clean);
}

export function enqueueCommunityContribution(item: PublicDishContribution): PublicDishContribution[] {
  const clean = migrateContribution(item);
  if (!clean) return loadCommunityQueue();
  const next = [
    clean,
    ...loadCommunityQueue().filter((existing) => existing.id !== clean.id && existing.normalizedDishName !== clean.normalizedDishName),
  ];
  saveCommunityQueue(next);
  return next;
}

export function updateCommunityContribution(item: PublicDishContribution): PublicDishContribution[] {
  const clean = migrateContribution(item);
  if (!clean) return loadCommunityQueue();
  const next = loadCommunityQueue().map((existing) => existing.id === clean.id ? clean : existing);
  saveCommunityQueue(next.some((existing) => existing.id === clean.id) ? next : [clean, ...next]);
  return loadCommunityQueue();
}

export function removeCommunityContribution(id: string): PublicDishContribution[] {
  const next = loadCommunityQueue().filter((item) => item.id !== id);
  saveCommunityQueue(next);
  return next;
}

export function clearCommunityQueue(): void {
  write(COMMUNITY_QUEUE_KEY, null);
}

export function loadCachedPublicDatabase(): PublicDatabaseExport | null {
  const raw = read(PUBLIC_DB_CACHE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as PublicDatabaseExport;
    if (parsed?.schemaVersion !== 1 || !Array.isArray(parsed.dishes)) return null;
    const dishes = parsed.dishes.map(migrateContribution).filter((item): item is PublicDishContribution => Boolean(item));
    const db = buildPublicDatabaseExport(dishes);
    if (typeof parsed.exportedAt === 'string') db.exportedAt = parsed.exportedAt;
    return db;
  } catch {
    damaged.add(PUBLIC_DB_CACHE_KEY);
    return null;
  }
}

export function saveCachedPublicDatabase(db: PublicDatabaseExport): void {
  write(PUBLIC_DB_CACHE_KEY, JSON.stringify(db));
}

export function loadHistory(): ScanRecord[] {
  const records = loadLocalList(HISTORY_KEY, migrateScan);
  const ids = new Set<string>();
  return records.filter(({ id }) => {
    if (ids.has(id)) return false;
    ids.add(id);
    return true;
  });
}

export function saveScanRecord(record: ScanRecord): void {
  const records = [record, ...loadHistory().filter(({ id }) => id !== record.id)].slice(0, 80);
  saveLocalList(HISTORY_KEY, records);
}

export function removeScanRecord(id: string): ScanRecord[] {
  const remaining = loadHistory().filter((record) => record.id !== id);
  saveLocalList(HISTORY_KEY, remaining);
  return remaining;
}

export function clearHistory(): void {
  write(HISTORY_KEY, null);
}

export function resetProfile(): UserProfile {
  const profile = cloneProfile(DEFAULT_PROFILE);
  saveProfile(profile);
  return profile;
}

export function resetAllProfiles(): UserProfile[] {
  const profiles = [cloneProfile(DEFAULT_PROFILE)];
  saveProfiles(profiles);
  saveSettings(DEFAULT_SETTINGS);
  return profiles;
}

export function shouldShowOnboarding(): boolean {
  const state = read(ONBOARDING_KEY);
  if (state === 'done') return false;
  if (state === 'pending') return true;

  const hasExistingProfiles = Boolean(read(PROFILES_KEY) || read(PROFILE_KEY));
  write(ONBOARDING_KEY, hasExistingProfiles ? 'done' : 'pending');
  return !hasExistingProfiles;
}

export function completeOnboarding(): void {
  write(ONBOARDING_KEY, 'done');
}

export function clearAllLocalData(): boolean {
  unsaved.clear();
  damaged.clear();
  try {
    const keys = Object.keys(localStorage).filter((key) => key.startsWith('can-i-eat-it:'));
    for (const key of keys) localStorage.removeItem(key);
    inaccessible = false;
    return true;
  } catch {
    inaccessible = true;
    return false;
  }
}



function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function migrateScan(record: Partial<ScanRecord> | null): ScanRecord | null {
  if (!record || !isString(record.id) || !/^[\w.-]+$/.test(record.id) || !isString(record.rawText)
    || !isString(record.createdAt) || !Number.isFinite(Date.parse(record.createdAt))
    || !Array.isArray(record.results) || !record.results.every((result) => result?.menuItem && isString(result.menuItem.rawName))) {
    return null;
  }
  const profile = migrateProfile(record.profile);
  if (!profile) return null;
  const groupRows = Array.isArray(record.groupRows) && record.groupRows.every((row) => row?.menuItem && Array.isArray(row.results))
    ? record.groupRows : undefined;
  return {
    id: record.id,
    createdAt: record.createdAt,
    source: record.source && ['manual', 'sample', 'image-ocr', 'pdf', 'camera'].includes(record.source) ? record.source : 'manual',
    imageName: isString(record.imageName) ? record.imageName : undefined,
    rawText: record.rawText,
    profile,
    profiles: Array.isArray(record.profiles) ? record.profiles.filter(isValidProfile) : undefined,
    restaurant: migrateRestaurant(record.restaurant) ?? undefined,
    results: record.results,
    groupRows,
    notes: Array.isArray(record.notes) ? record.notes.filter(isString) : undefined,
  };
}

function migrateContribution(value: Partial<PublicDishContribution> | null | undefined): PublicDishContribution | null {
  if (!value) return null;
  const dishName = value.dishName?.trim();
  if (!dishName) return null;
  const now = new Date().toISOString();
  return {
    id: isString(value.id) && value.id || `contribution-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    kind: value.kind || 'dish-correction',
    status: value.status || 'queued',
    createdAt: value.createdAt || now,
    updatedAt: value.updatedAt || now,
    dishName,
    normalizedDishName: isString(value.normalizedDishName) && value.normalizedDishName || normalizeRestaurantText(dishName),
    aliases: Array.isArray(value.aliases) ? value.aliases.filter(isString) : [],
    restaurantName: value.restaurantName?.trim() || undefined,
    restaurantCity: value.restaurantCity?.trim() || undefined,
    restaurantAddress: value.restaurantAddress?.trim() || undefined,
    ingredientIds: Array.isArray(value.ingredientIds) ? Array.from(new Set(value.ingredientIds.filter(isString))) : [],
    allergenTags: Array.isArray(value.allergenTags) ? Array.from(new Set(value.allergenTags.filter(Boolean))) : [],
    dietaryTags: Array.isArray(value.dietaryTags) ? Array.from(new Set(value.dietaryTags.filter(Boolean))) : [],
    sourceType: value.sourceType || 'user-correction',
    sourceLabel: value.sourceLabel?.trim() || undefined,
    evidenceUrl: value.evidenceUrl?.trim() || undefined,
    notes: value.notes?.trim() || undefined,
    trustScore: Number.isFinite(value.trustScore) ? Math.max(0, Math.min(100, Number(value.trustScore))) : 45,
    appVersion: value.appVersion || '1.1.0',
    contributorAlias: value.contributorAlias?.trim() || undefined,
    moderationNotes: value.moderationNotes?.trim() || undefined,
    lastSyncError: value.lastSyncError?.trim() || undefined,
  };
}

function migrateRestaurant(value: Partial<RestaurantMemory> | null | undefined): RestaurantMemory | null {
  if (!value) return null;
  const name = value.name?.trim();
  if (!name) return null;
  const normalizedName = isString(value.normalizedName) && value.normalizedName || normalizeRestaurantText(name);
  if (!normalizedName) return null;
  return {
    id: isString(value.id) && value.id || `restaurant-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    name,
    normalizedName,
    address: value.address?.trim() || undefined,
    city: value.city?.trim() || undefined,
    notes: value.notes?.trim() || undefined,
    updatedAt: value.updatedAt || new Date().toISOString(),
    favorite: Boolean(value.favorite),
    visitCount: Number.isFinite(Number(value.visitCount)) ? Math.max(0, Math.round(Number(value.visitCount))) : 0,
    lastUsedAt: value.lastUsedAt?.trim() || undefined,
  };
}

function normalizeRestaurantText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function newProfileId(): string {
  return `profile-${crypto.randomUUID?.() ?? Math.random().toString(16).slice(2)}`;
}

function migrateProfile(profile: Partial<UserProfile> | null | undefined): UserProfile | null {
  if (!profile || !isString(profile.name)) return null;
  const migrated = { ...cloneProfile(DEFAULT_PROFILE), ...profile, id: profile.id || newProfileId() };
  return isValidProfile(migrated) ? migrated : null;
}
