import './account.css';
import { icon, escapeHtml as html, announce } from './ui';
import { newVaultCode, deriveVaultKeys, decryptProfiles, encryptProfiles, type VaultSnapshot } from './engine/vault';
import {
  initSession, cloudHost, cloudConfigured, cloudUser, cloudClient, managedConfig, setConnection,
  readRemoteVault, writeRemoteVault, deleteRemoteVault,
} from './engine/supabase';

let email = '';
let key = '';
let revision: string | undefined;
let incoming: VaultSnapshot | undefined;
let busy = false;
let message = '';
let failed = false;
let generation = 0;

function lock() {
  key = '';
  revision = undefined;
  incoming = undefined;
  generation++;
}

function renderSession() {
  const user = cloudUser();
  if (!cloudConfigured()) return `
    <h3>Transfert entre appareils</h3>
    <p>Pour l’instant, utilise le fichier chiffré. La connexion par e-mail nécessite un projet Supabase configuré.</p>
    <details class="compact-action-drawer">
      <summary>Configurer mon projet Supabase</summary>
      <form data-account-form="configure">
        <p>Si tu gères le projet, ouvre Connect dans Supabase. N’utilise jamais de clé secrète ou de jeton personnel ici.</p>
        <label>URL du projet<input required type="url" name="url" placeholder="https://….supabase.co" autocomplete="off"></label>
        <label>Clé publique<input required name="publishable" placeholder="sb_publishable_…" spellcheck="false" autocomplete="off"></label>
        <button class="ghost">Configurer sur cet appareil</button>
      </form>
    </details>`;
  if (user) return `
    <h3>${html(user.email || 'Compte connecté')}</h3>
    <p>Synchronisation manuelle. Relis le compte avant de remplacer une sauvegarde.</p>
    <button class="ghost" data-account="logout">Se déconnecter</button>`;
  return `
    <h3>Connexion par e-mail</h3>
    <form data-account-form="email">
      <label>Adresse e-mail<input name="email" type="email" value="${html(email)}" required autocomplete="email"></label>
      <button class="primary">Recevoir un lien de connexion</button>
      <small>Un premier envoi crée ton compte. Ouvre le lien sur ce navigateur.</small>
    </form>
    ${email ? `<form data-account-form="otp">
      <label>Si l’e-mail contient un code, saisis-le ici<input name="otp" inputmode="numeric" pattern="[0-9]{6,10}" autocomplete="one-time-code" required></label>
      <button class="ghost">Valider le code</button></form>` : ''}
    ${!managedConfig() ? '<button class="text-btn" data-account="forget">Retirer ce projet de l’appareil</button>' : ''}`;
}

function renderVault() {
  if (!key) return `
    <p>Crée une clé une seule fois. Conserve-la dans ton gestionnaire de mots de passe, séparément de la sauvegarde. Sans cette clé, personne ne peut restaurer tes profils.</p>
    <button class="primary" data-account="generate">${icon('Plus')}Créer une clé</button>
    <form class="unlock-form" data-account-form="unlock">
      <label>J’ai déjà une clé<input required name="key" type="password" placeholder="ciei-…" spellcheck="false" autocomplete="off"></label>
      <button class="ghost">Utiliser ma clé</button>
    </form>`;
  return `
    <label>Clé de sauvegarde
      <input id="vaultKey" type="password" readonly autocomplete="off" spellcheck="false" value="${html(key)}">
    </label>
    <div class="actions">
      <button class="text-btn" data-account="reveal">Afficher</button>
      <button class="text-btn" data-account="copy">Copier la clé</button>
      <button class="text-btn" data-account="lock">${icon('LockKeyhole',16)}Fermer le coffre</button>
    </div>
    <p>Garde cette clé à part. Elle est oubliée à la fermeture du coffre ou au rechargement de la page.</p>
    ${cloudUser() ? `<h3>Mon compte</h3>
      <div class="actions">
        <button class="primary" data-account="read">Lire le compte</button>
        <button class="ghost" data-account="save">${revision ? 'Mettre à jour la sauvegarde' : 'Sauvegarder sur mon compte'}</button>
        ${revision ? '<button class="text-btn danger-action" data-account="delete">Supprimer la copie distante</button>' : ''}
      </div>` : ''}
    <h3>Fichier chiffré</h3>
    <div class="actions">
      <button class="ghost" data-account="download">${icon('Download')}Télécharger</button>
      <button class="ghost" data-account="file">${icon('FileUp')}Ouvrir un fichier</button>
      <input type="file" id="vaultFile" hidden accept="application/json,.json">
    </div>
    ${incoming ? `<div class="restore-card">
      <h3>${html(incoming.profiles.map(p => p.name).join(' · '))}</h3>
      <p>Sauvegarde du ${new Date(incoming.updatedAt).toLocaleString('fr-FR')}. La restauration remplace les profils et objectifs de cet appareil. Tes scans et restaurants restent ici.</p>
      <div class="actions"><button class="primary" data-account="restore">Remplacer mes profils</button>
        <button class="ghost" data-account="discard">Annuler</button></div>
    </div>` : ''}`;
}

