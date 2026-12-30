import './communityCloud.css';
import { cloudConfigured, cloudClient, cloudUser } from './engine/supabase';
import { buildPublicDatabaseExport, publicContribution } from './engine/community';
import { INGREDIENTS } from './data/ingredients';
import { normalizeText } from './engine/text';
import type { PublicDatabaseExport, PublicDishContribution } from './types';

const TABLE = 'ciei_dishes';
const COLUMNS = 'id,dish_name,restaurant_name,restaurant_city,ingredient_ids,status,created_at';
const ingredientLabels = new Map(INGREDIENTS.map(item => [item.id, item.names[0]]));
const escape = (value: string | number) => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]!));
export interface CloudDishPayload {
  dish_name: string;
  restaurant_name: string | null;
  restaurant_city: string | null;
  ingredient_ids: string[];
}
interface Preview { id: string; dish: string; restaurant: string; city: string; ingredientIds: string[] }
const state = {
  identity: '', revision: 0, busy: false, error: '', message: '', publicCount: null as number | null,
  preview: null as Preview | null, moderation: [] as PublicDishContribution[], moderationLoaded: false,
};
let active: AbortController | null = null;
const listeners = new WeakMap<HTMLElement, AbortController>();
const identity = () => {
  const user = cloudUser();
  return user ? `${user.id}:${user.app_metadata?.ciei_moderator === true ? 'moderator' : 'member'}` : 'anonymous';
};
const moderator = () => cloudUser()?.app_metadata?.ciei_moderator === true;

function syncIdentity(): void {
  const next = identity();
  if (state.identity === next) return;
  active?.abort(); active = null;
  state.identity = next; state.revision++; state.busy = false; state.error = ''; state.message = '';
  state.preview = null; state.moderation = []; state.moderationLoaded = false; state.publicCount = null;
}

