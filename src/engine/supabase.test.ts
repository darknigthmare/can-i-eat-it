import { expect, it } from 'vitest';
import { readConnection } from './supabase';

it('accepte uniquement une clé publiable et une origine Supabase sans identifiants ni chemin', () => {
  const url = 'https://example.supabase.co';
  const key = 'sb_publishable_' + 'a'.repeat(32);
  expect(readConnection(url + '/', key)).toEqual({ url, key });
  for (const other of [url + '.example.org', url + '/abc', 'https://who@x.supabase.co', 'http://x.supabase.co', url + '?a=42']) {
    expect(readConnection(other, key)).toBeNull();
  }
  for (const other of ['sb_secret_' + 'a'.repeat(32), 'service_role', 'sbp_' + 'a'.repeat(40), undefined]) {
    expect(readConnection(url, other)).toBeNull();
  }
});
