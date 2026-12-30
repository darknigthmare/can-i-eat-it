import { isValidProfile } from './profileTransfer';
import type { UserProfile } from '../types';

export type VaultSnapshot = { profiles: UserProfile[]; activeId: string; updatedAt: string; goals?: unknown };
export type VaultPacket = { v: 1; iv: string; data: string };
export type VaultKeys = CryptoKey;
const encoder = new TextEncoder();
const context = encoder.encode('Can I Eat It / profiles v1');

function encode(bytes: Uint8Array) {
  let binary = '';
  for (let i=0; i<bytes.length; i+=8192) binary += String.fromCharCode(...bytes.subarray(i, i+8192));
  return btoa(binary).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}

function decode(value: string) {
  const bytes = Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')), c => c.charCodeAt(0));
  if (encode(bytes) !== value) throw new Error('Données illisibles.');
  return bytes;
}

export function newVaultCode() {
  return 'ciei-' + encode(crypto.getRandomValues(new Uint8Array(32)));
}

export async function deriveVaultKeys(code: string): Promise<VaultKeys> {
  if (!crypto.subtle) throw new Error('Le chiffrement nécessite un navigateur récent en HTTPS.');
  if (!/^ciei-[a-zA-Z0-9_-]{43}$/.test(code)) throw new Error('Vérifie la clé complète commençant par ciei-.');
  return crypto.subtle.importKey('raw', decode(code.slice(5)), 'AES-GCM', false, ['encrypt', 'decrypt']);
}

function checkSnapshot(value: VaultSnapshot) {
  if (!Array.isArray(value?.profiles) || !value.profiles.length || !value.profiles.every(isValidProfile)
    || !value.profiles.every(p => p.id) || new Set(value.profiles.map(p => p.id)).size !== value.profiles.length
    || !value.profiles.some(p => p.id === value.activeId) || !Number.isFinite(Date.parse(value.updatedAt))) {
    throw new Error('Ces profils sont incomplets. Aucune modification appliquée.');
  }
  return value;
}

export async function encryptProfiles(keys: VaultKeys, snapshot: VaultSnapshot): Promise<VaultPacket> {
  const bytes = encoder.encode(JSON.stringify(checkSnapshot(snapshot)));
  if (bytes.length > 510000) throw new Error('La sauvegarde dépasse 510 ko.');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const result = await crypto.subtle.encrypt({name:'AES-GCM', iv, additionalData:context}, keys, bytes);
  return { v:1, iv:encode(iv), data:encode(new Uint8Array(result)) };
}

export async function decryptProfiles(keys: VaultKeys, packet: VaultPacket): Promise<VaultSnapshot> {
  if (packet?.v !== 1 || typeof packet.iv !== 'string' || packet.iv.length !== 16 || typeof packet.data !== 'string' || packet.data.length > 700000) {
    throw new Error('Format de sauvegarde inconnu.');
  }
  let bytes;
  try {
    bytes = await crypto.subtle.decrypt({name:'AES-GCM', iv:decode(packet.iv), additionalData:context}, keys, decode(packet.data));
  } catch {
    throw new Error('Clé incorrecte ou sauvegarde endommagée. Tes profils restent intacts.');
  }
  return checkSnapshot(JSON.parse(new TextDecoder().decode(bytes)));
}