function publicText(value: string, maximum: number): string {
  const text = value.trim().replace(/\s+/g, ' ');
  if (text.length > maximum) throw new Error(`Texte trop long : ${maximum} caractères maximum.`);
  if (/[\u0000-\u001f\u007f]/.test(value) || /[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(text)
    || /(?:\+\d[\d\s().-]{7,}\d|(?:0[1-9])(?:[ .-]?\d{2}){4})/.test(text)
    || /https?:\/\//i.test(text)) throw new Error('Retire les coordonnées personnelles et les liens des champs publics.');
  return text;
}

export function cloudDishPayload(item: PublicDishContribution, edited?: Pick<Preview, 'dish' | 'restaurant' | 'city'>): CloudDishPayload {
  const clean = publicContribution(item);
  const dish = publicText(edited?.dish ?? clean.dishName, 180);
  const restaurant = publicText(edited?.restaurant ?? clean.restaurantName ?? '', 180);
  const city = publicText(edited?.city ?? clean.restaurantCity ?? '', 120);
  if (dish.length < 2) throw new Error('Le nom du plat doit contenir au moins deux caractères.');
  if (clean.ingredientIds.length > 100) throw new Error('Une contribution peut contenir jusqu’à 100 ingrédients.');
  if (!clean.ingredientIds.length) throw new Error('Ajoute au moins un ingrédient reconnu avant de proposer ce plat.');
  return { dish_name: dish, restaurant_name: restaurant || null, restaurant_city: city || null, ingredient_ids: [...clean.ingredientIds] };
}

export function cloudRowToContribution(value: unknown): PublicDishContribution | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  if (typeof row.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(row.id)
    || typeof row.dish_name !== 'string' || !row.dish_name.trim() || row.dish_name.length > 180
    || !['pending_review', 'community_verified', 'rejected'].includes(String(row.status)) || !Array.isArray(row.ingredient_ids)) return null;
  const ids = row.ingredient_ids.filter((id): id is string => typeof id === 'string' && ingredientLabels.has(id));
  if (!ids.length) return null;
  const createdAt = typeof row.created_at === 'string' && Number.isFinite(Date.parse(row.created_at)) ? row.created_at : new Date().toISOString();
  return publicContribution({
    id: row.id, kind: 'dish-correction', status: row.status as PublicDishContribution['status'],
    dishName: row.dish_name.trim(), normalizedDishName: normalizeText(row.dish_name), aliases: [],
    restaurantName: typeof row.restaurant_name === 'string' ? row.restaurant_name.slice(0, 180) : undefined,
    restaurantCity: typeof row.restaurant_city === 'string' ? row.restaurant_city.slice(0, 120) : undefined,
    ingredientIds: ids, createdAt, updatedAt: createdAt, allergenTags: [], dietaryTags: [],
    sourceType: 'user-correction', trustScore: row.status === 'community_verified' ? 65 : 35, appVersion: '1.2.0',
  });
}

function ingredientList(ids: string[]): string {
  return ids.map(id => `<span>${escape(ingredientLabels.get(id) || id)}</span>`).join('');
}

function renderPreview(): string {
  const preview = state.preview;
  if (!preview) return '';
  return `<dialog class="cloud-share-dialog" id="cloud-share-dialog" aria-labelledby="cloud-share-title"><form data-cloudcom-form="send"><div class="cloud-share-heading"><div><p class="eyebrow">AVANT D’ENVOYER</p><h2 id="cloud-share-title">Une fiche publique, rien de personnel.</h2></div><button type="button" class="icon-btn" data-cloudcom-action="close-preview" aria-label="Fermer la proposition" ${state.busy ? 'disabled' : ''}>×</button></div><p>Vérifie les quatre informations qui seront envoyées. Le plat restera privé aux modérateurs jusqu’à validation, puis pourra être consulté par tout le monde.</p><label class="field"><span>Nom du plat</span><input id="cloudcom-dish" value="${escape(preview.dish)}" minlength="2" maxlength="180" required ${state.busy ? 'disabled' : ''}/></label><div class="cloud-share-place"><label class="field"><span>Restaurant <small>(facultatif)</small></span><input id="cloudcom-restaurant" value="${escape(preview.restaurant)}" maxlength="180" ${state.busy ? 'disabled' : ''}/></label><label class="field"><span>Ville <small>(facultatif)</small></span><input id="cloudcom-city" value="${escape(preview.city)}" maxlength="120" ${state.busy ? 'disabled' : ''}/></label></div><div class="cloud-share-ingredients"><strong>Ingrédients du plat</strong><div>${ingredientList(preview.ingredientIds)}</div></div><p class="cloud-share-private">Aucun profil, allergie personnelle, historique, note, adresse précise ou identité de compte n’est ajouté à cette fiche.</p><label class="cloud-share-confirm"><input id="cloudcom-confirm" type="checkbox" required ${state.busy ? 'disabled' : ''}/><span>J’accepte de rendre ces informations publiques après modération et je confirme qu’elles ne contiennent aucune donnée personnelle.</span></label>${state.error ? `<p class="cloudcom-error" role="alert">${escape(state.error)}</p>` : ''}<div class="cloud-share-footer"><button type="button" class="ghost" data-cloudcom-action="close-preview" ${state.busy ? 'disabled' : ''}>Annuler</button><button type="submit" class="primary" ${state.busy ? 'disabled' : ''}>${state.busy ? 'Envoi en cours…' : 'Envoyer pour validation'}</button></div></form></dialog>`;
}

export function renderCloudSend(item: PublicDishContribution): string {
  syncIdentity();
  if (!cloudConfigured() || !cloudUser()) return '<a class="text-btn cloudcom-account-link" href="#/profile/account">Se connecter pour proposer ce plat ↗</a>';
  if (item.status === 'pending_review') return '<span class="cloudcom-pending">En attente de modération</span>';
  if (item.status !== 'queued') return '';
  return `<button type="button" class="ghost cloudcom-propose" data-cloudcom-action="preview" data-cloudcom-id="${escape(item.id)}" ${state.busy ? 'disabled' : ''}>Proposer à la communauté ↗</button>`;
}

export function renderCommunityCloud(): string {
  syncIdentity();
  const configured = cloudConfigured();
  const user = cloudUser();
  return `<section class="community-cloud" aria-labelledby="community-cloud-title"><div class="community-cloud__intro"><div><p class="eyebrow">LE SAVOIR SE PARTAGE</p><h2 id="community-cloud-title">Des plats mieux documentés, ensemble.</h2><p>Des compositions relues par la communauté. Un point de départ à confirmer auprès du restaurant.</p></div><span class="cloudcom-source">Base publique</span></div>${!configured ? '<div class="cloudcom-setup"><p>La connexion à la communauté n’est pas encore configurée.</p><a class="text-btn" href="#/profile/account">Configurer depuis le compte →</a></div>' : `<div class="community-cloud__fetch"><div><h3>Les dernières fiches validées</h3><p>Charge jusqu’à 300 fiches publiques sur cet appareil. Aucune contribution locale n’est envoyée par cette action.</p></div><button type="button" class="primary" data-cloudcom-action="fetch-public" ${state.busy ? 'disabled' : ''}>${state.busy && !state.preview ? 'Chargement…' : 'Charger la base publique'}</button></div>${!user ? '<p class="cloudcom-signin">La consultation est ouverte à tous. <a href="#/profile/account">Connecte-toi</a> pour proposer un plat.</p>' : ''}${state.publicCount !== null ? `<p class="cloudcom-count">${state.publicCount} fiche(s) validée(s) chargée(s). Retrouve-les dans la base publique ci-dessous.</p>` : ''}${moderator() ? `<details class="cloudcom-moderation" ${state.moderationLoaded ? 'open' : ''}><summary>Espace de modération</summary><div class="cloudcom-moderation__head"><p>Rôle modérateur confirmé par le service. Seules les compositions peuvent être approuvées ou rejetées.</p><button type="button" class="ghost" data-cloudcom-action="fetch-moderation" ${state.busy ? 'disabled' : ''}>Charger les propositions</button></div>${state.moderationLoaded && !state.moderation.length ? '<p class="cloudcom-empty">Aucune proposition à relire.</p>' : ''}<div class="cloudcom-moderation__list">${state.moderation.map(item => `<article class="cloudcom-review"><div><h3>${escape(item.dishName)}</h3><p>${escape([item.restaurantName, item.restaurantCity].filter(Boolean).join(' · ') || 'Restaurant non précisé')}</p></div><div class="cloud-share-ingredients"><div>${ingredientList(item.ingredientIds)}</div></div><div class="cloudcom-review__actions"><button type="button" class="ghost" data-cloudcom-action="reject" data-cloudcom-id="${escape(item.id)}" ${state.busy ? 'disabled' : ''}>Rejeter</button><button type="button" class="primary" data-cloudcom-action="approve" data-cloudcom-id="${escape(item.id)}" ${state.busy ? 'disabled' : ''}>Valider la composition</button></div></article>`).join('')}</div></details>` : ''}`}
    <p class="cloudcom-status" role="status" aria-live="polite">${escape(state.message)}</p>${state.error && !state.preview ? `<p class="cloudcom-error" role="alert">${escape(state.error)}</p>` : ''}<p class="cloudcom-boundary">Une validation communautaire confirme la qualité de la fiche. Elle ne garantit pas l’absence d’allergène ou de contamination croisée.</p>${renderPreview()}</section>`;
}

export function mountCloudPreview(root: HTMLElement, render: () => void) {
  const dialog = root.querySelector<HTMLDialogElement>('#cloud-share-dialog');
  if (state.preview && dialog && !dialog.open) { dialog.showModal(); }
  dialog?.addEventListener('cancel', event => {
    event.preventDefault(); if (!state.busy) { state.preview = null; state.error = ''; render(); }
  });
}

export function initCommunityCloud(root: HTMLElement, render: () => void, queue: () => PublicDishContribution[], markPending: (item: PublicDishContribution) => void, storePublic: (value: PublicDatabaseExport) => void): void {
  syncIdentity();
  listeners.get(root)?.abort();
  const controller = new AbortController(); listeners.set(root, controller);
  const signal = controller.signal;
  const operate = async (task: (signal: AbortSignal, current: () => boolean) => Promise<void>) => {
    syncIdentity(); if (state.busy || !cloudConfigured()) return;
    const revision = state.revision; const owner = state.identity;
    const operation = new AbortController(); active = operation;
    const timeout = setTimeout(() => operation.abort(), 25000);
    state.busy = true; state.error = ''; state.message = ''; render();
    const current = () => state.revision === revision && identity() === owner;
    try { await task(operation.signal, current); }
    catch { if (current()) state.error = 'Le service communautaire est indisponible ou cette action n’est pas autorisée. Réessaie plus tard.'; }
    finally { clearTimeout(timeout); if (current()) { state.busy = false; active = null; render(); } }
  };
  root.addEventListener('input', event => {
    const input = event.target as HTMLInputElement;
    if (!state.preview) return;
    if (input.id === 'cloudcom-dish') state.preview.dish = input.value;
    if (input.id === 'cloudcom-restaurant') state.preview.restaurant = input.value;
    if (input.id === 'cloudcom-city') state.preview.city = input.value;
  }, { signal });
  root.addEventListener('submit', event => {
    const form = event.target as HTMLFormElement;
    if (form.dataset.cloudcomForm !== 'send') return;
    event.preventDefault();
    const preview = state.preview;
    if (!preview || !form.querySelector<HTMLInputElement>('#cloudcom-confirm')?.checked || !cloudUser()) return;
    const original = queue().find(item => item.id === preview.id && item.status === 'queued');
    if (!original) { state.error = 'Cette proposition n’est plus disponible dans la file locale.'; render(); return; }
    let payload: CloudDishPayload;
    try { payload = cloudDishPayload({ ...original, ingredientIds: preview.ingredientIds }, preview); }
    catch (error) { state.error = error instanceof Error ? error.message : 'Vérifie les champs publics.'; render(); return; }
    void operate(async (requestSignal, current) => {
      const client = await cloudClient(); if (!current() || !cloudUser()) return;
      // INSERT has no SELECT/returning: pending rows are deliberately unreadable to contributors.
      const { error } = await client.from(TABLE).insert(payload).abortSignal(requestSignal);
      if (error) throw error;
      if (!current()) return;
      markPending(publicContribution({ ...original, dishName: payload.dish_name, restaurantName: payload.restaurant_name || undefined, restaurantCity: payload.restaurant_city || undefined, ingredientIds: payload.ingredient_ids, status: 'pending_review', updatedAt: new Date().toISOString() }));
      state.preview = null; state.message = 'Proposition envoyée. Elle sera visible dans la base publique après validation.';
    });
  }, { signal });
  root.addEventListener('click', event => {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-cloudcom-action]') : null;
    if (!target || !root.contains(target)) return;
    syncIdentity(); const action = target.dataset.cloudcomAction;
    if (action === 'close-preview' && !state.busy) { state.preview = null; state.error = ''; render(); return; }
    if (action === 'preview' && cloudConfigured() && cloudUser() && !state.busy) {
      const item = queue().find(item => item.id === target.dataset.cloudcomId && item.status === 'queued');
      if (!item) return;
      const clean = publicContribution(item);
      state.preview = { id: item.id, dish: clean.dishName, restaurant: clean.restaurantName || '', city: clean.restaurantCity || '', ingredientIds: clean.ingredientIds };
      state.error = ''; state.message = ''; render(); return;
    }
    if (action === 'fetch-public') void operate(async (requestSignal, current) => {
      const client = await cloudClient(); if (!current()) return;
      const { data, error } = await client.from(TABLE).select(COLUMNS).eq('status', 'community_verified').order('created_at', { ascending: false }).limit(300).abortSignal(requestSignal);
      if (error) throw error;
      if (!current()) return;
      const dishes = (data || []).map(cloudRowToContribution).filter((item): item is PublicDishContribution => item !== null && item.status === 'community_verified');
      storePublic(buildPublicDatabaseExport(dishes)); state.publicCount = dishes.length; state.message = 'Fiches publiques chargées sur cet appareil.';
    });
    if (action === 'fetch-moderation' && moderator()) void operate(async (requestSignal, current) => {
      const client = await cloudClient(); if (!current() || !moderator()) return;
      const { data, error } = await client.from(TABLE).select(COLUMNS).eq('status', 'pending_review').order('created_at', { ascending: true }).limit(100).abortSignal(requestSignal);
      if (error) throw error;
      if (!current() || !moderator()) return;
      state.moderation = (data || []).map(cloudRowToContribution).filter((item): item is PublicDishContribution => item !== null && item.status === 'pending_review');
      state.moderationLoaded = true; state.message = `${state.moderation.length} proposition(s) à relire.`;
    });
    if ((action === 'approve' || action === 'reject') && moderator()) {
      const item = state.moderation.find(item => item.id === target.dataset.cloudcomId);
      if (!item) return;
      void operate(async (requestSignal, current) => {
        const client = await cloudClient(); if (!current() || !moderator()) return;
        const status = action === 'approve' ? 'community_verified' : 'rejected';
        const { error, count } = await client.from(TABLE).update({ status }, { count: 'exact' }).eq('id', item.id).eq('status', 'pending_review').abortSignal(requestSignal);
        if (error) throw error;
        if (!current() || !moderator()) return;
        state.moderation = state.moderation.filter(row => row.id !== item.id);
        state.message = count !== 1 ? 'Cette proposition a peut-être déjà été traitée. Recharge la file pour vérifier son statut.'
          : action === 'approve' ? 'Composition validée et rendue publique.' : 'Proposition rejetée.';
      });
    }
  }, { signal });
}
