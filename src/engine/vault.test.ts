import { it, expect } from 'vitest';
import { newVaultCode, deriveVaultKeys, encryptProfiles, decryptProfiles } from './vault';
import { DEFAULT_PROFILE } from '../data/rules';

const snapshot = {
  profiles:[{...DEFAULT_PROFILE, id:'lea', name:'Léa 😋', allergens:['peanuts' as const]}],
  activeId:'lea', updatedAt:new Date().toISOString()
};

it('déverrouille les profils sur un autre appareil sans exposer la clé au service', async () => {
  const code = newVaultCode();
  const a = await deriveVaultKeys(code);
  const b = await deriveVaultKeys(code);
  expect(a.extractable).toBe(false);
  const packet = await encryptProfiles(a, snapshot);
  expect(JSON.stringify(packet)).not.toContain('peanuts');
  expect((await encryptProfiles(a,snapshot)).iv).not.toEqual(packet.iv);
  expect(await decryptProfiles(b,packet)).toEqual(snapshot);
});

it('refuse une autre clé, une sauvegarde modifiée ou un allergène invalide', async () => {
  const keys = await deriveVaultKeys(newVaultCode());
  const packet = await encryptProfiles(keys, snapshot);
  await expect(decryptProfiles(await deriveVaultKeys(newVaultCode()), packet)).rejects.toThrow();
  await expect(decryptProfiles(keys, {...packet,data:packet.data.slice(2)})).rejects.toThrow();
  const invalid = {...snapshot,profiles:[{...snapshot.profiles[0], allergens:['fake' as never]}]};
  await expect(encryptProfiles(keys,invalid)).rejects.toThrow();
})

it('ne restaure jamais une mention grave détachée de la liste des allergies', async () => {
  const keys = await deriveVaultKeys(newVaultCode());
  const profile = { ...snapshot.profiles[0], severeAllergens: ['peanuts' as const] };
  const packet = await encryptProfiles(keys, { ...snapshot, profiles: [profile] });
  expect((await decryptProfiles(keys, packet)).profiles[0].severeAllergens).toEqual(['peanuts']);
  await expect(encryptProfiles(keys, { ...snapshot, profiles: [{...profile, allergens: []}] })).rejects.toThrow();
});
