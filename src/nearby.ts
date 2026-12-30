import './nearby.css';
import type { RestaurantMemory, UserProfile } from './types';
import { normalizeText } from './engine/text';
import { NEARBY_DIETS, directionsUrl, fetchNearbyRestaurants, filterNearbyRestaurants, formatDistance, parseOverpassRestaurants, searchNearbyPlaces, validCoordinates } from './engine/nearby';
import type { Coordinates, NearbyDiet, NearbyPlace, NearbyRestaurant } from './engine/nearby';
import { buildNearbyKnownSummary, matchesNearbyRestaurant } from './engine/nearbyKnown';
import type { NearbyKnownOptions, NearbyKnownSummary } from './engine/nearbyKnown';

const CACHE_KEY = 'can-i-eat-it:nearby:v1';
const state = {
  origin: null as Coordinates | null, label: '', items: [] as NearbyRestaurant[], raw: null as unknown,
  radius: 2000, fetchedRadius: 0, diet: 'all' as NearbyDiet | 'all', includeUnknown: true,
  busy: false, error: '', message: '', fetchedAt: '', fromCache: false, selected: '',
  query: '', lat: '', lon: '', places: [] as NearbyPlace[], saved: [] as RestaurantMemory[], limit: 30, knownMinimum: 0, openMenu: '',
};
let knownSummaries = new Map<string, NearbyKnownSummary>();
let request: AbortController | null = null;
let sequence = 0;
const listeners = new WeakMap<HTMLElement, AbortController>();
const escape = (value: string | number) => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]!));
const locationIcon = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/></svg>';
const pinIcon = '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>';

interface Snapshot { version: 1; origin: Coordinates; label: string; radius: number; raw: unknown; savedAt: string }
function readSnapshot(): Snapshot | null {
  try {
    const snapshot = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null') as Snapshot | null;
    return snapshot?.version === 1 && snapshot.origin && validCoordinates(snapshot.origin)
      && typeof snapshot.label === 'string' && typeof snapshot.savedAt === 'string'
      && Number.isFinite(snapshot.radius) && snapshot.radius >= 100 && snapshot.radius <= 10000
      && Array.isArray((snapshot.raw as { elements?: unknown })?.elements) ? snapshot : null;
  } catch { return null; }
}

function evidenceLabel(item: NearbyRestaurant): string {
  if (state.diet !== 'all') {
    const label = NEARBY_DIETS[state.diet];
    return item.diets[state.diet] === 'supported' ? `${label} indiqué`
      : item.diets[state.diet] === 'unsupported' ? `${label} : non proposé` : `${label} : à confirmer`;
  }
  const positives = Object.entries(item.diets).filter(([, value]) => value === 'supported').map(([diet]) => NEARBY_DIETS[diet as NearbyDiet]);
  if (positives.length) return positives.join(' · ');
  const negatives = Object.entries(item.diets).filter(([, value]) => value === 'unsupported').map(([diet]) => NEARBY_DIETS[diet as NearbyDiet]);
  return negatives.length ? `${negatives.join(', ')} : non proposé` : 'Régimes non renseignés';
}

function isSaved(item: NearbyRestaurant): boolean {
  return state.saved.some(saved => matchesNearbyRestaurant(item, saved));
}

