import { EU_MAJOR_ALLERGENS } from '../data/ingredients';
import { RULE_LABELS, STRICTNESS_LABELS } from '../data/rules';
import type { UserProfile } from '../types';

const FORMAT = 'can-i-eat-it/profiles';
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const ALLERGENS = new Set<string>(EU_MAJOR_ALLERGENS.map(({ id }) => id));
const DIETS = new Set(['vegetarian', 'vegan', 'pescetarian']);
const FIELDS = new Set([
  'id', 'name', 'rules', 'allergens', 'severeAllergens', 'intolerances', 'strictness',
  'customForbiddenTerms', 'customCautionTerms', 'color', 'enabled',
]);

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && !/[\u0000-\u001f]/.test(value);
}

function isList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isText);
}

// Reject a damaged profile as a whole: dropping one invalid allergy could change a decision.
export function isValidProfile(value: unknown): value is UserProfile {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const profile = value as Partial<UserProfile>;
  return Object.keys(profile).every((key) => FIELDS.has(key))
    && isText(profile.name)
    && (profile.id === undefined || (isText(profile.id) && /^[a-zA-Z0-9._-]+$/.test(profile.id)))
    && typeof profile.strictness === 'string' && Object.hasOwn(STRICTNESS_LABELS, profile.strictness)
    && isList(profile.rules) && profile.rules.every((rule) => Object.hasOwn(RULE_LABELS, rule))
    && new Set(profile.rules.filter((rule) => DIETS.has(rule))).size <= 1
    && isList(profile.allergens) && profile.allergens.every((key) => ALLERGENS.has(key))
    && (profile.severeAllergens === undefined || (isList(profile.severeAllergens)
      && profile.severeAllergens.every((key) => profile.allergens!.includes(key))))
    && isList(profile.intolerances) && profile.intolerances.every((key) => ALLERGENS.has(key))
    && isList(profile.customForbiddenTerms) && isList(profile.customCautionTerms)
    && (profile.enabled === undefined || typeof profile.enabled === 'boolean')
    && (profile.color === undefined || (isText(profile.color) && /^#[a-fA-F0-9]{6}$/.test(profile.color)));
}

export function downloadProfiles(profiles: UserProfile[]): void {
  if (!profiles.length || !profiles.every(isValidProfile)) throw new Error('Vérifie les profils avant de les exporter.');
  const backup = { format: FORMAT, version: 1, profiles };
  const blob = new Blob([JSON.stringify(backup)], { type: 'application/json;charset=utf-8' });
  if (blob.size > MAX_FILE_BYTES) throw new Error('Le fichier de profils dépasse 2 Mo.');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `can-i-eat-it-profils-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function signature(profile: UserProfile): string {
  const lists = [profile.rules, profile.allergens, profile.severeAllergens ?? [], profile.intolerances, profile.customForbiddenTerms, profile.customCautionTerms];
  return JSON.stringify([profile.strictness, ...lists.map((list) => [...new Set(list)].sort())]);
}

function nameKey(name: string): string {
  return name.trim().normalize('NFC').toLocaleLowerCase('fr');
}

export async function importProfiles(file: File, existing: UserProfile[]) {
  if (file.size > MAX_FILE_BYTES) throw new Error('Choisis un fichier de profils de 2 Mo maximum.');
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error('Fichier illisible. Choisis une sauvegarde JSON de tes profils.');
  }
  if (data?.format !== FORMAT || data.version !== 1 || !Array.isArray(data.profiles)
    || !data.profiles.length || Object.keys(data).some((key) => !['format', 'version', 'profiles'].includes(key))) {
    throw new Error('Ce fichier ne correspond pas à une sauvegarde de profils Can I Eat It.');
  }
  const incoming: unknown[] = data.profiles;
  const profiles = [...existing];
  const names = new Map(existing.map((profile) => [nameKey(profile.name), signature(profile)]));
  const ids = new Set(existing.map((profile) => profile.id));
  for (const [index, profile] of incoming.entries()) {
    if (!isValidProfile(profile)) {
      throw new Error(`Le profil n° ${index + 1} contient des données invalides. Aucun profil importé.`);
    }
    const key = signature(profile);
    const base = profile.name.trim();
    let name = base;
    let suffix = 2;
    // Same name with different needs: create a distinct profile and keep repeat imports idempotent.
    while (names.has(nameKey(name)) && names.get(nameKey(name)) !== key) name = `${base} (${suffix++})`;
    if (names.has(nameKey(name))) continue;
    let id = profile.id;
    while (!id || ids.has(id)) id = `profile-${crypto.randomUUID?.() ?? Math.random().toString(36).slice(2)}`;
    profiles.push({ ...profile, id, name });
    names.set(nameKey(name), key);
    ids.add(id);
  }
  const added = profiles.length - existing.length;
  return { profiles, added, skipped: incoming.length - added };
}
