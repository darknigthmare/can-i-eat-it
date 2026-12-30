import type { SupabaseClient, User } from '@supabase/supabase-js';
import type { VaultPacket } from './vault';

type Connection = { url: string; key: string };
const configKey = 'can-i-eat-it:supabase';
const env = readConnection(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY);

export function readConnection(url?: string, key?: string): Connection | null {
  if (typeof url !== 'string' || typeof key !== 'string') return null;
  const endpoint = url.trim().replace(/\/$/, '');
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(endpoint) || !/^sb_publishable_[a-zA-Z0-9_-]{16,}$/.test(key.trim())) return null;
  return { url: endpoint, key: key.trim() };
}

function readLocal() {
  try {
    const value = JSON.parse(localStorage.getItem(configKey) || 'null');
    return readConnection(value?.url, value?.key);
  } catch { return null; }
}

const config = env || readLocal();
export const cloudConfigured = () => !!config;
export const cloudHost = () => config ? new URL(config.url).hostname : '';
export const managedConfig = () => !!env;
export function setConnection(url?: string, key?: string) {
  if (env || user) throw new Error('Déconnecte le compte avant de changer de projet.');
  if (url === undefined) localStorage.removeItem(configKey);
  else {
    const connection = readConnection(url, key);
    if (!connection) throw new Error('Utilise l’URL HTTPS du projet .supabase.co et sa clé publique sb_publishable_.');
    localStorage.setItem(configKey, JSON.stringify(connection));
  }
  location.reload();
}

let user: User | null = null;
export const cloudUser = () => user;
let client: Promise<SupabaseClient> | undefined;
export function cloudClient(): Promise<SupabaseClient> {
  if (!config) throw new Error('Configure le projet Supabase dans Mon compte.');
  return client ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(config.url, config.key, {
      auth: {
        storageKey: configKey + ':' + cloudHost(),
        flowType: 'pkce', detectSessionInUrl: false,
      },
    })
  );
}

export async function initSession(changed: () => void) {
  if (!config) return;
  const code = new URL(location.href).searchParams.get('code');
  if (code) history.replaceState(null, '', location.pathname + '#/profile/account');
  const db = await cloudClient();
  db.auth.onAuthStateChange((_event, session) => {
    const previous = user;
    user = session?.user ?? null;
    if (previous?.id !== user?.id || previous?.app_metadata.ciei_moderator !== user?.app_metadata.ciei_moderator) changed();
  });
  if (code) {
    const { error } = await db.auth.exchangeCodeForSession(code);
    if (error) throw new Error('Lien expiré ou ouvert sur un autre navigateur. Demande un nouveau lien sur cet appareil.');
    changed();
  }
}

const conflict = 'Une autre version existe. Relis le compte avant de choisir la copie à conserver.';
const unavailable = 'Coffre inaccessible. Vérifie la connexion et la migration Supabase. Le transfert par fichier reste disponible.';

export async function readRemoteVault() {
  const db = await cloudClient();
  const { data, error } = await db.from('ciei_vaults').select('packet,revision').maybeSingle();
  if (error) throw new Error(unavailable);
  if (!data) throw new Error('Aucune sauvegarde sur ce compte.');
  return data as { packet: VaultPacket; revision: string };
}

export async function writeRemoteVault(packet: VaultPacket, revision?: string): Promise<string> {
  const db = await cloudClient();
  const table = db.from('ciei_vaults');
  const query = revision
    ? table.update({packet, revision: crypto.randomUUID()}).eq('revision', revision)
    : table.insert({packet});
  const { data, error } = await query.select('revision').maybeSingle();
  if (error) throw new Error(error.code === '23505' ? conflict : unavailable);
  if (!data) throw new Error(conflict);
  return data.revision;
}

export async function deleteRemoteVault(revision: string) {
  const db = await cloudClient();
  const { data, error } = await db.from('ciei_vaults').delete().eq('revision', revision).select('revision').maybeSingle();
  if (error) throw new Error(unavailable);
  if (!data) throw new Error(conflict);
}