function renderKnownDishes(item: NearbyRestaurant): string {
  const known = knownSummaries.get(item.id);
  if (!known?.total) return '<div class="nearby-known nearby-known--unknown"><strong>Composition inconnue</strong><p>Adresse cartographique uniquement. Les allergies et tes règles personnelles ne peuvent pas être évaluées sans menu.</p></div>';
  const labels = { safe: 'Sans conflit détecté', caution: 'À confirmer', blocked: 'Conflit détecté', unknown: 'Inconnu' };
  const confidence = { confirmed: 'confirmée', probable: 'probable', estimated: 'estimée', unknown: 'inconnue' };
  return `<section class="nearby-known" aria-label="Compatibilité des plats connus"><div class="nearby-known__heading"><strong>${known.compatibleCount} / ${known.total} plat(s) sans conflit détecté</strong>${known.score !== null ? `<span title="Moyenne des scores des plats connus, pour les profils transmis">${known.score}/100</span>` : ''}</div><p>${known.profileCount ? `Analyse locale pour ${known.profileCount} profil(s), allergies incluses. ${known.blockedCount} plat(s) avec conflit détecté.` : 'Choisis un profil pour évaluer ces compositions.'} Ce score porte sur les plats connus, pas sur la sécurité du restaurant.</p>${known.bestChoices.length ? `<ul>${known.bestChoices.map(choice => `<li><div><strong>${escape(choice.menuItem.rawName)}</strong><small>${escape(labels[choice.status])} · composition ${confidence[choice.confidence]}</small></div><span class="nearby-evidence nearby-evidence--${choice.status === 'safe' ? 'supported' : 'unknown'}">${choice.score}/100</span></li>`).join('')}</ul>` : ''}<p class="nearby-known__caution">Confirme les ingrédients actuels et les contaminations croisées sur place.</p><button type="button" class="text-btn" data-nearby-action="known-menu" data-nearby-id="${escape(item.id)}">Voir le menu connu →</button>${state.openMenu === item.id ? `<pre class="nearby-known-menu">${escape(known.menuText)}</pre>` : ''}</section>`;
}

function renderRestaurant(item: NearbyRestaurant, index: number): string {
  const evidence = state.diet === 'all' ? Object.values(item.diets).includes('supported') ? 'supported' : 'unknown' : item.diets[state.diet];
  return `<article class="nearby-result ${state.selected === item.id ? 'nearby-result--selected' : ''}" id="nearby-${item.id.replace('/', '-')}" tabindex="-1" aria-label="${escape(item.name)}, ${escape(formatDistance(item.distanceMeters))}">
    <div class="nearby-result__top"><span class="nearby-number" aria-hidden="true">${index + 1}</span><div><h3>${escape(item.name)}</h3><p>${escape(item.cuisine.join(' · ') || 'Cuisine non renseignée')}</p></div><strong class="nearby-distance">${escape(formatDistance(item.distanceMeters))}<small>à vol d’oiseau</small></strong></div>
    <p class="nearby-address">${pinIcon}<span>${escape(item.address || 'Adresse détaillée non renseignée')}</span></p>
    <span class="nearby-evidence nearby-evidence--${evidence}">${escape(evidenceLabel(item))}</span>
    ${renderKnownDishes(item)}
    ${item.openingHours ? `<details class="nearby-hours"><summary>Horaires indiqués</summary><p>${escape(item.openingHours)}</p><small>Les jours fériés et changements récents peuvent manquer.</small></details>` : ''}
    <div class="nearby-result__actions"><a class="nearby-directions" href="${escape(directionsUrl(item))}" target="_blank" rel="noopener noreferrer">Itinéraire <span aria-hidden="true">↗</span><span class="nearby-sr"> sur OpenStreetMap, nouvel onglet</span></a>${item.website ? `<a href="${escape(item.website)}" target="_blank" rel="noopener noreferrer">Site<span class="nearby-sr"> de ${escape(item.name)}, nouvel onglet</span></a>` : ''}<button type="button" class="nearby-save" data-nearby-action="save-address" data-nearby-id="${escape(item.id)}" ${isSaved(item) ? 'disabled' : ''}>${isSaved(item) ? '✓ Enregistré' : '+ Enregistrer'}</button></div>
  </article>`;
}

