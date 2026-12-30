import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PROFILE } from '../data/rules';
import type { ScanRecord, UserProfile } from '../types';
import { matchDish } from './compatibility';
import { getLearnedDishes, importLearnedDishes, saveLearnedDishes, upsertLearnedDish } from './learning';
import { importProfiles } from './profileTransfer';
import {
  clearAllLocalData, getStorageWarning, loadHistory, loadProfiles, loadSettings, removeScanRecord,
  saveProfiles, saveScanRecord,
} from './storage';

const profile: UserProfile = {
  ...DEFAULT_PROFILE, name: 'Maël', allergens: ['peanuts'], rules: ['vegetarian'],
  customForbiddenTerms: ['piment fort'],
};

function backup(...profiles: unknown[]) {
  const json = JSON.stringify({ format: 'can-i-eat-it/profiles', version: 1, profiles });
  return new File([json], 'profils.json', { type: 'application/json' });
}

describe('transfert local des profils', () => {
  it('conserve les profils existants, distingue les homonymes et ignore les doublons à la réimportation', async () => {
    const file = backup(profile, { ...profile, allergens: ['milk'] }, { ...profile, name: 'Alix' });
    const merged = await importProfiles(file, [profile]);
    expect(merged).toMatchObject({ added: 2, skipped: 1 });
    expect(merged.profiles.map(({ name }) => name)).toEqual(['Maël', 'Maël (2)', 'Alix']);
    expect(merged.profiles[0].allergens).toEqual(['peanuts']);
    expect(merged.profiles[1].allergens).toEqual(['milk']);
    expect(new Set(merged.profiles.map(({ id }) => id)).size).toBe(3);
    expect(await importProfiles(file, merged.profiles)).toMatchObject({ added: 0, skipped: 3 });
  });

  it.each([
    { allergens: ['peanuts', 'inconnu'] }, { strictness: 'low' }, { rules: ['vegan', 'pescetarian'] },
    { notes: 'notes privées' }, { customForbiddenTerms: null }, { color: 'var(--unexpected)' },
  ])('refuse atomiquement une sauvegarde contenant un profil invalide %j', async (invalid) => {
    const existing = [DEFAULT_PROFILE];
    await expect(importProfiles(backup(profile, { ...profile, ...invalid }), existing)).rejects.toThrow('n° 2');
    expect(existing).toEqual([DEFAULT_PROFILE]);
  });

  it('refuse les autres exports JSON', async () => {
    const scan = new File([JSON.stringify({ rawText: 'Menu', profiles: [profile] })], 'scan.json');
    await expect(importProfiles(scan, [])).rejects.toThrow('sauvegarde de profils');
  });
});

describe('persistance locale', () => {
  const storage = {
    getItem(key: string) { return Reflect.get(this, key) ?? null; },
    setItem(key: string, value: string) { Reflect.set(this, key, value); },
    removeItem(key: string) { Reflect.deleteProperty(this, key); },
  };
  beforeEach(() => {
    vi.stubGlobal('localStorage', storage);
    clearAllLocalData();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('isole deux recettes du même nom dans deux restaurants de la même enseigne', () => {
    const menuItem = { id: 'm', rawName: 'Spécialité', normalizedName: 'specialite' };
    const restaurant = { id: 'a', name: 'Le jardin', normalizedName: 'le jardin', updatedAt: new Date().toISOString() };
    upsertLearnedDish({ menuItem, ingredientIds: ['riz'], restaurantName: restaurant.name, restaurantId: 'a' });
    upsertLearnedDish({ menuItem, ingredientIds: ['lait'], restaurantName: restaurant.name, restaurantId: 'b' });
    const saved = importLearnedDishes(getLearnedDishes());
    expect(saved).toHaveLength(2);
    expect(matchDish(menuItem, saved, restaurant).ingredients[0].id).toBe('riz');
    expect(matchDish(menuItem, saved, { ...restaurant, id: 'b' }).ingredients[0].id).toBe('lait');
    expect(matchDish(menuItem, saved, { ...restaurant, id: 'c' }).learnedDish).toBeUndefined();
    expect(matchDish(menuItem, saved).learnedDish).toBeUndefined();
  });

  it('migre le profil historique sans conserver une copie qui réapparaîtrait après suppression', () => {
    storage.setItem('can-i-eat-it:profile', JSON.stringify({ name: 'Lina', allergens: ['milk'] }));
    expect(loadProfiles()[0]).toMatchObject({ name: 'Lina', allergens: ['milk'], strictness: 'normal' });
    expect(storage.getItem('can-i-eat-it:profile')).toBeNull();
    expect(loadProfiles()[0].allergens).toEqual(['milk']);
  });

  it('récupère les profils intacts et évite les filtres invalides', () => {
    storage.setItem('can-i-eat-it:profiles:v2', JSON.stringify([null, profile, { ...profile, allergens: 5 }]));
    storage.setItem('can-i-eat-it:settings:v2', JSON.stringify({ enabledProfileIds: null, resultSearch: [], mode: 'other' }));
    expect(loadProfiles()).toEqual([profile]);
    expect(loadSettings()).toMatchObject({ enabledProfileIds: ['profile-default'], resultSearch: '', mode: 'single' });
    expect(getStorageWarning()).toContain('illisibles');
  });

  it('maintient les modifications en mémoire si le stockage est bloqué et avertit de l’absence de sauvegarde', () => {
    vi.spyOn(storage, 'setItem').mockImplementation(() => { throw new DOMException('Plein', 'QuotaExceededError'); });
    vi.spyOn(storage, 'getItem').mockImplementation(() => { throw new DOMException('Bloqué', 'SecurityError'); });
    expect(loadProfiles()).toEqual([DEFAULT_PROFILE]);
    saveProfiles([profile]);
    expect(loadProfiles()).toEqual([profile]);
    expect(getStorageWarning()).toContain('temporaires');
  });

  it('met à jour le même scan et supprime uniquement celui demandé', () => {
    const scan: ScanRecord = {
      id: 'scan-1', createdAt: new Date().toISOString(), source: 'manual', profile, rawText: 'Pizza 9€', results: [],
    };
    saveScanRecord(scan);
    saveScanRecord({ ...scan, id: 'scan-2' });
    saveScanRecord({ ...scan, notes: ['Question posée'] });
    expect(loadHistory().map(({ id }) => id)).toEqual(['scan-1', 'scan-2']);
    expect(removeScanRecord('scan-2')[0].notes).toEqual(['Question posée']);
    expect(loadHistory()).toHaveLength(1);
    storage.setItem('other-app:data', 'intact');
    expect(clearAllLocalData()).toBe(true);
    expect(loadHistory()).toEqual([]);
    expect(storage.getItem('other-app:data')).toBe('intact');
  });

  it('ne remplace pas une correction personnelle par un import public plus récent', () => {
    const local = {
      id: '1', name: 'Pizza', normalizedName: 'pizza', ingredientIds: ['lait'], aliases: [],
      source: 'manual-correction' as const, updatedAt: '2026-01-01', confidence: 'confirmed' as const, useCount: 1,
    };
    saveLearnedDishes([local]);
    importLearnedDishes([{ ...local, source: 'import', updatedAt: '2026-01-02', ingredientIds: ['riz'] }]);
    expect(getLearnedDishes()[0].ingredientIds).toEqual(['lait']);
  });
});