export function renderAccount() {
  return `<h2 id="profile-panel-title">Compte et sauvegardes</h2>
    <p class="muted">Les profils et objectifs sont chiffrés sur cet appareil avant tout transfert depuis le coffre. Les données utilisées dans l’app restent en clair sur cet appareil.</p>
    <fieldset class="vault-grid" ${busy ? 'disabled' : ''}>
      <section>
        <strong class="account-label">${icon('Cloud')} ${cloudConfigured() ? html(cloudHost()) : 'Mode local'}</strong>
        ${renderSession()}
      </section>
      <section>
        <strong class="account-label">${icon('LockKeyhole')} Coffre ${key ? 'ouvert' : 'fermé'}</strong>
        ${renderVault()}
      </section>
    </fieldset>
    <p role="status" class="${failed ? 'error' : 'muted'}">${busy ? 'Opération en cours…' : html(message)}</p>`;
}

function download(packet: unknown) {
  const file = new Blob([JSON.stringify(packet)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = 'can-i-eat-it-' + new Date().toISOString().slice(0, 10) + '.ciei.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export function initAccount(root: HTMLElement, render: () => void, snapshot: () => VaultSnapshot, restore: (value: VaultSnapshot) => void) {
  function report(text: string, error = false) {
    failed = error;
    message = text;
    if (location.hash === '#/profile/account') {
      render();
      if (text) announce(text);
    }
  }

  initSession(() => {
    lock();
    email = '';
    message = '';
    if (location.hash.startsWith('#/community') || location.hash === '#/profile/account') render();
  }).catch(() => report('Connexion impossible. Vérifie le réseau ou redemande un lien sur cet appareil.', true));

  async function act(action: string, form?: FormData, file?: File): Promise<string> {
    const field = (name: string) => String(form?.get(name) || '').trim();
    if (action === 'configure') setConnection(field('url'), field('publishable'));
    if (action === 'forget') setConnection();
    if (action === 'email') {
      const address = field('email');
      const { error } = await (await cloudClient()).auth.signInWithOtp({
        email: address, options: { emailRedirectTo: location.origin + '/' },
      });
      if (error) throw new Error('Envoi impossible. Vérifie l’adresse et la configuration du projet, puis réessaie dans une minute.');
      email = address;
      return 'Consulte ta messagerie pour terminer la connexion.';
    }
    if (action === 'otp') {
      const { error } = await (await cloudClient()).auth.verifyOtp({ email, token: field('otp'), type: 'email' });
      if (error) throw new Error('Code invalide ou expiré.');
      return 'Compte connecté.';
    }
    if (action === 'logout') {
      lock();
      const { error } = await (await cloudClient()).auth.signOut({scope:'local'});
      if (error) throw new Error('Déconnexion incomplète. Vérifie ta connexion.');
      return 'Compte déconnecté de cet appareil.';
    }
    if (action === 'lock') { lock(); return 'Clé oubliée.'; }
    if (action === 'generate' || action === 'unlock') {
      const candidate = action === 'generate' ? newVaultCode() : field('key');
      await deriveVaultKeys(candidate);
      key = candidate;
      return action === 'generate' ? 'Clé créée. Pense à la conserver.' : 'Clé prête. Ouvre la sauvegarde pour la vérifier.';
    }
    if (!key) return '';
    if (action === 'copy') {
      try { await navigator.clipboard.writeText(key); }
      catch { throw new Error('Affiche la clé et copie-la manuellement.'); }
      return 'Clé copiée. Range-la dans un endroit sûr.';
    }
    if (action === 'discard') incoming = undefined;
    if (action === 'restore' && incoming && window.confirm('Remplacer tous les profils et objectifs de cet appareil par la sauvegarde ?')) {
      restore(incoming);
      incoming = undefined;
      return 'Profils restaurés. Vérifie tes allergies avant de commander.';
    }
    const start = generation;
    const keys = await deriveVaultKeys(key);
    if (start !== generation) return '';
    if (action === 'download' || action === 'save') {
      if (action === 'save' && revision && !window.confirm('Remplacer la sauvegarde distante par les profils de cet appareil ?')) return '';
      const packet = await encryptProfiles(keys, snapshot());
      if (start !== generation) return '';
      if (action === 'download') {
        download(packet);
        return 'Téléchargement de la sauvegarde chiffrée lancé.';
      }
      const next = await writeRemoteVault(packet, revision);
      if (start !== generation) return '';
      revision = next;
      incoming = undefined;
      return 'Profils sauvegardés dans ton compte.';
    }
    if (action === 'read' || file) {
      incoming = undefined;
      if (file && file.size > 710000) throw new Error('Fichier trop volumineux.');
      const remote = file ? null : await readRemoteVault();
      const packet = file ? JSON.parse(await file.text()) : remote?.packet;
      const decoded = await decryptProfiles(keys, packet);
      if (start !== generation) return '';
      incoming = decoded;
      if (remote) revision = remote.revision;
      return 'Sauvegarde vérifiée. Aucune modification appliquée.';
    }
    if (action === 'delete' && revision && window.confirm('Supprimer définitivement la sauvegarde distante ? Les profils locaux seront conservés.')) {
      await deleteRemoteVault(revision);
      revision = undefined;
      incoming = undefined;
      return 'Sauvegarde distante supprimée.';
    }
    return '';
  }

  async function run(action: string, form?: FormData, file?: File) {
    if (busy) return;
    busy = true;
    const grid = root.querySelector<HTMLFieldSetElement>('.vault-grid');
    if (grid) grid.disabled = true;
    try {
      const text = await act(action, form, file);
      busy = false;
      report(text);
    } catch (error) {
      busy = false;
      report(error instanceof SyntaxError ? 'Fichier illisible.' :
        error instanceof Error && error.constructor === Error ? error.message : 'Opération impossible. Vérifie le fichier ou ta connexion.', true);
    }
  }
  root.addEventListener('submit', event => {
    const form = event.target as HTMLFormElement;
    if (!form.dataset.accountForm) return;
    event.preventDefault();
    void run(form.dataset.accountForm, new FormData(form));
  });
  root.addEventListener('click', event => {
    const button = (event.target as Element).closest<HTMLButtonElement>('[data-account]');
    const action = button?.dataset.account;
    if (!button || !action || busy) return;
    if (action === 'file') return root.querySelector<HTMLInputElement>('#vaultFile')?.click();
    if (action === 'reveal') {
      const input = root.querySelector<HTMLInputElement>('#vaultKey')!;
      input.type = input.type === 'text' ? 'password' : 'text';
      button.textContent = input.type === 'text' ? 'Masquer' : 'Afficher';
      return;
    }
    void run(action);
  });
  root.addEventListener('change', event => {
    const input = event.target as HTMLInputElement;
    if (input.id === 'vaultFile' && input.files?.[0]) void run('open', undefined, input.files[0]);
  });
}