function renderRadar(items: NearbyRestaurant[]): string {
  const origin = state.origin!;
  const shown = items.slice(0, 30);
  const radius = Math.max(100, Math.ceil((shown.at(-1)?.distanceMeters || state.radius) / 50) * 50);
  const markers = shown.map((item, index) => {
    const lonDelta = ((item.lon - origin.lon + 540) % 360) - 180;
    const x = 50 + lonDelta * 111195 * Math.cos(origin.lat * Math.PI / 180) / radius * 42;
    const y = 50 - (item.lat - origin.lat) * 111195 / radius * 42;
    return `<button type="button" class="nearby-marker ${state.selected === item.id ? 'nearby-marker--selected' : ''}" style="left:${Math.max(6, Math.min(94, x)).toFixed(2)}%;top:${Math.max(6, Math.min(94, y)).toFixed(2)}%" data-nearby-action="select" data-nearby-id="${escape(item.id)}" aria-label="Afficher ${escape(item.name)}, ${escape(formatDistance(item.distanceMeters))}" aria-pressed="${state.selected === item.id}"><span>${index + 1}</span></button>`;
  }).join('');
  return `<aside class="nearby-map-panel"><div class="nearby-map-title"><h3>Autour de toi</h3><span>${escape(formatDistance(radius))}</span></div><div class="nearby-radar" role="group" aria-label="Radar des ${Math.min(items.length, 30)} adresses les plus proches. Nord en haut. Les numéros correspondent à la liste."><svg viewBox="0 0 300 300" aria-hidden="true"><circle cx="150" cy="150" r="125"/><circle cx="150" cy="150" r="83"/><circle cx="150" cy="150" r="42"/><path d="M150 12v276M12 150h276"/></svg><span class="nearby-north" aria-hidden="true">N</span><span class="nearby-center" aria-label="Centre de la recherche"></span>${markers}</div><p class="nearby-map-caption">Distances à vol d’oiseau. Touche un numéro pour retrouver son adresse.</p><div class="nearby-attribution">Données © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> · Radar sans fond de carte</div><div class="nearby-map-note"><strong>À confirmer avec le restaurant</strong><p>Une mention alimentaire ne garantit ni certification ni absence de traces.</p></div></aside>`;
}

export function renderNearby(options: NearbyKnownOptions): string {
  state.saved = options.restaurants;
  const cached = readSnapshot();
  const candidates = filterNearbyRestaurants(state.items, state.radius, state.diet, state.includeUnknown);
  const forAnalysis = state.knownMinimum ? candidates : candidates.slice(0, state.limit);
  knownSummaries = new Map(forAnalysis.map(item => [item.id, buildNearbyKnownSummary(item, options)]));
  const items = candidates.filter(item => (knownSummaries.get(item.id)?.compatibleCount || 0) >= state.knownMinimum);
  const shown = items.slice(0, state.limit);
  const suggestions = new Set<string>(options.profiles.filter(profile => profile.enabled !== false).flatMap(profile => profile.rules));
  if (suggestions.has('low_lactose')) suggestions.add('lactose_free');
  const supported = state.diet === 'all' ? 0 : state.items.filter(item => item.distanceMeters <= state.radius && item.diets[state.diet as NearbyDiet] === 'supported').length;
  const unknown = state.diet === 'all' ? 0 : state.items.filter(item => item.distanceMeters <= state.radius && item.diets[state.diet as NearbyDiet] === 'unknown').length;
  return `<section class="nearby" aria-labelledby="nearby-title">
    <div class="nearby-intro"><div><p class="eyebrow">UNE BONNE ADRESSE, TOUT PRÈS</p><h2 id="nearby-title">On mange où ?</h2><p>Cherche un restaurant par adresse ou à partir de ta position.</p></div></div>
    <div class="nearby-search-panel">
      <div class="nearby-locate"><div class="nearby-locate-icon">${locationIcon}</div><div><h3>Trouver une table à proximité</h3><p>Aucun accès à ta position sans ton accord.</p></div><button type="button" class="primary" data-nearby-action="geolocate" ${state.busy ? 'disabled' : ''}>${locationIcon} Autour de moi</button></div>
      <form class="nearby-search-form" data-nearby-form="city"><label class="nearby-sr" for="nearby-query">Ville ou adresse</label><span aria-hidden="true">${pinIcon}</span><input id="nearby-query" type="search" value="${escape(state.query)}" placeholder="Une ville, une adresse…" autocomplete="off" maxlength="200" required/><button type="submit" ${state.busy ? 'disabled' : ''}>Trouver <span aria-hidden="true">→</span></button></form>
      ${state.places.length ? `<ul class="nearby-places" aria-label="Choisir le point de départ">${state.places.map((place, index) => `<li><button type="button" data-nearby-action="place" data-nearby-index="${index}">${pinIcon}<span>${escape(place.label)}</span><span aria-hidden="true">→</span></button></li>`).join('')}</ul>` : ''}
      <div class="nearby-search-extras"><details><summary>Saisir des coordonnées</summary><form class="nearby-coordinates" data-nearby-form="coordinates"><label>Latitude<input id="nearby-lat" type="number" min="-90" max="90" step="any" value="${escape(state.lat)}" placeholder="48.8566" required/></label><label>Longitude<input id="nearby-lon" type="number" min="-180" max="180" step="any" value="${escape(state.lon)}" placeholder="2.3522" required/></label><button class="ghost" type="submit" ${state.busy ? 'disabled' : ''}>Rechercher ici</button></form></details>${options.restaurants.filter(item => item.address || item.city).length ? `<details><summary>Partir d’une adresse enregistrée</summary><ul class="nearby-saved-places">${options.restaurants.filter(item => item.address || item.city).slice(0, 20).map(item => `<li><button type="button" data-nearby-action="saved-place" data-nearby-id="${escape(item.id)}">${escape(item.name)}<small>${escape([item.address, item.city].filter(Boolean).join(', '))}</small></button></li>`).join('')}</ul></details>` : ''}</div>
      <p class="nearby-privacy">La recherche envoie le lieu saisi à Nominatim et les coordonnées de la zone à Overpass. Ces services OpenStreetMap ne reçoivent ni profil ni allergie. Tu peux conserver la recherche sur cet appareil.</p>
    </div>
    <div class="nearby-filters"><label class="nearby-radius">Dans un rayon de <select id="nearby-radius" aria-label="Rayon de recherche">${[1000, 2000, 5000, 10000].map(radius => `<option value="${radius}" ${radius === state.radius ? 'selected' : ''}>${formatDistance(radius)}</option>`).join('')}</select></label><div class="nearby-diets" role="group" aria-label="Filtrer les indications alimentaires"><button type="button" data-nearby-action="diet" data-nearby-diet="all" aria-pressed="${state.diet === 'all'}">Toutes les adresses</button>${Object.entries(NEARBY_DIETS).map(([diet, label]) => `<button type="button" data-nearby-action="diet" data-nearby-diet="${diet}" aria-pressed="${state.diet === diet}" ${suggestions.has(diet) ? 'title="Présent dans tes préférences"' : ''}>${label}</button>`).join('')}</div></div>
    ${state.diet !== 'all' ? `<div class="nearby-filter-note"><span>Régime indiqué pour ${supported} · ${unknown} à confirmer. Les mentions « non proposé » sont exclues.</span><label><input id="nearby-unknown" type="checkbox" ${state.includeUnknown ? 'checked' : ''}/> Inclure les informations manquantes</label></div>` : ''}
    ${state.diet === 'lactose_free' ? '<p class="nearby-filter-note">Sans lactose ne signifie pas sans lait et ne garantit pas la compatibilité avec une allergie au lait.</p>' : ''}
    <div class="nearby-known-filter"><label for="nearby-known-min">Plats compatibles connus <select id="nearby-known-min">${[0, 1, 2, 3, 5].map(count => `<option value="${count}" ${state.knownMinimum === count ? 'selected' : ''}>${count === 0 ? 'Toutes les adresses' : `Au moins ${count} plat${count > 1 ? 's' : ''}`}</option>`).join('')}</select></label><p>${candidates.filter(item => (knownSummaries.get(item.id)?.compatibleCount || 0) > 0).length} adresse(s) avec au moins un plat sans conflit détecté pour les profils transmis. Les données inconnues ne comptent pas comme compatibles.</p></div>
    <div class="nearby-status" role="status" aria-live="polite">${state.busy ? `<span class="nearby-spinner" aria-hidden="true"></span> ${escape(state.message)} <button type="button" class="text-btn" data-nearby-action="cancel">Annuler</button>` : escape(state.message)}</div>
    ${state.error ? `<div class="nearby-error" role="alert"><strong>La recherche n’a pas abouti.</strong><p>${escape(state.error)}</p><p>Les adresses déjà affichées restent consultables. Tu peux aussi saisir une ville ou des coordonnées.</p>${state.origin ? '<button type="button" class="text-btn" data-nearby-action="refresh">Réessayer →</button>' : ''}</div>` : ''}
    ${state.origin && state.fetchedAt ? `<div class="nearby-results-heading"><div><h3>${items.length} adresse${items.length > 1 ? 's' : ''} à explorer</h3><p>${escape(state.label)} · ${state.fromCache ? 'Copie locale du ' : 'Recherche du '}${escape(new Date(state.fetchedAt).toLocaleString('fr-FR'))}</p></div><div><button type="button" class="text-btn" data-nearby-action="refresh" ${state.busy ? 'disabled' : ''}>Actualiser ↻</button><button type="button" class="text-btn" data-nearby-action="cache" ${state.busy || !state.raw ? 'disabled' : ''}>Garder hors ligne</button></div></div>${state.radius > state.fetchedRadius ? '<p class="nearby-coverage">Le rayon a été élargi. Actualise pour chercher dans toute cette zone.</p>' : ''}<div class="nearby-results-layout"><div><div class="nearby-result-list">${shown.length ? shown.map(renderRestaurant).join('') : `<div class="nearby-empty"><span>${pinIcon}</span><h3>Aucune adresse dans cette sélection.</h3><p>Élargis le rayon puis actualise, ou inclus les informations manquantes. La couverture OpenStreetMap varie selon les lieux.</p></div>`}</div>${shown.length < items.length ? `<button type="button" class="ghost nearby-more" data-nearby-action="more">Voir les ${Math.min(30, items.length - shown.length)} adresses suivantes</button>` : ''}</div>${renderRadar(items)}</div>` : !state.busy ? `<div class="nearby-welcome"><span>${pinIcon}</span><h3>Choisis un point de départ</h3><p>Les restaurants à proximité apparaîtront ici. Sélectionne un régime pour filtrer les résultats.</p></div>` : ''}
    ${cached ? `<div class="nearby-cache"><span>Une recherche a été enregistrée sur cet appareil.</span><button type="button" class="text-btn" data-nearby-action="load-cache">Reprendre hors ligne</button><button type="button" class="text-btn" data-nearby-action="clear-cache">Effacer la copie</button></div>` : ''}
    <p class="nearby-footer">Sources contributives © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>. Distances à vol d’oiseau. Les mentions OSM ne filtrent pas les allergies : seuls les plats connus sont analysés localement avec tes profils. Confirme les ingrédients et contaminations croisées auprès du restaurant.</p>
  </section>`;
}

export function initNearby(root: HTMLElement, rerender: () => void, addRestaurant: (restaurant: RestaurantMemory) => void, openKnownMenu?: (restaurant: RestaurantMemory, menuText: string) => void): void {
  listeners.get(root)?.abort();
  const controller = new AbortController();
  listeners.set(root, controller);
  const signal = controller.signal;
  const cancel = () => { sequence++; request?.abort(); request = null; state.busy = false; };
  const search = async (origin: Coordinates, label: string) => {
    cancel(); const run = sequence; request = new AbortController();
    state.busy = true; state.error = ''; state.message = 'Recherche des adresses OpenStreetMap…'; state.places = [];
    const radius = state.radius; rerender();
    try {
      const raw = await fetchNearbyRestaurants(origin, radius, request.signal);
      if (run !== sequence) return;
      state.origin = origin; state.label = label; state.raw = raw; state.items = parseOverpassRestaurants(raw, origin);
      state.fetchedRadius = radius; state.fetchedAt = new Date().toISOString(); state.fromCache = false; state.limit = 30; state.selected = '';
      state.message = `${state.items.length} adresse${state.items.length > 1 ? 's trouvées' : ' trouvée'}. Aucune sauvegarde automatique.`;
    } catch (error) { if (run === sequence) { state.error = error instanceof Error ? error.message : 'Recherche indisponible.'; state.message = ''; } }
    finally { if (run === sequence) { state.busy = false; rerender(); } }
  };
  const findPlace = async (query: string) => {
    cancel(); const run = sequence; request = new AbortController();
    state.busy = true; state.error = ''; state.message = 'Recherche du lieu…'; state.query = query; state.places = []; rerender();
    try {
      const places = await searchNearbyPlaces(query, request.signal);
      if (run !== sequence) return;
      state.places = places; state.message = places.length ? 'Choisis le point de départ de la recherche.' : 'Lieu introuvable. Précise la ville ou utilise des coordonnées.';
    } catch (error) { if (run === sequence) { state.error = error instanceof Error ? error.message : 'Localisation indisponible.'; state.message = ''; } }
    finally { if (run === sequence) { state.busy = false; rerender(); } }
  };
  root.addEventListener('input', event => {
    const input = event.target as HTMLInputElement;
    if (input.id === 'nearby-query') state.query = input.value;
    if (input.id === 'nearby-lat') state.lat = input.value;
    if (input.id === 'nearby-lon') state.lon = input.value;
  }, { signal });
  root.addEventListener('change', event => {
    const input = event.target as HTMLInputElement;
    if (input.id === 'nearby-radius') { state.radius = Number(input.value); state.limit = 30; rerender(); }
    if (input.id === 'nearby-unknown') { state.includeUnknown = input.checked; state.limit = 30; rerender(); }
    if (input.id === 'nearby-known-min') { state.knownMinimum = Number(input.value); state.limit = 30; rerender(); }
  }, { signal });
  root.addEventListener('submit', event => {
    const form = event.target as HTMLFormElement;
    if (!form.dataset.nearbyForm) return;
    event.preventDefault();
    if (form.dataset.nearbyForm === 'city') void findPlace(state.query);
    if (form.dataset.nearbyForm === 'coordinates') {
      const origin = { lat: Number(state.lat), lon: Number(state.lon) };
      if (!state.lat.trim() || !state.lon.trim() || !validCoordinates(origin)) { state.error = 'Latitude entre −90 et 90, longitude entre −180 et 180 requises.'; rerender(); return; }
      void search(origin, `${origin.lat.toFixed(4)}, ${origin.lon.toFixed(4)}`);
    }
  }, { signal });
  root.addEventListener('click', event => {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-nearby-action]') : null;
    if (!target || !root.contains(target)) return;
    const action = target.dataset.nearbyAction;
    if (action === 'geolocate') {
      cancel(); const run = sequence; state.error = '';
      if (!navigator.geolocation) { state.error = 'La géolocalisation est indisponible. Recherche une ville ou saisis des coordonnées.'; rerender(); return; }
      state.busy = true; state.message = 'En attente de ton accord pour la position…'; rerender();
      navigator.geolocation.getCurrentPosition(position => {
        if (run === sequence) void search({ lat: position.coords.latitude, lon: position.coords.longitude }, 'Autour de ma position');
      }, error => {
        if (run !== sequence) return;
        state.busy = false; state.message = ''; state.error = error.code === 1 ? 'Position non autorisée. Tu peux choisir une ville sans partager ta position.' : 'Position introuvable. Essaie une ville ou des coordonnées.'; rerender();
      }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 });
    }
    if (action === 'cancel') { cancel(); state.message = 'Recherche annulée.'; rerender(); }
    if (action === 'place') { const place = state.places[Number(target.dataset.nearbyIndex)]; if (place) void search(place, place.label); }
    if (action === 'saved-place') { const saved = state.saved.find(item => item.id === target.dataset.nearbyId); if (saved) void findPlace([saved.address, saved.city].filter(Boolean).join(', ')); }
    if (action === 'refresh' && state.origin) void search(state.origin, state.label);
    if (action === 'diet') { const diet = target.dataset.nearbyDiet; if (diet === 'all' || (diet && Object.hasOwn(NEARBY_DIETS, diet))) { state.diet = diet as NearbyDiet | 'all'; state.limit = 30; rerender(); } }
    if (action === 'more') { state.limit += 30; rerender(); }
    if (action === 'known-menu') {
      const known = knownSummaries.get(target.dataset.nearbyId || '');
      if (known?.total) {
        if (openKnownMenu) openKnownMenu(known.restaurant, known.menuText);
        else { state.openMenu = state.openMenu === target.dataset.nearbyId ? '' : target.dataset.nearbyId || ''; rerender(); }
      }
    }
    if (action === 'select') {
      state.selected = target.dataset.nearbyId || ''; rerender();
      const card = root.querySelector<HTMLElement>(`#nearby-${state.selected.replace('/', '-')}`); card?.focus({ preventScroll: true }); card?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    if (action === 'save-address') {
      const item = state.items.find(item => item.id === target.dataset.nearbyId);
      if (item && !isSaved(item)) {
        try {
          addRestaurant({ id: `osm-${item.id.replace('/', '-')}`, name: item.name, normalizedName: normalizeText([item.name, item.address].join(' ')), address: item.address.slice(0, item.city ? -item.city.length : undefined).trim().replace(/,$/, '') || undefined, city: item.city || undefined, updatedAt: new Date().toISOString(), favorite: false, visitCount: 0, notes: `Source OpenStreetMap : ${item.id}. Informations à confirmer sur place.` });
          state.message = `${item.name} ajouté à tes adresses.`;
        } catch { state.error = 'Cette adresse n’a pas pu être enregistrée. Vérifie le stockage disponible sur cet appareil.'; }
        rerender();
      }
    }
    if (action === 'cache' && state.origin && state.raw) {
      try { localStorage.setItem(CACHE_KEY, JSON.stringify({ version: 1, origin: state.origin, label: state.label, radius: state.fetchedRadius, raw: state.raw, savedAt: state.fetchedAt } satisfies Snapshot)); state.message = 'Recherche enregistrée sur cet appareil, avec sa position. Tu peux effacer cette copie à tout moment.'; }
      catch { state.error = 'La copie locale n’a pas pu être enregistrée. Le stockage est indisponible ou plein.'; } rerender();
    }
    if (action === 'load-cache') {
      const cached = readSnapshot(); cancel(); state.error = '';
      if (cached) { state.origin = cached.origin; state.label = cached.label; state.radius = cached.radius; state.fetchedRadius = cached.radius; state.raw = cached.raw; state.items = parseOverpassRestaurants(cached.raw, cached.origin); state.fetchedAt = cached.savedAt; state.fromCache = true; state.limit = 30; state.message = 'Copie locale affichée sans connexion. Ces informations peuvent avoir changé.'; }
      else state.error = 'Cette copie locale est absente ou illisible.'; rerender();
    }
    if (action === 'clear-cache') {
      try { localStorage.removeItem(CACHE_KEY); state.message = 'Copie locale effacée.'; } catch { state.error = 'La copie locale n’a pas pu être effacée.'; } rerender();
    }
  }, { signal });
}
