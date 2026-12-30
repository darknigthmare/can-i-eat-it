import './styles.css';
import { renderNutrition, initNutrition, renderNutritionBadge, renderNutritionSummary, exportGoals, importGoals, renderProfileGoals } from './nutrition';
import { clearGoal } from './engine/nutrition';
import { renderAccount, initAccount } from './account';
import { renderNearby, initNearby } from './nearby';
import { renderCommunityCloud, renderCloudSend, mountCloudPreview, initCommunityCloud } from './communityCloud';
import { showServerCard } from './serverCard';
import { selectionControl, selectionPanel, subtotal } from './selection';
import { examples } from './data/examples';
import { renderReader, renderExamples, renderPreferences, type MenuInput } from './scanner';
import { icon, type IconName, escapeHtml, announce } from './ui';
import { downloadProfiles, importProfiles } from './engine/profileTransfer';
import { EU_MAJOR_ALLERGENS } from './data/ingredients';
import { DEFAULT_PROFILE, RULE_DESCRIPTIONS, RULE_LABELS, STRICTNESS_LABELS } from './data/rules';
import { analyzeMenuForGroup, analyzeMenuItems, sortGroupRowsByRisk, sortResultsByRisk } from './engine/compatibility';
import { takePhoto, showDialog, editPreferences, toggleDiet, severeOptions } from './dialogs';
import { fetchCommunityContributions, fetchLearnedDishes, fetchPublicDatabase, fetchRestaurants, isBackendConfigured, pingBackend, pushCommunityContribution, pushLearnedDish, pushRestaurantMemory, searchRestaurantsRemote, updateContributionStatus } from './engine/backendClient';
import { buildQuestionSheet, downloadScanAsJson } from './engine/export';
import { applyModerationPatch, buildModerationReviews, buildModerationSummary, buildPublicDatabaseExport, contributionIsImportable, contributionToLearnedDish, downloadPublicDatabaseExport, findContributionDuplicateClusters, isContributionShareable, makeContributionFromAnalysis, makeContributionFromLearnedDish, mergeContributionCluster, summarizeContribution } from './engine/community';
import { buildGroupSuggestions, buildOrderPlanText, buildSingleSuggestions } from './engine/recommendations';
import { buildSafeOrderPlanFromRecord } from './engine/safeOrder';
import { answerValueLabel, buildServerAssistant, languageName, type ServerAnswerMap, type ServerAnswerValue, type ServerAssistantLanguage, type ServerAssistantTone, type ServerAssistantUrgency } from './engine/serverAssistant';
import { buildKnownMenuText, buildRestaurantCandidates, buildRestaurantInsight, markRestaurantVisit, searchRestaurantInsights, toggleRestaurantFavorite } from './engine/restaurantIntelligence';
import { getIngredientById, getIngredientRiskLevel, getLearnedDishes, importLearnedDishes, ingredientDisplayLabel, learnedDishToCsv, removeLearnedDish, searchIngredients, upsertLearnedDish } from './engine/learning';
import { lookupOpenFoodFacts } from './engine/openFoodFacts';
import { fileToImagePreview, readMenuImageAdvanced } from './engine/ocr';
import { parseMenuText } from './engine/menuParser';
import { autoCorrectOcrMenuText, buildOcrAdvancedReport, buildOcrZoneDraft, mergeZoneIntoMenuText, summarizeOcrReport } from './engine/advancedOcr';
import { applyMenuTranslationToText, buildMenuTranslationReport, menuTranslationLanguageLabel, supportedMenuTranslationLanguages, type MenuTranslationLanguage, type MenuTranslationReport } from './engine/menuTranslation';
import { registerServiceWorker, canOfferInstallation, offerInstallation } from './engine/pwa';
import {
  clearAllLocalData,
  clearCommunityQueue,
  clearHistory,
  removeScanRecord,
  getStorageWarning,
  DEFAULT_SETTINGS,
  enqueueCommunityContribution,
  importRestaurants,
  loadActiveRestaurantId,
  loadCachedPublicDatabase,
  loadCommunityQueue,
  loadHistory,
  loadProfiles,
  loadRestaurants,
  loadSettings,
  removeRestaurantMemory,
  resetAllProfiles,
  saveActiveRestaurantId,
  saveCachedPublicDatabase,
  saveCommunityQueue,
  saveProfiles,
  saveScanRecord,
  saveSettings,
  updateCommunityContribution,
  upsertRestaurantMemory,
} from './engine/storage';
import type { AllergenId, AnalysisResult, AppSettings, ContributionDuplicateCluster, ContributionStatus, DecisionStatus, GroupAnalysisRow, Ingredient, LearnedDish, ModerationReview, OcrAdvancedReport, PublicDatabaseExport, PublicDishContribution, RestaurantMemory, RuleId, SafeOrderChoice, SafeOrderModification, ScanRecord, Strictness, UserProfile } from './types';
import { normalizeText } from './engine/text';

const appRoot = document.querySelector<HTMLDivElement>('#app');
if (!appRoot) throw new Error('App root not found');
const app = appRoot;


interface RestaurantDraft {
  name: string;
  city: string;
  address: string;
  notes: string;
}

interface LearningDraft {
  itemId: string;
  learnedId?: string;
  source: 'analysis' | 'memory';
  dishName: string;
  selectedIngredientIds: string[];
  ingredientSearch: string;
  restaurantName: string;
  aliasesText: string;
  notes: string;
  missingTerms: string[];
}

const LEARNING_PACKS: { id: string; label: string; ingredientIds: string[] }[] = [
  { id: 'halal-risk', label: 'Viande halal à vérifier', ingredientIds: ['poulet', 'boeuf', 'certification_halal', 'huile_friture', 'sauce_maison'] },
  { id: 'dairy', label: 'Lait/fromage', ingredientIds: ['lait', 'fromage', 'creme', 'beurre', 'yaourt'] },
  { id: 'gluten', label: 'Gluten/panure', ingredientIds: ['gluten_ble', 'orge_biere', 'huile_friture'] },
  { id: 'hidden-sauce', label: 'Sauce maison risquée', ingredientIds: ['sauce_maison', 'oeuf', 'moutarde', 'lait', 'bouillon'] },
  { id: 'veggie-safe', label: 'Base végétarienne', ingredientIds: ['label_vegetarien', 'legumes', 'riz', 'pois_chiche', 'epices'] },
  { id: 'vegan-safe', label: 'Base vegan', ingredientIds: ['label_vegan', 'legumes', 'riz', 'pois_chiche', 'epices'] },
  { id: 'seafood', label: 'Poisson/fruits de mer', ingredientIds: ['poisson_blanc', 'saumon', 'thon', 'crevette', 'mollusques'] },
  { id: 'alcohol', label: 'Alcool/vin', ingredientIds: ['vin', 'alcool_spiritueux', 'sulfites'] },
];

const rules = Object.keys(RULE_LABELS) as RuleId[];
const dietRules = rules;
const allergens = EU_MAJOR_ALLERGENS.map((item) => item.id);

let readerTab: MenuInput = 'photo';
let examplesExpanded = false;
let reading = false;
let readingProgress = 0;
let readError = '';
let translationOpen = false;
let diagnosticOpen = false;
let profileTransferStatus = '';
let profiles: UserProfile[] = loadProfiles();
let settings: AppSettings = normalizeSettings(loadSettings());
let history = loadHistory();
let currentRecord: ScanRecord | null = null;
let menuText = '';
const selectedIds = new Set<string>();
let results: AnalysisResult[] = [];
let groupRows: GroupAnalysisRow[] = [];
let imagePreview = '';
let selectedImageName = '';
let selectedImageFile: File | null = null;
let ocrStatus = '';
let ocrReport: OcrAdvancedReport | null = null;
let ocrZoneDraft = '';
let translationReport: MenuTranslationReport | null = null;
let translationSourceLanguage: MenuTranslationLanguage = 'auto';
let translationStatus = '';
let activeSource: ScanRecord['source'] = 'manual';
let offLookups: Record<string, string> = {};
let learnedDishes: LearnedDish[] = getLearnedDishes();
let restaurantMemories: RestaurantMemory[] = loadRestaurants();
let activeRestaurantId = loadActiveRestaurantId();
let restaurantDraft: RestaurantDraft = createRestaurantDraft(getActiveRestaurant());
let restaurantRemoteMatches: RestaurantMemory[] = [];
let orderPlanStatus = '';
const backendConfigured = isBackendConfigured();
const moderationEnabled = backendConfigured && ['localhost', '127.0.0.1'].includes(window.location.hostname);
let syncStatus = '';
let learningDraft: LearningDraft | null = null;
let learningModalWasOpen = false;
let communityQueue: PublicDishContribution[] = loadCommunityQueue();
let publicDbCache: PublicDatabaseExport | null = loadCachedPublicDatabase();
let communityStatus = '';
let communitySearch = '';
let publicSearchResults: PublicDishContribution[] = [];
let moderationItems: PublicDishContribution[] = [];
let moderationFilter: ContributionStatus | 'all' | 'needs_review' | 'duplicates' = 'pending_review';
let moderationSearch = '';
let moderationStatus = '';
let serverAssistantTone: ServerAssistantTone = 'polite';
let serverAssistantLanguage: ServerAssistantLanguage = 'fr';
let serverAssistantUrgency: ServerAssistantUrgency = 'standard';
let serverAnswers: ServerAnswerMap = {};
let serverAssistantStatus = '';

type AppView = 'scanner' | 'results' | 'restaurants' | 'community' | 'profile';
type ProfileTab = 'identity' | 'diet' | 'allergies' | 'intolerances' | 'personal' | 'corrections' | 'history' | 'privacy' | 'account' | 'nutrition';

const APP_VIEWS: { id: AppView; glyph: IconName; label: string; title: string; description: string }[] = [
  { id: 'scanner', glyph: 'ScanLine', label: 'Scanner', title: 'Scanner un menu', description: 'Découvre les plats qui correspondent à ton profil alimentaire.' },
  { id: 'results', glyph: 'ClipboardList', label: 'Résultats', title: 'Résultats', description: 'Compare les plats et prépare tes questions pour le restaurant.' },
  { id: 'restaurants', glyph: 'Store', label: 'Restaurants', title: 'Mes restaurants', description: 'Retrouve tes adresses préférées ou trouve une table à proximité.' },
  { id: 'community', glyph: 'UsersRound', label: 'Communauté', title: 'Communauté', description: 'Partage tes corrections ou consulte les contributions vérifiées.' },
  { id: 'profile', glyph: 'UserRound', label: 'Profil', title: 'Mon profil alimentaire', description: 'Tes préférences sont enregistrées automatiquement sur cet appareil.' },
];

registerServiceWorker();

function renderMode() {
  return `<div class="segmented" role="group" aria-label="Mode d’analyse">
    <button aria-pressed="${settings.mode === 'single'}" data-action="set-mode" data-mode="single">${icon('UserRound',18)}Solo</button>
    <button aria-pressed="${settings.mode === 'group'}" data-action="set-mode" data-mode="group">${icon('UsersRound',19)}Groupe</button>
  </div>`;
}

function render() {
  const activeProfile = getActiveProfile();
  const displayedResults = filterResults(settings.riskFirst ? sortResultsByRisk(results) : results);
  const displayedGroupRows = filterGroupRows(settings.riskFirst ? sortGroupRowsByRisk(groupRows) : groupRows);
  const stats = settings.mode === 'group' ? buildGroupStats(groupRows) : buildStats(results);
  const view = getAppView();
  const viewMeta = APP_VIEWS.find((item) => item.id === view) ?? APP_VIEWS[0];

  const historyView = view === 'profile' && getProfileTab() === 'history';
  const warning = getStorageWarning();
  document.title = (historyView ? 'Historique' : viewMeta.title) + ' · Can I Eat It?';
  app.innerHTML = `
    <a class="skip-link" href="#main-content">Aller au contenu principal</a>
    <header class="app-header">
      <div class="topbar">
        <a class="brand" href="#/scanner" aria-label="Can I Eat It, accueil">
          <img src="/icon.svg" width="43" height="43" alt=""><span>Can I Eat It<span>?</span></span>
        </a>
        <nav class="desktop-nav" aria-label="Navigation principale">${renderNavigation(view)}</nav>
        <div class="account">
          <a class="icon-btn history-link ${historyView ? 'active' : ''}" href="#/profile/history" aria-label="Historique" title="Historique">${icon('History',22)}</a>
          <button class="profile-shortcut" data-action="profiles" aria-haspopup="dialog">
            <span class="avatar">${icon('UserRound',21)}</span>
            <span>${escapeHtml(activeProfile.name)}</span>${icon('ChevronDown', 16)}
          </button>
        </div>
      </div>
    </header>
    <main class="screen-shell" id="main-content">
      <div class="screen-heading heading--${view}">
        <div>
          <h1>${historyView ? 'Mon historique' : viewMeta.title}${view==='scanner' ? `<svg aria-hidden="true" class="accents" viewBox="0 0 38 38"><path d="M5 15 9 2M14 21 29 9M18 29 34 27" stroke="currentColor" stroke-width="4.8" stroke-linecap="round"/></svg>` : ''}</h1>
          <p>${historyView ? 'Rouvre un menu pour le vérifier avec tes profils actuels.' : viewMeta.description}</p>
        </div>
        ${view==='scanner' ? renderMode() : view === 'results' && currentRecord ? `<button class="ghost" data-action="new-scan">${icon('ScanLine')} Nouveau scan</button>` : ''}
      </div>
      ${warning ? `<p class="error" role="status">${escapeHtml(warning)}</p>` : ''}
      ${renderActiveView(view, activeProfile, displayedResults, displayedGroupRows, stats)}
    </main>
    <nav class="mobile-nav" aria-label="Navigation mobile">${renderNavigation(view, true)}</nav>
    ${learningDraft ? renderLearningModal(learningDraft) : ''}
  `;

  if (view === 'community') mountCloudPreview(app, render);
  const shouldFocusLearningModal = Boolean(learningDraft) && !learningModalWasOpen;
  learningModalWasOpen = Boolean(learningDraft);
  if (shouldFocusLearningModal) {
    window.requestAnimationFrame(() => document.querySelector<HTMLElement>('#learningDialog')?.focus());
  }
}

function getAppView(): AppView {
  const requested = window.location.hash.replace(/^#\/?/, '').split('/')[0] as AppView;
  return APP_VIEWS.some((item) => item.id === requested) ? requested : 'scanner';
}

function navigateToView(view: AppView): void {
  const nextHash = `#/${view}`;
  if (window.location.hash === nextHash) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    render();
    return;
  }
  window.location.hash = nextHash;
}

function renderNavigation(activeView: AppView, compact = false): string {
  return APP_VIEWS.filter(item => compact || item.id !== 'profile').map((item) => `
    <a href="#/${item.id}" class="nav-link" ${item.id === activeView ? 'aria-current="page"' : ''}>
      ${icon(item.glyph, compact ? 22 : 19)}
      <span>${compact && item.id === 'restaurants' ? 'Adresses' : compact && item.id === 'community' ? 'Partage' : item.label}</span>
    </a>
  `).join('');
}

function renderActiveView(
  view: AppView,
  activeProfile: UserProfile,
  displayedResults: AnalysisResult[],
  displayedGroupRows: GroupAnalysisRow[],
  stats: ReturnType<typeof buildStats>,
): string {
  if (view === 'results') return renderResultsScreen(displayedResults, displayedGroupRows, stats);
  if (view === 'restaurants') {
    const nearby = location.hash === '#/restaurants/nearby';
    return `<nav class="section-tabs" aria-label="Restaurants">
      <a href="#/restaurants" class="section-tab ${!nearby ? 'section-tab--active' : ''}" ${!nearby ? 'aria-current="page"' : ''}>${icon('Store')} Mes adresses</a>
      <a href="#/restaurants/nearby" class="section-tab ${nearby ? 'section-tab--active' : ''}" ${nearby ? 'aria-current="page"' : ''}>${icon('Navigation')} Autour de moi</a>
    </nav>
    <div class="screen-stack">${nearby ? renderNearby({ restaurants: restaurantMemories, profiles: getEnabledProfiles(), history, learnedDishes, publicDishes: publicDbCache?.dishes }) : renderRestaurantCockpit()}</div>`;
  }
  if (view === 'community') return renderCommunityScreen();
  if (view === 'profile') return renderProfileScreen(activeProfile);
  return renderScannerScreen(activeProfile);
}

function renderScannerScreen(activeProfile: UserProfile): string {
  return `
    <div class="scan-layout">
      ${renderReader({tab:readerTab, menu:menuText, busy:reading, status:ocrStatus, progress:readingProgress,
        error: readError, filename:selectedImageName, preview:imagePreview, restaurant:getActiveRestaurant()?.name})}
      ${renderPreferences(activeProfile, settings.mode === 'group' ? renderGroupProfilePicker() : '', profiles.length > 1)}
    </div>
    ${readerTab === 'text' && !reading ? `
      <section class="scan-tools" aria-label="Outils de lecture du menu">
        <details class="tool-drawer" id="translation" ${translationOpen ? 'open' : ''}>
          <summary>${icon('Languages')}Traduction du menu ${icon('ChevronDown')}</summary>
          ${renderMenuTranslationPanel()}
        </details>
        <details class="tool-drawer" id="diagnostic" ${diagnosticOpen ? 'open' : ''}>
          <summary>${icon('ScanText')}Vérification et nettoyage du texte ${icon('ChevronDown')}</summary>
          ${renderAdvancedOcrPanel()}
        </details>
      </section>` : ''}
    ${renderExamples(examplesExpanded, reading)}
    <nav class="scan-links" aria-label="Préparer mon repas">
      <a class="text-btn" href="#/restaurants/nearby">${icon('MapPin',17)} Autour de moi</a>
      <a class="text-btn" href="#/profile/nutrition">${icon('ChartPie',17)} Mes objectifs nutritionnels</a>
    </nav>
    <p class="safety-note">${icon('Info',16)} En cas d’allergie, confirme les ingrédients et les risques de contamination avec le restaurant.</p>
  `;
}

function renderResultsScreen(displayedResults: AnalysisResult[], displayedGroupRows: GroupAnalysisRow[], stats: ReturnType<typeof buildStats>): string {
  if (!currentRecord) {
    return `
      <section class="card empty-screen">
        <img class="mascot" alt="" src="/tomate.webp" />
        <h2>Commence par scanner un menu</h2>
        <p>Les plats compatibles, les alertes et les questions à poser apparaîtront ici.</p>
        <a class="primary primary-link" href="#/scanner">Scanner un menu</a>
      </section>
    `;
  }

  const activeTab = getResultsTab();
  const severe = EU_MAJOR_ALLERGENS.filter(({id}) => getEnabledProfiles().some(p => p.severeAllergens?.includes(id)));

  return `
    <div class="summary-context">
      <button class="text-btn" data-action="profiles">${icon(settings.mode === 'group' ? 'UsersRound' : 'UserRound')}
      ${getEnabledProfiles().map(p => escapeHtml(p.name)).join(' · ')} ${icon('ChevronDown', 15)}</button>
      ${currentRecord.restaurant ? `<span>${icon('MapPin', 16)}${escapeHtml(currentRecord.restaurant.name)}</span>` : ''}
      <button class="text-btn" data-action="edit-menu">${icon('Pencil',16)} Modifier le menu</button>
    </div>
    ${getEnabledProfiles().some(p => !(p.rules.length || p.allergens.length || p.intolerances.length || p.customForbiddenTerms.length || p.customCautionTerms.length)) ? `
      <div class="notice">${icon('Info')}<span>${settings.mode === 'group' ? 'Au moins un profil n’a aucune restriction.' : 'Aucune restriction renseignée.'} <a href="#/profile/allergies">Vérifie ton profil et tes allergies</a> avant de te fier aux résultats.</span></div>` : ''}
    ${severe.length ? `<div class="notice severe-notice">${icon('TriangleAlert')}<span>
      <strong>Allergie grave · ${severe.map(a => escapeHtml(a.label)).join(', ')}</strong>
      Confirme chaque ingrédient, les traces et la préparation séparée avec la cuisine. En cas de doute, ne commande pas le plat.
      <a href="#/results/assistant">Préparer mes questions</a></span></div>` : ''}
    <section class="result-summary" aria-label="Filtrer les résultats">
      ${([['safe','CircleCheck','Compatibles'],['caution','TriangleAlert','À vérifier'],['blocked','CircleX','À éviter'],['unknown','CircleHelp','Inconnus']] as const).map(([id,glyph,label]) =>
        `<button class="score score--${id}" data-action="filter-status" data-status="${id}" aria-pressed="${activeTab==='dishes' && settings.statusFilter===id}">${icon(glyph,22)}<strong>${stats[id]}</strong><span>${label}</span></button>`).join('')}
    </section>
    ${results.length >= 80 ? '<p class="notice">Limite de 80 plats atteinte. Vérifie la fin de la carte et analyse la suite séparément.</p>' : ''}
    ${selectionPanel(getSelection(), activeTab !== 'assistant', renderNutritionSummary)}
    <nav class="section-tabs results-tabs" aria-label="Vues des résultats">
      <a href="#/results/summary" class="section-tab ${activeTab === 'summary' ? 'section-tab--active' : ''}" ${activeTab === 'summary' ? 'aria-current="page"' : ''}>${icon('HandPlatter',18)} <span class="long-label">Plan de commande</span><span class="short-label">Plan</span></a>
      <a href="#/results/dishes" class="section-tab ${activeTab === 'dishes' ? 'section-tab--active' : ''}" ${activeTab === 'dishes' ? 'aria-current="page"' : ''}>${icon('ClipboardList',18)} <span class="long-label">Tous les plats</span><span class="short-label">Plats</span></a>
      <a href="#/results/nutrition" class="section-tab ${activeTab === 'nutrition' ? 'section-tab--active' : ''}" ${activeTab === 'nutrition' ? 'aria-current="page"' : ''}>${icon('ChartPie',18)}Nutrition</a>
      <a href="#/results/assistant" class="section-tab ${activeTab === 'assistant' ? 'section-tab--active' : ''}" ${activeTab === 'assistant' ? 'aria-current="page"' : ''}>${icon('MessageCircle',18)} <span class="long-label">Assistant serveur</span><span class="short-label">Assistant</span></a>
    </nav>
    <div class="screen-stack result-tab-panel">
      ${activeTab === 'dishes'
        ? renderResultsPanel(displayedResults, displayedGroupRows)
        : activeTab === 'assistant'
          ? renderServerAssistantPanel()
          : activeTab === 'nutrition'
            ? renderNutrition({ profile: getActiveProfile(), results, selectedIds, groupRows: settings.mode === 'group' ? groupRows : undefined })
            : renderSafeOrderMode()}
    </div>
  `;
}

function getResultsTab(): 'summary' | 'dishes' | 'assistant' | 'nutrition' {
  const tab = window.location.hash.replace(/^#\/?/, '').split('/')[1];
  return tab === 'summary' || tab === 'assistant' || tab === 'nutrition' ? tab : 'dishes';
}

function renderResultsPanel(displayedResults: AnalysisResult[], displayedGroupRows: GroupAnalysisRow[]): string {
  const count = settings.mode === 'group' ? displayedGroupRows.length : displayedResults.length;
  return `
    <section class="results-panel">
      <div class="card__header card__header--wrap">
        <div>
          <h2>${count} plat${count > 1 ? 's' : ''}</h2>
          <p class="select-tip">${icon('Bookmark',15)} Sélectionne les plats qui t’intéressent.</p>
        </div>
        <div class="toolbar">
          <label class="toggle"><input id="riskFirst" type="checkbox" ${settings.riskFirst ? 'checked' : ''}> Risques en premier</label>
          ${settings.statusFilter !== 'all' ? '<button class="text-btn mobile-clear" data-action="clear-filters">Voir tous les plats</button>' : ''}
          <select id="statusFilter" aria-label="Filtrer par statut">${renderStatusOptions(settings.statusFilter)}</select>
          <input id="resultSearch" type="search" aria-label="Rechercher un plat" value="${escapeHtml(settings.resultSearch)}" placeholder="Rechercher un plat…" />
        </div>
      </div>
      ${settings.mode === 'group'
        ? (displayedGroupRows.length ? `<div class="group-list">${displayedGroupRows.map(renderGroupRowCard).join('')}</div>` : renderEmptyResults())
        : (displayedResults.length ? `<div class="result-list">${displayedResults.map(renderResultCard).join('')}</div>` : renderEmptyResults())}
      <details class="compact-action-drawer">
        <summary>Exporter ou recommencer</summary>
        <div class="actions">
          <button class="ghost" data-action="copy-question-sheet">Copier les questions</button>
          <button class="ghost" data-action="export-json">Exporter l’analyse</button>
          <button class="ghost danger-action" data-action="clear-results">Nouvelle analyse</button>
        </div>
      </details>
    </section>
  `;
}

function renderProfileScreen(activeProfile: UserProfile): string {
  const activeTab = getProfileTab();
  return `
    ${renderProfileTabs(activeTab)}
    <section class="profile-panel profile-editor-card" aria-labelledby="profile-panel-title">
      ${renderProfileTabContent(activeTab, activeProfile)}
    </section>
  `;
}

function getProfileTab(): ProfileTab {
  const tab = window.location.hash.replace(/^#\/?/, '').split('/')[1] as ProfileTab;
  return ['identity', 'diet', 'allergies', 'intolerances', 'personal', 'corrections', 'history', 'privacy', 'account', 'nutrition'].includes(tab) ? tab : 'identity';
}

function renderProfileTabs(activeTab: ProfileTab): string {
  const tabs: Array<[ProfileTab, string]> = [
    ['identity', 'Identité'],
    ['diet', 'Alimentation'],
    ['allergies', 'Allergies'],
    ['intolerances', 'Intolérances'],
    ['personal', 'Termes'],
    ['nutrition', 'Nutrition'],
    ['corrections', 'Corrections'],
    ['history', 'Historique'],
    ['privacy', 'Données'],
    ['account', 'Compte'],
  ];
  return `
    <nav class="section-tabs profile-tabs" aria-label="Sections du profil">
      ${tabs.map(([id, label]) => `<a href="#/profile/${id}" class="section-tab ${activeTab === id ? 'section-tab--active' : ''}" ${activeTab === id ? 'aria-current="page"' : ''}>${label}</a>`).join('')}
    </nav>
  `;
}

function renderProfileTabContent(tab: ProfileTab, profile: UserProfile): string {
  if (tab === 'account') return renderAccount();
  if (tab === 'nutrition') return renderProfileGoals(profile, !!currentRecord);
  if (tab === 'diet') {
    return `
      <div class="card__header"><div><p class="eyebrow">Alimentation</p><h2 id="profile-panel-title">Règles alimentaires</h2></div></div>
      <p class="muted">Active uniquement les règles qui doivent réellement modifier les recommandations.</p>
      <div class="check-grid check-grid--compact">
        ${dietRules.map((rule) => renderCheckbox('rule', rule, RULE_LABELS[rule], profile.rules.includes(rule), RULE_DESCRIPTIONS[rule], false)).join('')}
      </div>
    `;
  }
  if (tab === 'allergies') {
    return `
      <div class="card__header"><div><p class="eyebrow">Sécurité</p><h2 id="profile-panel-title">Allergies déclarées</h2></div></div>
      <p class="muted">Une allergie détectée bloque le plat. Confirme toujours la composition et la contamination croisée avec le restaurant.</p>
      <div class="check-grid check-grid--compact">
        ${EU_MAJOR_ALLERGENS.map((allergen) => renderCheckbox('allergen', allergen.id, allergen.label, profile.allergens.includes(allergen.id), allergen.examples, false)).join('')}
      </div>
      ${severeOptions(profile)}
    `;
  }
  if (tab === 'intolerances') {
    return `
      <div class="card__header"><div><p class="eyebrow">Sensibilités</p><h2 id="profile-panel-title">Intolérances</h2></div></div>
      <p class="muted">Elles déclenchent une alerte adaptée au niveau de prudence du profil.</p>
      <div class="check-grid check-grid--compact">
        ${EU_MAJOR_ALLERGENS.map((allergen) => renderCheckbox('intolerance', allergen.id, allergen.label, profile.intolerances.includes(allergen.id), allergen.examples, false)).join('')}
      </div>
    `;
  }
  if (tab === 'personal') {
    return `
      <div class="card__header"><div><p class="eyebrow">Personnalisation</p><h2 id="profile-panel-title">Termes personnels</h2></div></div>
      <p class="muted">Ces termes sont appliqués automatiquement à chaque analyse.</p>
      <label class="field">
        <span>Termes interdits personnalisés</span>
        <input id="forbiddenTerms" type="text" value="${escapeHtml(profile.customForbiddenTerms.join(', '))}" placeholder="porc, alcool, gélatine..." />
      </label>
      <label class="field">
        <span>Termes à vérifier personnalisés</span>
        <input id="cautionTerms" type="text" value="${escapeHtml(profile.customCautionTerms.join(', '))}" placeholder="sauce maison, bouillon..." />
      </label>
    `;
  }
  if (tab === 'corrections') return renderMemoryCard(true);
  if (tab === 'history') return renderHistoryCard(true);
  if (tab === 'privacy') {
    return `
      <div class="card__header"><div><p class="eyebrow">Confidentialité</p><h2 id="profile-panel-title">Données sur cet appareil</h2></div></div>
      <div class="privacy-notice">
        <strong>Stockage local non chiffré</strong>
        <span>Les profils, allergies, historiques et corrections sont enregistrés dans le stockage de ce navigateur. Tes scans restent ici. Tu peux transférer tes profils et objectifs avec le <a href="#/profile/account">coffre chiffré</a> et partager tes corrections volontairement. Les recherches autour de toi transmettent le lieu ou la position aux services OpenStreetMap. La recherche Open Food Facts transmet le nom du plat à ce service. L’effacement ne concerne que cet appareil.</span>
      </div>
      <h3>Sauvegarde des profils</h3>
      <p class="muted">Le fichier JSON contient les préférences et allergies en clair. L’import conserve tes profils existants.</p>
      <input type="file" id="profileFile" accept=".json,application/json" hidden>
      <div class="actions">
        <button class="ghost" data-action="export-profiles">${icon('Download')}Exporter mes profils</button>
        <button class="ghost" data-action="import-profiles">${icon('FileUp')}Importer des profils</button>
      </div>
      ${profileTransferStatus ? `<p role="status" class="sync-status">${escapeHtml(profileTransferStatus)}</p>` : ''}
      <p class="muted">Toute personne ayant accès à cette session de navigateur peut potentiellement consulter ces données. Évite un appareil partagé pour un profil sensible.</p>
      <div class="actions">
        <button class="ghost danger-action" data-action="reset-profiles">Réinitialiser les profils</button>
        <button class="ghost danger-action" data-action="clear-all-local-data">Effacer toutes les données de l’app</button>
      </div>
    `;
  }
  return `
    <div class="card__header card__header--wrap">
      <div><p class="eyebrow">Identité</p><h2 id="profile-panel-title">Profil utilisé pour l’analyse</h2></div>
      <div class="actions">
        <button class="ghost" data-action="new-profile">Nouveau</button>
        <button class="ghost" data-action="duplicate-profile">Dupliquer</button>
        <button class="ghost danger-action" data-action="delete-profile" ${profiles.length <= 1 ? 'disabled' : ''}>Supprimer</button>
      </div>
    </div>
    <label class="field">
      <span>Profil à modifier</span>
      <select id="activeProfileId">
        ${profiles.map((item) => `<option value="${escapeHtml(item.id ?? '')}" ${item.id === profile.id ? 'selected' : ''}>${escapeHtml(item.name)}</option>`).join('')}
      </select>
    </label>
    <label class="field"><span>Nom du profil</span><input id="profileName" type="text" value="${escapeHtml(profile.name)}" /></label>
    <label class="field">
      <span>Niveau de prudence</span>
      <select id="strictness">
        ${(['relaxed', 'normal', 'strict'] as Strictness[]).map((level) => `<option value="${level}" ${profile.strictness === level ? 'selected' : ''}>${STRICTNESS_LABELS[level]}</option>`).join('')}
      </select>
    </label>
    <div class="actions"><a class="primary" href="#/scanner">Retour au scanner ${icon("ArrowRight")}</a></div>
    <div class="profile-mode">
      <h3>Mode d’analyse</h3>
      <div class="segmented" role="tablist" aria-label="Mode d'analyse">
        <button class="segment ${settings.mode === 'single' ? 'segment--active' : ''}" role="tab" aria-selected="${settings.mode === 'single'}" data-action="set-mode" data-mode="single">Solo</button>
        <button class="segment ${settings.mode === 'group' ? 'segment--active' : ''}" role="tab" aria-selected="${settings.mode === 'group'}" data-action="set-mode" data-mode="group">Groupe</button>
      </div>
      ${settings.mode === 'group' ? renderGroupProfilePicker() : ''}
    </div>
    <div class="notice"><strong>Important</strong><span>L’app aide à décider, mais ne remplace pas la confirmation du restaurant, surtout pour les allergies.</span></div>
  `;
}

function renderHistoryCard(embedded = false): string {
  const tag = embedded ? 'div' : 'article';
  return `
    <${tag} class="${embedded ? 'embedded-profile-panel' : 'card'} history-card">
      <div class="card__header">
        <div><p class="eyebrow">Historique</p><h2 id="${embedded ? 'profile-panel-title' : 'history-card-title'}">${history.length} scan${history.length > 1 ? 's' : ''}</h2></div>
        <button class="ghost danger-action" data-action="clear-history" ${history.length ? '' : 'disabled'}>Effacer</button>
      </div>
      ${history.length ? `<div class="history-list">${history.map(renderHistoryItem).join('')}</div>` : '<p class="muted">Tes prochaines analyses apparaîtront ici pour être consultées à nouveau.</p>'}
    </${tag}>
  `;
}

function renderMemoryCard(embedded = false): string {
  const tag = embedded ? 'div' : 'article';
  return `
    <${tag} class="${embedded ? 'embedded-profile-panel' : 'card'} memory-card">
      <div class="card__header card__header--wrap">
        <div><p class="eyebrow">Mémoire personnelle</p><h2>${learnedDishes.length} correction${learnedDishes.length > 1 ? 's' : ''}</h2></div>
        ${backendConfigured ? `<div class="actions">
          <button class="ghost" data-action="refresh-backend">Tester la synchro</button>
          <button class="ghost" data-action="sync-backend">Synchroniser</button>
        </div>` : ''}
      </div>
      <p class="muted">Une correction liée à une adresse sert pour ses prochains menus. Les nouveaux ingrédients lus sur la carte restent pris en compte.</p>
      ${syncStatus ? `<p class="sync-status" role="status" aria-live="polite">${escapeHtml(syncStatus)}</p>` : ''}
      ${learnedDishes.length ? `<div class="memory-list">${learnedDishes.map(renderLearnedDishItem).join('')}</div>` : '<p class="muted">Aucune correction apprise pour le moment.</p>'}
    </${tag}>
  `;
}

function renderCommunityScreen(): string {
  return `
    <div class="screen-stack">
      ${renderCommunityCloud()}
      ${renderCommunityPanel()}
      ${moderationEnabled ? `<details class="tool-drawer moderation-drawer">
        <summary><span><strong>Modération et qualité</strong><small>Réservé à la validation des contributions publiques.</small></span><em>Ouvrir</em></summary>
        ${renderModerationPanel()}
      </details>` : ''}
    </div>
  `;
}


function renderAdvancedOcrPanel(): string {
  const items = parseMenuText(menuText);
  const report = ocrReport;
  const summary = report ? summarizeOcrReport(report) : `${items.length} plat(s) détectable(s) dans le texte actuel`;
  const qualityClass = report ? (report.qualityScore >= 80 ? 'safe' : report.qualityScore >= 55 ? 'caution' : 'blocked') : 'unknown';
  const issues = report?.issues ?? [];
  const sections = report?.sections ?? [];

  return `
    <section class="tool-panel advanced-ocr-card">
      <div class="card__header card__header--wrap">
        <div>
          <p class="eyebrow">Outils OCR</p>
          <h2>Diagnostic de lecture du menu</h2>
          <p class="muted">Nettoyage OCR, détection colonnes/sections/prix, lignes collées et zone à recontrôler avant l’analyse alimentaire.</p>
        </div>
        <div class="toolbar">
          <button class="ghost" data-action="build-ocr-report">Diagnostic OCR</button>
          <button class="ghost" data-action="auto-correct-ocr">Nettoyer texte</button>
          <button class="ghost" data-action="extract-ocr-zone">Isoler zone douteuse</button>
          <button class="ghost" data-action="use-ocr-preview" ${report?.correctedTextPreview ? '' : 'disabled'}>Appliquer l’aperçu</button>
        </div>
      </div>

      <div class="ocr-metrics">
        <div class="ocr-metric ocr-metric--${qualityClass}"><strong>${report ? report.qualityScore : '—'}</strong><span>qualité OCR</span></div>
        <div class="ocr-metric"><strong>${report?.menuItemsDetected ?? items.length}</strong><span>plats détectés</span></div>
        <div class="ocr-metric"><strong>${report?.priceCount ?? '—'}</strong><span>prix</span></div>
        <div class="ocr-metric"><strong>${report?.sectionCount ?? '—'}</strong><span>sections</span></div>
        <div class="ocr-metric"><strong>${report?.suspectedColumns ?? '—'}</strong><span>colonnes</span></div>
      </div>

      <p class="sync-status">${escapeHtml(summary)}</p>

      <div class="advanced-ocr-layout">
        <div class="ocr-panel">
          <div class="ocr-panel__title">
            <strong>Problèmes détectés</strong>
            <span>${issues.length ? `${issues.length} point(s) à contrôler` : 'aucun diagnostic bloquant'}</span>
          </div>
          ${issues.length ? `<div class="ocr-issue-list">${issues.slice(0, 8).map(renderOcrIssue).join('')}</div>` : '<p class="muted">Lance le diagnostic OCR après import/photo ou modification du texte pour voir les lignes suspectes.</p>'}
        </div>

        <div class="ocr-panel">
          <div class="ocr-panel__title">
            <strong>Sections reconnues</strong>
            <span>${sections.length ? `${sections.length} section(s)` : 'à générer'}</span>
          </div>
          ${sections.length ? `<div class="ocr-section-list">${sections.slice(0, 8).map((section) => `
            <span class="ocr-section-chip"><strong>${escapeHtml(section.title)}</strong><small>${section.itemCount} plat(s), lignes ${section.lineStart}-${section.lineEnd}</small></span>
          `).join('')}</div>` : '<p class="muted">Les sections aident à éviter de mélanger entrées, plats, desserts et boissons.</p>'}
        </div>
      </div>

      <details class="ocr-details" ${ocrZoneDraft ? 'open' : ''}>
        <summary>Zone à recontrôler / re-scanner manuellement</summary>
        <p class="muted">Colle ici uniquement une zone du menu, ou utilise “Isoler zone douteuse”. Tu peux ensuite analyser seulement cette zone ou la fusionner au menu complet.</p>
        <textarea id="ocrZoneDraft" rows="6" spellcheck="false" placeholder="Ex : copie une colonne ou un bloc flou du menu…">${escapeHtml(ocrZoneDraft)}</textarea>
        <div class="actions">
          <button class="primary" data-action="analyze-ocr-zone" ${ocrZoneDraft.trim() ? '' : 'disabled'}>Analyser uniquement cette zone</button>
          <button class="ghost" data-action="merge-ocr-zone" ${ocrZoneDraft.trim() ? '' : 'disabled'}>Fusionner au menu complet</button>
          <button class="ghost" data-action="clear-ocr-zone" ${ocrZoneDraft.trim() ? '' : 'disabled'}>Vider zone</button>
        </div>
      </details>

      ${report?.correctedTextPreview && report.correctedTextPreview !== menuText ? `
        <details class="ocr-details">
          <summary>Aperçu du texte nettoyé</summary>
          <pre class="ocr-preview-text">${escapeHtml(report.correctedTextPreview.slice(0, 3500))}</pre>
        </details>
      ` : ''}
    </section>
  `;
}


function renderMenuTranslationPanel(): string {
  const report = translationReport;
  const languageOptions = supportedMenuTranslationLanguages().map((language) => `
    <option value="${language.value}" ${translationSourceLanguage === language.value ? 'selected' : ''}>${escapeHtml(language.label)}</option>
  `).join('');
  const riskClass = !report ? 'unknown' : report.dangerousIngredientIds.length ? 'blocked' : report.cautionIngredientIds.length ? 'caution' : 'safe';
  const enrichedLines = report?.lineTranslations.filter((line) => line.hits.length > 0).length ?? '—';
  const dangerousHits = report?.glossaryHits.filter((hit) => hit.riskLevel === 'danger') ?? [];
  const cautionHits = report?.glossaryHits.filter((hit) => hit.riskLevel === 'caution') ?? [];

  return `
    <section class="tool-panel translation-card">
      <div class="card__header card__header--wrap">
        <div>
          <p class="eyebrow">Traduction du menu</p>
          <h2>Traduire les ingrédients en français</h2>
          <p class="muted">Détecte anglais, espagnol, italien, allemand, japonais, turc et arabe. Le nom original reste visible, mais les ingrédients traduits sont ajoutés pour le moteur alimentaire.</p>
        </div>
        <div class="toolbar">
          <select id="translationSourceLanguage" aria-label="Langue source du menu">
            ${languageOptions}
          </select>
          <button class="ghost" data-action="build-translation-report">Traduire menu</button>
          <button class="ghost" data-action="apply-translation" ${report ? '' : 'disabled'}>Appliquer au texte</button>
          <button class="primary" data-action="translate-analyze">Traduire + analyser</button>
        </div>
      </div>

      <div class="translation-metrics">
        <div class="translation-metric translation-metric--${riskClass}"><strong>${report ? report.detectionConfidence : '—'}</strong><span>confiance langue</span></div>
        <div class="translation-metric"><strong>${report ? escapeHtml(report.detectedLanguageLabel) : '—'}</strong><span>langue détectée</span></div>
        <div class="translation-metric"><strong>${enrichedLines}</strong><span>lignes enrichies</span></div>
        <div class="translation-metric translation-metric--blocked"><strong>${report?.dangerousIngredientIds.length ?? '—'}</strong><span>dangers</span></div>
        <div class="translation-metric translation-metric--caution"><strong>${report?.cautionIngredientIds.length ?? '—'}</strong><span>prudences</span></div>
      </div>

      <p class="sync-status">${escapeHtml(translationStatus || report?.summary || 'Lance la traduction si le menu contient des noms étrangers ou des ingrédients non français.')}</p>

      <div class="translation-layout">
        <div class="translation-panel">
          <div class="translation-panel__title">
            <strong>Termes à risque reconnus</strong>
            <span>${dangerousHits.length + cautionHits.length ? `${dangerousHits.length + cautionHits.length} terme(s)` : 'à générer'}</span>
          </div>
          ${report ? renderTranslationRiskTerms(dangerousHits, cautionHits) : '<p class="muted">Exemples : prosciutto → porc, guanciale → porc, panna → crème, wine/vino → alcool.</p>'}
        </div>

        <div class="translation-panel">
          <div class="translation-panel__title">
            <strong>Lignes inconnues</strong>
            <span>${report?.unknownLines.length ?? 0} à vérifier</span>
          </div>
          ${report?.unknownLines.length ? `<div class="translation-unknown-list">${report.unknownLines.slice(0, 8).map((line) => `<code>${escapeHtml(line)}</code>`).join('')}</div>` : '<p class="muted">Les lignes inconnues restent visibles : l’app ne prétend pas traduire ce qu’elle ne reconnaît pas.</p>'}
        </div>
      </div>

      ${report ? `
        <details class="translation-details" open>
          <summary>Aperçu ligne par ligne</summary>
          <div class="translation-line-list">
            ${report.lineTranslations.slice(0, 16).map(renderTranslationLine).join('')}
          </div>
        </details>

        <details class="translation-details">
          <summary>Texte enrichi applicable à l’analyse</summary>
          <pre class="translation-preview-text">${escapeHtml(report.analysisText.slice(0, 4500))}</pre>
          <div class="actions">
            <button class="ghost" data-action="copy-translated-menu">Copier texte enrichi</button>
            <button class="ghost" data-action="clear-translation-report">Vider traduction</button>
          </div>
        </details>
      ` : ''}
    </section>
  `;
}

function renderTranslationRiskTerms(dangerousHits: MenuTranslationReport['glossaryHits'], cautionHits: MenuTranslationReport['glossaryHits']): string {
  const hits = [...dangerousHits, ...cautionHits].slice(0, 18);
  if (!hits.length) return '<p class="muted">Aucun terme bloquant détecté dans le dictionnaire embarqué.</p>';
  return `<div class="translation-hit-list">${hits.map((hit) => `
    <span class="translation-hit translation-hit--${escapeHtml(hit.riskLevel)}">
      <strong>${escapeHtml(hit.term)}</strong>
      <small>${escapeHtml(menuTranslationLanguageLabel(hit.language))} → ${escapeHtml(hit.translation)}</small>
    </span>
  `).join('')}</div>`;
}

function renderTranslationLine(line: MenuTranslationReport['lineTranslations'][number]): string {
  const topRisk = line.hits.some((hit) => hit.riskLevel === 'danger') ? 'danger' : line.hits.some((hit) => hit.riskLevel === 'caution') ? 'caution' : line.hits.length ? 'safe' : 'unknown';
  return `
    <article class="translation-line translation-line--${topRisk}">
      <div class="translation-line__top">
        <strong>${line.lineNumber}. ${escapeHtml(line.original)}</strong>
        <span>${line.confidence}%</span>
      </div>
      <p>${escapeHtml(line.translated)}</p>
      ${line.warnings.length ? `<ul>${line.warnings.slice(0, 3).map((warning) => `<li>${escapeHtml(warning)}</li>`).join('')}</ul>` : ''}
    </article>
  `;
}

function renderOcrIssue(issue: OcrAdvancedReport['issues'][number]): string {
  const severity = issue.severity === 'blocker' ? 'Bloquant' : issue.severity === 'warning' ? 'Attention' : 'Information';
  return `
    <article class="ocr-issue ocr-issue--${escapeHtml(issue.severity)}">
      <div><span class="severity-label">${severity}</span><strong>${escapeHtml(issue.message)}</strong>${issue.lineNumber ? `<small>Ligne ${issue.lineNumber}</small>` : ''}</div>
      ${issue.lineText ? `<code>${escapeHtml(issue.lineText)}</code>` : ''}
      ${issue.suggestion ? `<small>Suggestion : ${escapeHtml(issue.suggestion)}</small>` : ''}
    </article>
  `;
}


function renderSafeOrderMode(): string {
  const plan = getCurrentSafeOrderPlan();

  if (!plan) {
    return `
      <section class="safe-order-panel safe-order-card--empty">
        <div class="card__header card__header--wrap">
          <div>
          <p class="eyebrow">Décision</p>
          <h2>Comparer les options avant de commander</h2>
          </div>
          <div class="toolbar">
            <button class="ghost" disabled>Copier le plan</button>
            <button class="ghost" disabled>Script serveur</button>
          </div>
        </div>
        <div class="safe-order-empty">
          <strong>Analyse un menu pour générer le plan de commande.</strong>
          <span>Les résultats seront séparés entre options compatibles, options à confirmer et plats à éviter.</span>
        </div>
      </section>
    `;
  }

  const safeChoice = plan.bestChoices[0] ?? null;
  const fallbackChoice = plan.conditionalChoices[0] ?? plan.unknownChoices[0] ?? null;
  return `
    <section class="safe-order-panel safe-order-card--v9">
      <div class="card__header card__header--wrap">
        <div>
          <p class="eyebrow">Décision</p>
          <h2>${safeChoice ? `Option compatible : ${escapeHtml(safeChoice.itemName)}` : 'Aucune option confirmée compatible'}</h2>
          ${!safeChoice && fallbackChoice ? `<p class="decision-caution">À vérifier en premier : <strong>${escapeHtml(fallbackChoice.itemName)}</strong>. Ne commande pas sans confirmation.</p>` : ''}
          <p class="muted">${escapeHtml(plan.restaurantName ? `${plan.restaurantName} · ${plan.mode === 'group' ? 'mode groupe' : plan.activeProfileName}` : `${plan.mode === 'group' ? 'mode groupe' : plan.activeProfileName}`)}</p>
        </div>
        <div class="toolbar">
          <button class="ghost" data-action="copy-safe-order-plan">Copier le plan</button>
          <a class="ghost ghost-link" href="#/results/assistant">Ouvrir l’assistant serveur</a>
        </div>
      </div>

      ${plan.safetyWarnings.length ? `<div class="safe-order-warnings">${plan.safetyWarnings.map((warning) => `<span>${escapeHtml(warning)}</span>`).join('')}</div>` : ''}

      <div class="safe-order-layout">
        <div class="safe-order-column safe-order-column--best">
          <div class="safe-order-column__title">
            <strong>Sans conflit détecté</strong>
            <span>${plan.bestChoices.length ? 'choix les plus simples' : 'aucun plat vert'}</span>
          </div>
          ${plan.bestChoices.length ? plan.bestChoices.map(renderSafeOrderChoice).join('') : '<p class="muted">Aucun plat n’est assez clair pour être commandé tel quel. Regarde les choix à modifier/vérifier.</p>'}
        </div>

        <div class="safe-order-column safe-order-column--conditional">
          <div class="safe-order-column__title">
            <strong>Possible avec demande</strong>
            <span>modifications et confirmations</span>
          </div>
          ${plan.conditionalChoices.length || plan.unknownChoices.length
            ? [...plan.conditionalChoices, ...plan.unknownChoices].map(renderSafeOrderChoice).join('')
            : '<p class="muted">Aucune vérification supplémentaire signalée.</p>'}
        </div>

        <div class="safe-order-column safe-order-column--avoid">
          <div class="safe-order-column__title">
            <strong>À éviter</strong>
            <span>risque incompatible</span>
          </div>
          ${plan.avoidChoices.length ? plan.avoidChoices.map(renderSafeOrderChoice).join('') : '<p class="muted">Aucun plat à éviter dans cette liste.</p>'}
        </div>
      </div>

      ${plan.modifications.length ? `
        <details class="safe-order-details">
          <summary>Modifications les plus utiles à demander</summary>
          <div class="safe-order-mod-list">
            ${plan.modifications.slice(0, 10).map(renderSafeOrderModification).join('')}
          </div>
        </details>
      ` : ''}
    </section>
  `;
}

function getSelection() {
  const rows = settings.mode === 'group' ? groupRows : results;
  return rows.filter(row => selectedIds.has(row.menuItem.id))
    .map(row => ({ menuItem: row.menuItem, status: 'aggregateStatus' in row ? row.aggregateStatus : row.status }));
}

function getCurrentSafeOrderPlan() {
  if (!currentRecord || (results.length === 0 && groupRows.length === 0)) return null;
  const restaurant = currentRecord.restaurant ?? null;
  const record: ScanRecord = {
    ...currentRecord,
    profile: getActiveProfile(),
    profiles: getEnabledProfiles(),
    restaurant: restaurant ?? undefined,
    results: selectedIds.size ? results.filter(item => selectedIds.has(item.menuItem.id)) : results,
    groupRows: settings.mode !== 'group' ? undefined :
      selectedIds.size ? groupRows.filter(row => selectedIds.has(row.menuItem.id)) : groupRows,
  };
  const plan = buildSafeOrderPlanFromRecord(record, restaurant);
  if (selectedIds.size) plan.selectedNames = getSelection().map(item => item.menuItem.rawName);
  return plan;
}

function renderSafeOrderChoice(choice: SafeOrderChoice): string {
  const modifications = choice.modifications.slice(0, 3);
  const breakdown = choice.profileBreakdown.length > 1
    ? `<div class="safe-order-profiles">${choice.profileBreakdown.map((item) => `<span class="mini-status mini-status--${item.status}">${escapeHtml(item.profileName)} · ${statusLabel(item.status)}</span>`).join('')}</div>`
    : '';

  return `
    <article class="safe-order-choice safe-order-choice--${choice.action} safe-order-choice--${choice.status}">
      <div class="safe-order-choice__top">
        <span class="status-badge status-badge--${choice.status}">${statusLabel(choice.status)}</span>
        <strong>${escapeHtml(choice.itemName)}</strong>
        <em>${confidenceLabel(choice.confidence)}</em>
      </div>
      <p>${escapeHtml(choice.subtitle)}</p>
      <small>${escapeHtml(safeOrderActionLabel(choice.action))} · ${escapeHtml(choice.audienceLabel)}</small>
      ${breakdown}
      ${modifications.length ? `<div class="safe-order-choice__mods">${modifications.map((modification) => `<span>${escapeHtml(modification.label)}</span>`).join('')}</div>` : ''}
      ${choice.blockers.length ? `<ul>${choice.blockers.slice(0, 3).map((blocker) => `<li>${escapeHtml(blocker)}</li>`).join('')}</ul>` : ''}
    </article>
  `;
}

function renderSafeOrderModification(modification: SafeOrderModification): string {
  return `
    <article class="safe-order-mod safe-order-mod--${modification.priority}">
      <strong>${escapeHtml(modification.label)}</strong>
      <span>${escapeHtml(modification.reason)}</span>
      <em>${safeOrderPriorityLabel(modification.priority)}</em>
    </article>
  `;
}

function safeOrderActionLabel(action: SafeOrderChoice['action']): string {
  return {
    order_as_is: 'Commander tel quel',
    order_with_changes: 'Commander avec modification',
    ask_first: 'Demander avant',
    avoid: 'Éviter',
  }[action];
}

function safeOrderPriorityLabel(priority: SafeOrderModification['priority']): string {
  return {
    required: 'obligatoire',
    recommended: 'recommandé',
    optional: 'optionnel',
  }[priority];
}


function renderServerAssistantPanel(): string {
  const plan = getCurrentSafeOrderPlan();

  if (!plan) {
    return `
      <section class="server-assistant-panel server-assistant-card--empty">
        <div class="card__header card__header--wrap">
          <div>
            <p class="eyebrow">Assistant serveur</p>
            <h2>Questions prêtes à lire au restaurant</h2>
          </div>
          <div class="toolbar">
            <button class="ghost" disabled>Copier script</button>
            <button class="ghost" disabled>Lire à voix haute</button>
          </div>
        </div>
        <div class="safe-order-empty">
          <strong>Analyse un menu pour générer l’assistant serveur.</strong>
          <span>Les questions prioritaires seront regroupées en un script court, avec suivi des réponses.</span>
        </div>
      </section>
    `;
  }

  const assistant = buildServerAssistant(plan, {
    tone: serverAssistantTone,
    language: serverAssistantLanguage,
    urgency: serverAssistantUrgency,
  }, serverAnswers);
  const summary = assistant.summary;
  const statusClass = `status-badge--${summary.provisionalStatus}`;

  return `
    <section class="server-assistant-panel server-assistant-card--v11">
      <div class="card__header card__header--wrap">
        <div>
          <p class="eyebrow">Questions prioritaires</p>
          <h2>Assistant serveur · ${escapeHtml(languageName(serverAssistantLanguage))}</h2>
          <p class="muted">Lis les questions prioritaires et note les réponses pendant l’échange.</p>
        </div>
        <div class="toolbar">
          ${!selectedIds.size ? `<button class="primary" data-action="show-server-card">${icon('ZoomIn')}Montrer au serveur</button>` : ''}
          <button class="ghost" data-action="copy-server-assistant-main">Copier script</button>
          <button class="ghost" data-action="speak-server-assistant">Lire à voix haute</button>
        </div>
      </div>

      <details class="compact-action-drawer">
        <summary>Actions après échange</summary>
        <div class="actions">
          <button class="ghost" data-action="copy-server-assistant-compact">Copier la version courte</button>
          <button class="ghost" data-action="copy-server-assistant-emergency">Script urgence allergie</button>
          <button class="ghost" data-action="copy-server-answer-sheet">Copier les réponses</button>
          <button class="ghost" data-action="save-server-answer-sheet">Enregistrer les réponses</button>
          <button class="ghost danger-action" data-action="reset-server-answers" ${summary.answered ? '' : 'disabled'}>Effacer les réponses</button>
        </div>
      </details>

      ${currentRecord?.notes?.length ? `<details class="compact-action-drawer">
        <summary>Échanges enregistrés · ${currentRecord.notes.length}</summary>
        ${currentRecord.notes.map(note => `<pre>${escapeHtml(note)}</pre>`).join('')}
      </details>` : ''}
      <details class="compact-action-drawer assistant-settings" open>
        <summary>Langue et priorité</summary>
        <div class="server-assistant-controls">
          <label class="field field--compact">
            <span>Langue</span>
            <select id="serverAssistantLanguage">
              ${renderServerAssistantLanguageOptions()}
            </select>
          </label>
          <label class="field field--compact">
            <span>Ton</span>
            <select id="serverAssistantTone">
              ${renderServerAssistantToneOptions()}
            </select>
          </label>
          <label class="field field--compact">
            <span>Priorité</span>
            <select id="serverAssistantUrgency">
              ${renderServerAssistantUrgencyOptions()}
            </select>
          </label>
        </div>
      </details>

      <div class="server-assistant-summary server-assistant-summary--${summary.provisionalStatus}">
        <div>
          <span class="status-badge ${statusClass}">${statusLabel(summary.provisionalStatus)}</span>
          <strong>${escapeHtml(summary.verdict)}</strong>
          <small>${escapeHtml(summary.nextStep)}</small>
        </div>
        <div class="server-assistant-counters">
          <span>${summary.answered}/${summary.total} répondues</span>
          <span>${summary.unknown + summary.unanswered} à clarifier</span>
        </div>
      </div>

      ${serverAssistantStatus ? `<p class="sync-status" role="status" aria-live="polite">${escapeHtml(serverAssistantStatus)}</p>` : ''}

      <div class="server-assistant-layout">
        <details class="server-assistant-script server-assistant-script-drawer" open>
          <summary>À montrer au serveur</summary>
          <pre>${escapeHtml(assistant.mainScript.fullText)}</pre>
        </details>

        <div class="server-assistant-questions">
          <div class="server-assistant-script__title">
            <strong>Réponses du serveur</strong>
            <span>cocher pendant la discussion</span>
          </div>
          ${assistant.questions.map((question) => renderServerAssistantQuestion(question.id, question.text, question.original, question.priority, question.category, question.relatedChoiceName)).join('')}
        </div>
      </div>

      ${summary.riskQuestions.length ? `
        <div class="server-assistant-risk-box">
          <strong>Risques confirmés / modifications impossibles</strong>
          <ul>${summary.riskQuestions.map((question) => `<li>${escapeHtml(question.text)}</li>`).join('')}</ul>
        </div>
      ` : ''}
    </section>
  `;
}

function renderServerAssistantQuestion(
  questionId: string,
  text: string,
  original: string,
  priority: 'high' | 'medium' | 'low',
  category: string,
  relatedChoiceName?: string,
): string {
  const answer = serverAnswers[questionId] ?? 'unanswered';
  const originalBlock = text !== original ? `<small>Original FR : ${escapeHtml(original)}</small>` : '';
  const relatedBlock = relatedChoiceName ? `<em>${escapeHtml(relatedChoiceName)}</em>` : '';
  const values: ServerAnswerValue[] = ['confirmed_safe', 'confirmed_risk', 'not_possible', 'unknown'];

  return `
    <article class="server-question server-question--${priority} server-question--answer-${answer}">
      <div class="server-question__head">
        <span>${escapeHtml(priorityLabel(priority))}</span>
        <strong>${escapeHtml(categoryLabel(category))}</strong>
        ${relatedBlock}
      </div>
      <p>${escapeHtml(text)}</p>
      ${originalBlock}
      <div class="server-question__answers">
        <label class="field field--compact">
          <span>Réponse du serveur</span>
          <select data-action="server-answer-select" data-question-id="${escapeHtml(questionId)}">
            <option value="unanswered" ${answer === 'unanswered' ? 'selected' : ''}>Non répondu</option>
            ${values.filter((value) => value !== 'unanswered').map((value) => `<option value="${value}" ${answer === value ? 'selected' : ''}>${escapeHtml(answerValueLabel(value))}</option>`).join('')}
          </select>
        </label>
      </div>
    </article>
  `;
}

function renderServerAssistantLanguageOptions(): string {
  const languages: ServerAssistantLanguage[] = ['fr', 'en', 'es', 'it', 'de'];
  return languages.map((language) => `<option value="${language}" ${serverAssistantLanguage === language ? 'selected' : ''}>${escapeHtml(languageName(language))}</option>`).join('');
}

function renderServerAssistantToneOptions(): string {
  const labels: Record<ServerAssistantTone, string> = {
    polite: 'Poli / complet',
    short: 'Court / direct',
    allergy_urgent: 'Allergie urgente',
    strict_religious: 'Règle stricte',
  };
  return (Object.keys(labels) as ServerAssistantTone[]).map((tone) => `<option value="${tone}" ${serverAssistantTone === tone ? 'selected' : ''}>${escapeHtml(labels[tone])}</option>`).join('');
}

function renderServerAssistantUrgencyOptions(): string {
  const labels: Record<ServerAssistantUrgency, string> = {
    standard: 'Standard',
    allergy: 'Allergènes en priorité',
    religious: 'Religieux strict',
    dietary: 'Végétarien/vegan/santé',
  };
  return (Object.keys(labels) as ServerAssistantUrgency[]).map((urgency) => `<option value="${urgency}" ${serverAssistantUrgency === urgency ? 'selected' : ''}>${escapeHtml(labels[urgency])}</option>`).join('');
}

function priorityLabel(priority: 'high' | 'medium' | 'low'): string {
  return {
    high: 'priorité haute',
    medium: 'priorité normale',
    low: 'optionnel',
  }[priority];
}

function categoryLabel(category: string): string {
  return {
    allergen: 'allergène',
    cross_contamination: 'contamination',
    halal: 'halal',
    kosher: 'casher',
    vegan_vegetarian: 'végé/vegan',
    gluten: 'gluten',
    lactose: 'lactose',
    alcohol: 'alcool',
    pork: 'porc',
    sauce: 'sauce',
    composition: 'composition',
    modification: 'modification',
    general: 'général',
  }[category] ?? category;
}


function renderRestaurantCockpit(): string {
  const activeRestaurant = getActiveRestaurant();
  const restaurantPool = mergeRestaurantPools(restaurantMemories, restaurantRemoteMatches);
  const restaurantInsights = searchRestaurantInsights({
    query: settings.restaurantSearch,
    city: settings.restaurantCityFilter,
    onlyFavorites: settings.restaurantOnlyFavorites,
    sortBy: settings.restaurantSort,
    mode: settings.mode,
    activeProfile: getActiveProfile(),
    enabledProfiles: getEnabledProfiles(),
    localRestaurants: restaurantPool,
    learnedDishes,
    publicDb: publicDbCache,
    queuedContributions: communityQueue,
    maxResults: 18,
  });
  const activeInsight = activeRestaurant ? buildInsightForRestaurant(activeRestaurant) : null;
  const filtered = settings.restaurantSearch || settings.restaurantCityFilter || settings.restaurantOnlyFavorites;
  const editor = `
    <div class="restaurant-form">
      <label class="field">
        <span>Nom du restaurant</span>
        <input id="restaurantName" type="text" required value="${escapeHtml(restaurantDraft.name)}" placeholder="La Table du marché" />
      </label>
      <div class="split-fields">
        <label class="field">
          <span>Ville</span>
          <input id="restaurantCity" type="text" value="${escapeHtml(restaurantDraft.city)}" placeholder="Marseille" />
        </label>
        <label class="field">
          <span>Adresse</span>
          <input id="restaurantAddress" type="text" value="${escapeHtml(restaurantDraft.address)}" placeholder="12, rue du Port" />
        </label>
      </div>
      <label class="field">
        <span>Mes notes</span>
        <textarea id="restaurantNotes" rows="3" placeholder="Questions à poser, plats à retrouver…">${escapeHtml(restaurantDraft.notes)}</textarea>
      </label>
      <div class="actions">
        <button class="primary" data-action="save-restaurant">${icon(activeRestaurant ? 'Check' : 'Plus')}${activeRestaurant ? 'Enregistrer les modifications' : 'Ajouter le restaurant'}</button>
      </div>
    </div>`;

  return `
    ${orderPlanStatus ? `<p class="sync-status" role="status" aria-live="polite">${escapeHtml(orderPlanStatus)}</p>` : ''}
    <div class="restaurant-layout">
      <section class="restaurant-panel">
        ${activeInsight ? `
          <div class="restaurant-dashboard-title">
            <p class="eyebrow">Restaurant sélectionné</p>
            <button class="text-btn" data-action="new-restaurant">${icon('Plus', 16)} Nouvelle adresse</button>
          </div>
          ${renderActiveRestaurantDashboard(activeInsight)}
          <details class="restaurant-editor-drawer">
            <summary>Modifier cette adresse</summary>
            ${editor}
          </details>` : `
          <div class="pref-title">${icon('Store', 24)}<h2>Ajouter une adresse</h2></div>
          <p class="muted">${currentRecord
            ? 'Indique le nom du restaurant. Tu pourras ensuite lui associer le menu que tu viens d’analyser.'
            : 'Le nom suffit. Tes prochains menus seront associés à cette adresse tant qu’elle reste sélectionnée.'}</p>
          ${editor}`}
      </section>
      <section class="restaurant-panel">
        <div class="restaurant-dashboard-title">
          <div class="pref-title">${icon('MapPin', 23)}<h2>Mon carnet</h2></div>
          ${backendConfigured ? '<button class="text-btn" data-action="sync-restaurants">Synchroniser</button>' : ''}
        </div>
        ${restaurantInsights.length || filtered || backendConfigured ? `
          <div class="restaurant-searchbar">
            <label class="field">
              <span>Rechercher un restaurant, un plat ou une note</span>
              <input id="restaurantSearch" type="search" value="${escapeHtml(settings.restaurantSearch)}" placeholder="Pizza, terrasse, brunch…" />
            </label>
            ${backendConfigured ? '<button class="ghost" data-action="restaurant-remote-search">Chercher en ligne</button>' : ''}
          </div>
          <details class="compact-action-drawer restaurant-filters">
            <summary>Trier et filtrer${settings.restaurantOnlyFavorites ? ' · Favoris' : ''}${settings.restaurantCityFilter ? ` · ${escapeHtml(settings.restaurantCityFilter)}` : ''}</summary>
            <div class="restaurant-filter-grid">
              <label class="field">
                <span>Ville ou adresse</span>
                <input id="restaurantCityFilter" type="search" value="${escapeHtml(settings.restaurantCityFilter)}" placeholder="Marseille" />
              </label>
              <label class="field">
                <span>Trier par</span>
                <select id="restaurantSort">${renderRestaurantSortOptions()}</select>
              </label>
              <label class="toggle">
                <input id="restaurantOnlyFavorites" type="checkbox" ${settings.restaurantOnlyFavorites ? 'checked' : ''} />
                Favoris
              </label>
            </div>
          </details>` : ''}
        ${restaurantInsights.length ? `<div class="restaurant-list">${restaurantInsights.map(renderRestaurantInsightCard).join('')}</div>`
          : filtered ? '<p class="muted">Aucune adresse ne correspond. Essaie un autre nom ou élargis les filtres.</p>'
          : `<div class="restaurant-welcome">
              <span>${icon('BookOpen', 32)}</span>
              <h3>Ta première bonne adresse</h3>
              <p class="muted">Ajoute un restaurant pour retrouver ses menus, garder tes notes et marquer tes favoris.</p>
              ${currentRecord
                ? `<a class="text-btn" href="#/results">${icon('FileText')} Revoir le menu actuel ${icon('ArrowRight', 16)}</a>`
                : `<a class="ghost" href="#/scanner">${icon('ScanLine')} Scanner un menu</a>`}
            </div>`}
      </section>
    </div>
  `;
}

function renderRestaurantSortOptions(): string {
  const options: Array<[AppSettings['restaurantSort'], string]> = [
    ['smart', 'Pertinence'],
    ['recent', 'Récents'],
    ['safe', 'Meilleurs pour le profil'],
    ['name', 'Nom A-Z'],
  ];
  return options.map(([value, label]) => `<option value="${value}" ${settings.restaurantSort === value ? 'selected' : ''}>${label}</option>`).join('');
}

function renderActiveRestaurantDashboard(insight: ReturnType<typeof buildRestaurantInsight>): string {
  const { restaurant, compatibility } = insight;
  const address = [restaurant.address, restaurant.city].filter(Boolean).join(' · ');
  const attached = currentRecord?.restaurant?.id === restaurant.id;
  const suggestions = !attached ? [] : settings.mode === 'group'
    ? buildGroupSuggestions(groupRows.filter((row) => row.blockedCount === 0 && row.aggregateStatus !== 'blocked'), 4)
    : buildSingleSuggestions(results.filter((result) => result.status !== 'blocked'), 4);
  const choices = attached
    ? suggestions.map(({ itemName, status }) => ({ name: itemName, status }))
    : compatibility.bestDishes.slice(0, 4);
  return `
    <div class="restaurant-dashboard-main">
      <div class="restaurant-dashboard-title">
        <h2>${escapeHtml(restaurant.name)}</h2>
        <button class="icon-btn" data-action="toggle-active-restaurant-favorite" aria-label="Favori" aria-pressed="${Boolean(restaurant.favorite)}">${icon('Heart')}</button>
      </div>
      ${address ? `<p class="muted">${escapeHtml(address)}</p>` : ''}
      ${restaurant.notes ? `<p class="restaurant-notes">${escapeHtml(restaurant.notes)}</p>` : ''}
      <div class="restaurant-menu-link">
        ${attached ? `
          <strong class="pref-title">${icon('Check')} Menu associé</strong>
          <div class="actions">
            <a class="primary" href="#/results">Voir les résultats ${icon('ArrowRight', 16)}</a>
            <button class="ghost" data-action="copy-order-plan">Copier la commande</button>
          </div>`
          : currentRecord ? `
          <strong>Menu actuel · ${results.length} plat${results.length > 1 ? 's' : ''}</strong>
          ${currentRecord.restaurant ? `<small>Ce menu est actuellement associé à ${escapeHtml(currentRecord.restaurant.name)}.</small>` : ''}
          <button class="primary" data-action="attach-restaurant-scan">${icon('MapPin', 17)} ${currentRecord.restaurant ? 'Déplacer ce menu ici' : 'Associer le menu actuel'}</button>`
          : `<a class="primary" href="#/scanner">${icon('ScanLine')} Scanner un menu ici</a>`}
      </div>
      ${choices.length ? `
        <h3>${attached ? 'Suggestions du menu actuel' : 'Plats déjà répertoriés'}</h3>
        ${choices.map((dish) => `<div class="restaurant-dashboard-title">
          <span>${escapeHtml(dish.name)}</span>
          <span class="status-badge status-badge--${dish.status}">${statusLabel(dish.status)}</span>
        </div>`).join('')}
        <small>En cas d’allergie, confirme les ingrédients et les risques de contamination sur place.</small>`
        : attached || compatibility.total ? '<p class="muted">Aucun plat à suggérer avec les critères actuels.</p>' : ''}
      <div class="actions">
        <button class="ghost" data-action="restaurant-i-am-here">${icon('MapPin', 16)} Enregistrer une visite</button>
        ${insight.knownDishes.length ? '<button class="ghost" data-action="restaurant-copy-known-menu">Copier les plats répertoriés</button>' : ''}
        <button class="text-btn" data-action="clear-restaurant">Désélectionner</button>
      </div>
    </div>
  `;
}

function renderRestaurantInsightCard(insight: ReturnType<typeof buildRestaurantInsight>): string {
  const { restaurant, knownDishes } = insight;
  const id = escapeHtml(restaurant.id);
  const isActive = restaurant.id === activeRestaurantId;
  const address = [restaurant.address, restaurant.city].filter(Boolean).join(' · ');
  const latest = history.find((scan) => scan.restaurant?.id === restaurant.id);
  const scanCount = history.filter((scan) => scan.restaurant?.id === restaurant.id).length;
  const dishCount = latest?.results.length ?? 0;
  const saved = restaurantMemories.some((item) => item.id === restaurant.id);
  return `
    <article class="restaurant-smart-card ${isActive ? 'restaurant-smart-card--active' : ''}">
      <div class="editor-row">
        <button class="restaurant-smart-card__main" data-action="load-restaurant" data-restaurant-id="${id}" aria-pressed="${isActive}">
          <span class="restaurant-smart-info">
            <strong>${escapeHtml(restaurant.name)}</strong>
            ${address ? `<small>${escapeHtml(address)}</small>` : ''}
            <em>${isActive ? 'Sélectionné · ' : saved ? '' : 'Suggestion · '}${scanCount ? `${scanCount} menu${scanCount > 1 ? 's' : ''}` : 'Aucun menu associé'}${restaurant.visitCount ? ` · ${restaurant.visitCount} visite${restaurant.visitCount > 1 ? 's' : ''}` : ''}</em>
          </span>
        </button>
        <button class="icon-btn" data-action="toggle-restaurant-favorite-id" data-restaurant-id="${id}" aria-pressed="${Boolean(restaurant.favorite)}" aria-label="${escapeHtml(restaurant.name)} en favori">${icon('Heart')}</button>
      </div>
      <div class="restaurant-smart-actions">
        ${!isActive ? `<button class="ghost" data-action="load-restaurant" data-restaurant-id="${id}">${saved ? 'Choisir' : 'Ajouter'}</button>` : ''}
        ${latest ? `<button class="ghost" data-action="load-history" data-record-id="${escapeHtml(latest.id)}">${icon('History', 16)} Dernier menu · ${dishCount} plat${dishCount > 1 ? 's' : ''}</button>` : ''}
        ${knownDishes.length ? `<button class="ghost" data-action="restaurant-load-known-menu-id" data-restaurant-id="${id}">Analyser ${knownDishes.length} plat${knownDishes.length > 1 ? 's connus' : ' connu'}</button>` : ''}
        ${!latest && isActive ? `<a class="ghost" href="#/scanner">${icon('ScanLine', 16)} Scanner ici</a>` : ''}
        ${saved ? `<button class="icon-btn danger-action" data-action="forget-restaurant" data-restaurant-id="${id}" aria-label="Oublier ${escapeHtml(restaurant.name)}">${icon('Trash2', 17)}</button>` : ''}
      </div>
    </article>
  `;
}

function mergeRestaurantPools(local: RestaurantMemory[], remote: RestaurantMemory[]): RestaurantMemory[] {
  const byKey = new Map<string, RestaurantMemory>();
  for (const item of [...remote, ...local]) {
    const key = normalizeText([item.name, item.city, item.address].filter(Boolean).join(' | '));
    const current = byKey.get(key);
    if (!current || item.favorite || new Date(item.updatedAt).getTime() > new Date(current.updatedAt).getTime()) {
      byKey.set(key, item);
    }
  }
  return Array.from(byKey.values());
}


function renderCommunityPanel(): string {
  const cached = publicDbCache;
  const cachedDishes = cached?.dishes ?? [];
  const preview = communitySearch.trim() ? publicSearchResults : cachedDishes.slice(0, 8);
  const queuePreview = communityQueue;
  const pendingLocal = communityQueue.filter((item) => item.status === 'queued').length;
  const pushedLocal = communityQueue.filter((item) => item.status !== 'queued').length;
  const activeTab = getCommunityTab();

  return `
    <section class="community-panel">
      <div class="card__header card__header--wrap">
        <div>
          <p class="eyebrow">Contributions</p>
          <h2>${backendConfigured ? 'Base publique sans profil utilisateur' : 'Corrections anonymisées'}</h2>
        </div>
      </div>

      <div class="privacy-notice">
        <strong>${backendConfigured ? 'Données partagées' : 'Données locales'}</strong>
        <span>${backendConfigured
          ? 'Seuls le plat, le restaurant, la localisation optionnelle, et les ingrédients sont envoyés lors de la synchronisation. Les notes privées, le profil et l’historique restent sur cet appareil.'
          : 'Les corrections restent dans ce navigateur jusqu’à un export ou un envoi manuel. Le profil, les allergies personnelles et l’historique ne sont jamais inclus dans cet export.'}</span>
      </div>

      <nav class="section-tabs community-tabs" aria-label="Sections communautaires">
        <a href="#/community/local" class="section-tab ${activeTab === 'local' ? 'section-tab--active' : ''}" ${activeTab === 'local' ? 'aria-current="page"' : ''}>Mes corrections · ${communityQueue.length}</a>
        <a href="#/community/public" class="section-tab ${activeTab === 'public' ? 'section-tab--active' : ''}" ${activeTab === 'public' ? 'aria-current="page"' : ''}>Base publique · ${cached?.stats.contributions ?? 0}</a>
      </nav>

      <details class="compact-action-drawer">
        <summary>Synchronisation et export</summary>
        <div class="actions">
          ${backendConfigured ? `
            <button class="ghost" data-action="community-sync">Synchroniser</button>
            <button class="ghost" data-action="community-fetch-db">Actualiser la base</button>
          ` : ''}
          <button class="ghost" data-action="community-import-public-db" ${cachedDishes.length ? '' : 'disabled'}>Importer dans la mémoire</button>
          <button class="ghost" data-action="community-export-json" ${(activeTab === 'local' ? communityQueue.length : cachedDishes.length) ? '' : 'disabled'}>
            ${activeTab === 'local' ? 'Exporter mes contributions' : 'Exporter la base publique'} en JSON
          </button>
          <button class="ghost danger-action" data-action="community-clear-queue" ${communityQueue.length ? '' : 'disabled'}>Vider la file</button>
        </div>
      </details>

      ${communityStatus ? `<p class="sync-status" role="status" aria-live="polite">${escapeHtml(communityStatus)}</p>` : ''}

      <div class="community-content">
        ${activeTab === 'local' ? `
          <article class="community-column">
            <div class="card__header card__header--compact">
              <div>
                <p class="eyebrow">File locale</p>
                <h3>${pendingLocal} en attente · ${pushedLocal} envoyée${pushedLocal > 1 ? 's' : ''}</h3>
              </div>
            </div>
            ${queuePreview.length ? `<div class="community-list">${queuePreview.map(renderCommunityContributionItem).join('')}</div>` : '<p class="muted">Aucune correction préparée. Analyse un plat puis utilise “Préparer le partage”.</p>'}
          </article>
        ` : `
          <article class="community-column">
            <div class="card__header card__header--compact">
              <div>
                <p class="eyebrow">Base publique en cache</p>
                <h3>${communitySearch.trim() ? `${publicSearchResults.length} résultat${publicSearchResults.length > 1 ? 's' : ''}` : 'Plats disponibles'}</h3>
              </div>
              <input id="communitySearch" type="search" value="${escapeHtml(communitySearch)}" placeholder="chercher burger, pizza, restaurant…" />
            </div>
            ${preview.length ? `<div class="community-list">${preview.map(renderCommunityContributionItem).join('')}</div>` : `<p class="muted">${communitySearch.trim() ? 'Aucun plat ne correspond à cette recherche.' : backendConfigured ? 'Actualise la base publique pour afficher les plats validés.' : 'Aucune base publique n’est disponible sur cet appareil.'}</p>`}
          </article>
        `}
      </div>
    </section>
  `;
}

function getCommunityTab(): 'local' | 'public' {
  return window.location.hash.replace(/^#\/?/, '').split('/')[1] === 'public' ? 'public' : 'local';
}

function renderCommunityContributionItem(item: PublicDishContribution): string {
  const summary = summarizeContribution(item);
  return `
    <div class="community-item community-item--${item.status}">
      <div>
        <strong>${escapeHtml(item.dishName)}</strong>
        <small>${escapeHtml([item.restaurantName, item.restaurantCity].filter(Boolean).join(' · ') || 'Restaurant non renseigné')}</small>
        <span>${escapeHtml(summary)}</span>
        ${getCommunityTab() === 'local' ? renderCloudSend(item) : ''}
      </div>
      <em>${escapeHtml(communityStatusLabel(item.status))}</em>
    </div>
  `;
}

function communityStatusLabel(status: PublicDishContribution['status']): string {
  return {
    queued: 'file locale',
    pending_review: 'en modération',
    community_verified: 'vérifié communauté',
    trusted: 'trusted',
    rejected: 'rejeté',
    deprecated: 'obsolète',
  }[status];
}


function renderModerationPanel(): string {
  const sourceItems = getModerationSourceItems();
  const filteredItems = filterModerationItems(sourceItems);
  const reviews = buildModerationReviews(filteredItems).slice(0, 30);
  const summary = buildModerationSummary(sourceItems);
  const duplicateClusters = findContributionDuplicateClusters(filteredItems).slice(0, 8);

  return `
    <section class="card moderation-card">
      <div class="card__header card__header--wrap">
        <div>
          <p class="eyebrow">Modération et qualité</p>
          <h2>Valider, rejeter ou fusionner avant export public</h2>
        </div>
        <div class="toolbar">
          <button class="ghost" data-action="moderation-load">Charger contributions</button>
          <button class="ghost" data-action="moderation-load-cache" ${(publicDbCache?.dishes.length || communityQueue.length) ? '' : 'disabled'}>Utiliser cache/local</button>
          <button class="ghost" data-action="moderation-apply-safe-batch" ${reviews.length ? '' : 'disabled'}>Appliquer recos sûres</button>
        </div>
      </div>

      <div class="quality-notice">
        <strong>But :</strong>
        <span>Les contributions restent en attente, les doublons sont signalés et seules les données anonymisées validées peuvent rejoindre la base publique.</span>
      </div>

      <div class="moderation-stats">
        <div><strong>${summary.total}</strong><span>Total</span><small>${summary.pending} à revoir</small></div>
        <div><strong>${summary.verified + summary.trusted}</strong><span>Validées</span><small>${summary.trusted} trusted · ${summary.verified} communautaires</small></div>
        <div><strong>${summary.blockers}</strong><span>Bloquants</span><small>${summary.warnings} avertissement(s)</small></div>
        <div><strong>${summary.duplicateClusters}</strong><span>Doublons</span><small>confiance moyenne ${summary.averageTrust}/100</small></div>
      </div>

      <div class="moderation-tools">
        <select id="moderationFilter" aria-label="Filtre modération">
          ${renderModerationFilterOptions()}
        </select>
        <input id="moderationSearch" type="search" value="${escapeHtml(moderationSearch)}" placeholder="chercher plat, ville, restaurant, ingrédient…" />
      </div>

      ${moderationStatus ? `<p class="sync-status">${escapeHtml(moderationStatus)}</p>` : ''}

      <div class="moderation-layout">
        <article class="moderation-column moderation-column--wide">
          <div class="card__header card__header--compact">
            <div>
              <p class="eyebrow">Queue de review</p>
              <h3>${reviews.length ? `${reviews.length} contribution(s) affichée(s)` : 'Aucune contribution à afficher'}</h3>
            </div>
          </div>
          ${reviews.length ? `<div class="moderation-list">${reviews.map(renderModerationReviewCard).join('')}</div>` : '<p class="muted">Clique sur “Charger contributions”. Si le backend est hors ligne, utilise le cache public/local.</p>'}
        </article>

        <article class="moderation-column">
          <div class="card__header card__header--compact">
            <div>
              <p class="eyebrow">Doublons / fusion</p>
              <h3>${duplicateClusters.length ? `${duplicateClusters.length} cluster(s)` : 'Aucun doublon filtré'}</h3>
            </div>
          </div>
          ${duplicateClusters.length ? `<div class="duplicate-list">${duplicateClusters.map(renderDuplicateClusterCard).join('')}</div>` : '<p class="muted">Les doublons sont groupés par plat + restaurant + ville/adresse. La fusion conserve l’entrée la plus fiable et obsolète les autres.</p>'}
        </article>
      </div>
    </section>
  `;
}

function renderModerationFilterOptions(): string {
  const options: Array<[typeof moderationFilter, string]> = [
    ['pending_review', 'À modérer'],
    ['needs_review', 'Problèmes qualité'],
    ['duplicates', 'Doublons'],
    ['community_verified', 'Vérifiés'],
    ['trusted', 'Trusted'],
    ['rejected', 'Rejetés'],
    ['deprecated', 'Obsolètes'],
    ['all', 'Tout'],
  ];
  return options.map(([value, label]) => `<option value="${value}" ${moderationFilter === value ? 'selected' : ''}>${label}</option>`).join('');
}

function renderModerationReviewCard(review: ModerationReview): string {
  const item = review.contribution;
  const ingredients = item.ingredientIds.map((id) => getIngredientById(id)).filter((ingredient): ingredient is Ingredient => Boolean(ingredient)).map(ingredientDisplayLabel).slice(0, 12);
  const issueHtml = review.issues.length
    ? review.issues.map((issue) => `<li class="quality-issue quality-issue--${issue.severity}"><strong>${escapeHtml(qualityIssueSeverityLabel(issue.severity))}</strong>${escapeHtml(issue.message)}</li>`).join('')
    : '<li class="quality-issue quality-issue--info"><strong>OK</strong>Aucun problème évident détecté.</li>';
  const recommendedLabel = `${communityStatusLabel(review.recommendedStatus)} · ${review.recommendedTrustScore}/100`;

  return `
    <article class="moderation-item moderation-item--${item.status}">
      <div class="moderation-item__top">
        <div>
          <strong>${escapeHtml(item.dishName)}</strong>
          <small>${escapeHtml([item.restaurantName, item.restaurantCity].filter(Boolean).join(' · ') || 'Restaurant non renseigné')}</small>
        </div>
        <div class="trust-badge">
          <span>${escapeHtml(communityStatusLabel(item.status))}</span>
          <strong>${item.trustScore}/100</strong>
        </div>
      </div>

      <div class="ingredient-mini-list">
        ${ingredients.length ? ingredients.map((label) => `<span>${escapeHtml(label)}</span>`).join('') : '<span>composition vide</span>'}
      </div>

      <ul class="quality-list">${issueHtml}</ul>

      <div class="moderation-meta">
        <span>Source : ${escapeHtml(item.sourceType)}${item.sourceLabel ? ` · ${escapeHtml(item.sourceLabel)}` : ''}</span>
        <span>Reco : <strong>${escapeHtml(recommendedLabel)}</strong></span>
        ${item.moderationNotes ? `<span>Notes modération : ${escapeHtml(item.moderationNotes)}</span>` : ''}
      </div>

      <div class="actions moderation-actions">
        <button class="primary" data-action="moderation-apply-recommendation" data-contribution-id="${escapeHtml(item.id)}" data-status="${review.recommendedStatus}" data-trust="${review.recommendedTrustScore}">Appliquer reco</button>
        <button class="ghost" data-action="moderation-set-status" data-contribution-id="${escapeHtml(item.id)}" data-status="community_verified">Vérifier</button>
        <button class="ghost" data-action="moderation-set-status" data-contribution-id="${escapeHtml(item.id)}" data-status="trusted">Trusted</button>
        <button class="ghost" data-action="moderation-set-status" data-contribution-id="${escapeHtml(item.id)}" data-status="rejected">Rejeter</button>
        <button class="ghost" data-action="moderation-set-status" data-contribution-id="${escapeHtml(item.id)}" data-status="deprecated">Obsolète</button>
        <button class="ghost" data-action="moderation-copy-summary" data-contribution-id="${escapeHtml(item.id)}">Copier fiche</button>
      </div>
    </article>
  `;
}

function renderDuplicateClusterCard(cluster: ContributionDuplicateCluster): string {
  const ingredients = cluster.unionIngredientIds.map((id) => getIngredientById(id)).filter((ingredient): ingredient is Ingredient => Boolean(ingredient)).map(ingredientDisplayLabel).slice(0, 10);
  return `
    <article class="duplicate-card">
      <div class="duplicate-card__top">
        <strong>${escapeHtml(cluster.label)}</strong>
        <em>${cluster.items.length} entrées · ${cluster.conflictCount} différence(s)</em>
      </div>
      <div class="ingredient-mini-list">
        ${ingredients.length ? ingredients.map((label) => `<span>${escapeHtml(label)}</span>`).join('') : '<span>aucun ingrédient consolidé</span>'}
      </div>
      <div class="duplicate-members">
        ${cluster.items.slice(0, 5).map((item) => `<span>${escapeHtml(item.dishName)} · ${escapeHtml(communityStatusLabel(item.status))} · ${item.trustScore}/100</span>`).join('')}
      </div>
      <button class="ghost" data-action="moderation-merge-cluster" data-cluster-key="${escapeHtml(cluster.key)}">Fusionner ce cluster</button>
    </article>
  `;
}

function qualityIssueSeverityLabel(severity: 'blocker' | 'warning' | 'info'): string {
  return {
    blocker: 'Bloquant',
    warning: 'Attention',
    info: 'Info',
  }[severity];
}

function getModerationSourceItems(): PublicDishContribution[] {
  if (moderationItems.length) return moderationItems;
  const fromCache = publicDbCache?.dishes ?? [];
  return [...communityQueue, ...fromCache].filter((item, index, all) => all.findIndex((candidate) => candidate.id === item.id) === index);
}

function filterModerationItems(items: PublicDishContribution[]): PublicDishContribution[] {
  const normalizedSearch = normalizeText(moderationSearch);
  const duplicateIds = moderationFilter === 'duplicates'
    ? new Set(findContributionDuplicateClusters(items).flatMap((cluster) => cluster.items.map((item) => item.id)))
    : new Set<string>();

  return items.filter((item) => {
    const matchesFilter = moderationFilter === 'all'
      || (moderationFilter === 'needs_review' && buildModerationReviews([item]).some((review) => review.issues.some((issue) => issue.severity !== 'info')))
      || (moderationFilter === 'duplicates' && duplicateIds.has(item.id))
      || item.status === moderationFilter;
    if (!matchesFilter) return false;
    if (!normalizedSearch) return true;
    return normalizeText([
      item.dishName,
      item.restaurantName,
      item.restaurantCity,
      item.restaurantAddress,
      item.sourceLabel,
      item.notes,
      item.ingredientIds.join(' '),
      item.aliases.join(' '),
    ].filter(Boolean).join(' ')).includes(normalizedSearch);
  });
}

function renderGroupProfilePicker(): string {
  return `
    <details class="group-picker" open>
      <summary>Profils inclus dans le scan groupe</summary>
      <div class="profile-pill-list">
        ${profiles.map((profile) => `
          <label class="profile-pill">
            <input type="checkbox" data-kind="group-profile" value="${escapeHtml(profile.id ?? '')}" ${profile.id === settings.activeProfileId ? 'disabled' : ''} ${settings.enabledProfileIds.includes(profile.id ?? '') ? 'checked' : ''} />
            <span style="--profile-color:${escapeHtml(profile.color ?? '#74f7b0')}">${escapeHtml(profile.name)}</span>
          </label>
        `).join('')}
      </div>
    </details>
  `;
}

function renderCheckbox(
  kind: 'rule' | 'allergen' | 'intolerance',
  value: string,
  label: string,
  checked: boolean,
  hint: string,
  showHint = true,
): string {
  return `
    <label class="check-card" title="${escapeHtml(hint)}">
      <input type="checkbox" data-kind="${kind}" value="${escapeHtml(value)}" ${checked ? 'checked' : ''} />
      <span>${escapeHtml(label)}</span>
      ${showHint ? `<small>${escapeHtml(hint)}</small>` : ''}
    </label>
  `;
}


function renderIngredientBadges(ingredients: Ingredient[], limit = 18): string {
  if (ingredients.length === 0) {
    return '<span class="ingredient-badge ingredient-badge--unknown">Composition inconnue</span>';
  }

  const visible = ingredients.slice(0, limit);
  const rest = ingredients.length - visible.length;
  return [
    ...visible.map((ingredient) => {
      const risk = getIngredientRiskLevel(ingredient);
      return `<span class="ingredient-badge ingredient-badge--${risk}" title="${escapeHtml(ingredient.tags.join(', '))}">${escapeHtml(ingredient.names[0])}</span>`;
    }),
    rest > 0 ? `<span class="ingredient-badge ingredient-badge--unknown">+${rest}</span>` : '',
  ].filter(Boolean).join('');
}

function renderLearningModal(draft: LearningDraft): string {
  const selectedIngredients = draft.selectedIngredientIds
    .map((id) => getIngredientById(id))
    .filter((ingredient): ingredient is Ingredient => Boolean(ingredient));

  return `
    <div class="modal-backdrop">
      <div class="learning-modal" id="learningDialog" role="dialog" aria-modal="true" aria-labelledby="learningDialogTitle" tabindex="-1">
        <div class="modal-header">
          <div>
            <p class="eyebrow">Correction guidée</p>
            <h2 id="learningDialogTitle">${escapeHtml(draft.dishName)}</h2>
            <p class="muted">Sélectionne la composition réelle du plat. Cette mémoire passera avant les estimations automatiques aux prochains scans.</p>
          </div>
          <button class="icon-button" data-action="learning-close" aria-label="Fermer">×</button>
        </div>

        <div class="learning-layout">
          <section class="learning-panel learning-panel--main">
            <label class="field">
              <span>Restaurant / enseigne optionnel</span>
              <input id="learningRestaurant" type="text" value="${escapeHtml(draft.restaurantName)}" placeholder="Ex : O'Tacos Aubagne, cantine, menu maison…" />
            </label>

            <label class="field">
              <span>Alias du plat</span>
              <input id="learningAliases" type="text" value="${escapeHtml(draft.aliasesText)}" placeholder="noms OCR alternatifs, séparés par virgules" />
            </label>

            <label class="field">
              <span>Rechercher un ingrédient / allergène / tag</span>
              <input id="learningSearch" type="search" value="${escapeHtml(draft.ingredientSearch)}" placeholder="porc, fromage, gluten, halal, sauce, friture…" autocomplete="off" />
            </label>

            <div class="quick-packs">
              ${LEARNING_PACKS.map((pack) => `<button class="chip" data-action="learning-pack" data-pack-id="${escapeHtml(pack.id)}">${escapeHtml(pack.label)}</button>`).join('')}
            </div>

            <div class="ingredient-search-results">
              ${renderIngredientSearchResults(draft)}
            </div>
          </section>

          <aside class="learning-panel">
            <h3>Composition sélectionnée</h3>
            <div class="selected-ingredients">
              ${selectedIngredients.length ? selectedIngredients.map((ingredient) => renderSelectedIngredient(ingredient)).join('') : '<p class="muted">Aucun ingrédient sélectionné. Ajoute au moins un élément pour apprendre le plat.</p>'}
            </div>

            ${draft.missingTerms.length ? `
              <details class="missing-box" open>
                <summary>Termes OCR non interprétés</summary>
                <p>${draft.missingTerms.map(escapeHtml).join(', ')}</p>
              </details>
            ` : ''}

            <label class="field">
              <span>Notes de source</span>
              <textarea id="learningNotes" rows="5" placeholder="Ex : confirmé par le serveur, sauce sans alcool, cuisson séparée…">${escapeHtml(draft.notes)}</textarea>
            </label>

            <div class="modal-actions">
              <button class="ghost" data-action="learning-clear">Vider ingrédients</button>
              <button class="ghost" data-action="learning-close">Annuler</button>
              <button class="primary" data-action="learning-save" ${draft.selectedIngredientIds.length ? '' : 'disabled'}>Sauvegarder correction</button>
            </div>
          </aside>
        </div>
      </div>
    </div>
  `;
}

function renderIngredientSearchResults(draft: LearningDraft): string {
  const selected = new Set(draft.selectedIngredientIds);
  const matches = searchIngredients(draft.ingredientSearch, 48).filter((ingredient) => !selected.has(ingredient.id));

  if (matches.length === 0) {
    return '<p class="muted">Aucun ingrédient trouvé. Essaie un terme plus simple : lait, porc, gluten, sauce, friture, vin…</p>';
  }

  return matches.map((ingredient) => {
    const risk = getIngredientRiskLevel(ingredient);
    return `
      <button class="ingredient-option ingredient-option--${risk}" data-action="learning-add-ingredient" data-ingredient-id="${escapeHtml(ingredient.id)}">
        <strong>${escapeHtml(ingredient.names[0])}</strong>
        <span>${escapeHtml(ingredient.category)}</span>
        <small>${escapeHtml(ingredient.tags.slice(0, 5).join(' · '))}</small>
      </button>
    `;
  }).join('');
}

function renderSelectedIngredient(ingredient: Ingredient): string {
  const risk = getIngredientRiskLevel(ingredient);
  return `
    <button class="selected-ingredient selected-ingredient--${risk}" data-action="learning-remove-ingredient" data-ingredient-id="${escapeHtml(ingredient.id)}" title="Retirer ${escapeHtml(ingredientDisplayLabel(ingredient))}">
      <span>${escapeHtml(ingredient.names[0])}</span>
      <small>${escapeHtml(ingredient.category)}</small>
      <strong>×</strong>
    </button>
  `;
}

function renderResultCard(result: AnalysisResult): string {
  const ingredients = result.matchedDish.ingredients;
  const lookup = offLookups[result.menuItem.id];
  const primaryReason = result.reasons[0]?.message ?? 'Aucun conflit détecté dans le texte.';

  return `
    <article class="dish-entry">
      ${selectionControl(result.menuItem, result.status, selectedIds.has(result.menuItem.id))}
    <details class="result result--${result.status}">
      <summary class="result-summary-row">
        <div>
          <span class="status-badge status-badge--${result.status}">${statusLabel(result.status)}</span>
          <h3>${escapeHtml(result.menuItem.rawName)} ${result.menuItem.price ? `<em>${escapeHtml(result.menuItem.price)}</em>` : ''}</h3>
          ${renderNutritionBadge(result.menuItem)}
          ${result.menuItem.section ? `<span class="section-pill">${escapeHtml(result.menuItem.section)}</span>` : ''}
          <p>${escapeHtml(primaryReason)}</p>
        </div>
        <div class="confidence"><strong>${confidenceLabel(result.confidence)}</strong><small>niveau de confiance</small></div>
      </summary>

      <div class="result__body">
        ${result.menuItem.description ? `<p class="muted">${escapeHtml(result.menuItem.description)}</p>` : ''}
        <div class="result__meta">${{
          'dish-db': 'Recette type estimée', 'learned-db': 'Correction mémorisée', 'ingredient-keywords': 'Ingrédients lus sur le menu',
          internet: 'Source externe', manual: 'Saisie manuelle', none: 'Recette non identifiée'
        }[result.matchedDish.matchedBy]}</div>
        <div class="ingredient-strip">${renderIngredientBadges(ingredients)}</div>
        ${result.matchedDish.sourceNotes?.length ? `<div class="source-notes">${result.matchedDish.sourceNotes.map((note) => `<span>${escapeHtml(note)}</span>`).join('')}</div>` : ''}
        <ul class="reason-list">
          ${result.reasons.map((reason) => `<li class="reason reason--${reason.severity}">${escapeHtml(reason.message)}</li>`).join('')}
        </ul>
        ${result.askServerQuestions.length ? `
          <details class="questions">
            <summary>Questions à poser au restaurant</summary>
            <ul>${result.askServerQuestions.map((question) => `<li>${escapeHtml(question)}</li>`).join('')}</ul>
          </details>
        ` : ''}
        ${lookup ? `<div class="lookup-box">${lookup}</div>` : ''}
        <details class="compact-action-drawer result-actions-drawer">
          <summary>Corriger, partager ou chercher une source</summary>
          <div class="actions">
            <button class="ghost" data-action="learn-dish" data-item-id="${result.menuItem.id}">Corriger / apprendre</button>
            <button class="ghost" data-action="share-dish-public" data-item-id="${result.menuItem.id}">Préparer le partage</button>
            <button class="ghost" data-action="off-lookup" data-item-id="${result.menuItem.id}">Chercher sur Open Food Facts</button>
            <button class="ghost" data-action="copy-questions" data-item-id="${result.menuItem.id}">Copier les questions</button>
          </div>
        </details>
      </div>
    </details>
    </article>
  `;
}

function renderGroupRowCard(row: GroupAnalysisRow): string {
  const questions = uniqueStrings(row.results.flatMap((result) => result.askServerQuestions));
  const ingredients = row.results[0]?.matchedDish.ingredients ?? [];
  return `
    <article class="dish-entry">
      ${selectionControl(row.menuItem, row.aggregateStatus, selectedIds.has(row.menuItem.id))}
    <details class="result group-row result--${row.aggregateStatus}">
      <summary class="result-summary-row">
        <div>
          <span class="status-badge status-badge--${row.aggregateStatus}">${groupStatusLabel(row)}</span>
          <h3>${escapeHtml(row.menuItem.rawName)} ${row.menuItem.price ? `<em>${escapeHtml(row.menuItem.price)}</em>` : ''}</h3>
          ${renderNutritionBadge(row.menuItem)}
          ${row.menuItem.section ? `<span class="section-pill">${escapeHtml(row.menuItem.section)}</span>` : ''}
          <p>${escapeHtml(row.menuItem.description || `Sans conflit détecté pour ${row.safeCount} sur ${row.results.length} personnes.`)}</p>
        </div>
        <div class="mini-stats">
          <span class="dot dot--safe">${row.safeCount}</span>
          <span class="dot dot--caution">${row.cautionCount}</span>
          <span class="dot dot--blocked">${row.blockedCount}</span>
          <span class="dot dot--unknown">${row.unknownCount}</span>
        </div>
      </summary>
      <div class="result__body">
        <div class="ingredient-strip">${renderIngredientBadges(ingredients)}</div>
        <div class="profile-result-grid">${row.results.map(renderProfileDecision).join('')}</div>
        ${questions.length ? `
          <details class="questions">
            <summary>Questions groupe à poser au restaurant</summary>
            <ul>${questions.map((question) => `<li>${escapeHtml(question)}</li>`).join('')}</ul>
          </details>
        ` : ''}
        <details class="compact-action-drawer result-actions-drawer">
          <summary>Corriger ou partager ce plat</summary>
          <div class="actions">
            <button class="ghost" data-action="learn-dish" data-item-id="${row.menuItem.id}">Corriger / apprendre</button>
            <button class="ghost" data-action="share-dish-public" data-item-id="${row.menuItem.id}">Préparer le partage</button>
            <button class="ghost" data-action="copy-group-questions" data-item-id="${row.menuItem.id}">Copier les questions groupe</button>
          </div>
        </details>
      </div>
    </details>
    </article>
  `;
}

function renderProfileDecision(result: AnalysisResult, index: number): string {
  return `
    <details class="profile-decision profile-decision--${result.status}">
      <summary>
        <span>${escapeHtml(getEnabledProfiles()[index]?.name ?? 'Profil')}</span>
        <strong>${statusLabel(result.status)}</strong>
      </summary>
      <ul>${result.reasons.slice(0, 5).map((reason) => `<li>${escapeHtml(reason.message)}</li>`).join('')}</ul>
    </details>
  `;
}

function renderEmptyResults(): string {
  return `
    <div class="empty">
      <strong>Aucun plat ne correspond à ces filtres.</strong>
      <button class="ghost" data-action="clear-filters">Voir tous les plats</button>
    </div>
  `;
}

function renderHistoryItem(record: ScanRecord): string {
  const stats = record.groupRows ? buildGroupStats(record.groupRows) : buildStats(record.results);
  return `
    <div class="history-row"><button class="history-item" data-action="load-history" data-record-id="${escapeHtml(record.id)}">
      <b>${escapeHtml(record.restaurant?.name || record.results[0]?.menuItem.rawName || "Menu")}</b><span>${new Date(record.createdAt).toLocaleString('fr-FR')}</span>
      <strong>${record.groupRows ? `${record.groupRows.length} plats groupe` : `${record.results.length} plats`} · ${stats.blocked} bloqués · ${stats.caution} à vérifier</strong>
      <small>${escapeHtml(record.profile.name)} · ${sourceLabel(record.source)}</small>
    </button><button class="icon-btn danger-action" data-action="remove-scan" aria-label="Supprimer ce menu" data-record-id="${escapeHtml(record.id)}">${icon("Trash2",17)}</button></div>
  `;
}

function renderLearnedDishItem(dish: LearnedDish): string {
  return `
    <div class="memory-item">
      <div>
        <strong>${escapeHtml(dish.name)}</strong>
        <small>${escapeHtml(learnedDishToCsv(dish) || 'Aucun ingrédient connu')}</small>
        <span>${escapeHtml(dish.restaurantName || 'Toutes les adresses')} · ${dish.source === 'import' ? 'Communauté' : 'Correction'} · ${new Date(dish.updatedAt).toLocaleString('fr-FR')}</span>
      </div>
      <div class="memory-actions">
        <button class="ghost" data-action="edit-learned-dish" data-learned-id="${escapeHtml(dish.id)}">Modifier</button>
        <button class="ghost" data-action="share-learned-public" data-learned-id="${escapeHtml(dish.id)}">Partager</button>
        <button class="ghost" data-action="forget-learned-dish" data-learned-id="${escapeHtml(dish.id)}">Oublier</button>
      </div>
    </div>
  `;
}

function renderStatusOptions(value: AppSettings['statusFilter']): string {
  const options: { value: AppSettings['statusFilter']; label: string }[] = [
    { value: 'all', label: 'Tous statuts' },
    { value: 'safe', label: 'OK' },
    { value: 'caution', label: 'À vérifier' },
    { value: 'blocked', label: 'Bloqué' },
    { value: 'unknown', label: 'Inconnu' },
  ];
  return options.map((option) => `<option value="${option.value}" ${value === option.value ? 'selected' : ''}>${option.label}</option>`).join('');
}

function statusLabel(status: DecisionStatus): string {
  return {
    safe: 'Compatible',
    caution: 'À vérifier',
    blocked: 'À éviter',
    unknown: 'Inconnu',
  }[status];
}

function groupStatusLabel(row: GroupAnalysisRow): string {
  if (row.blockedCount > 0) return `À éviter pour ${row.blockedCount}/${row.results.length}`;
  if (row.cautionCount + row.unknownCount > 0) return `À vérifier pour ${row.cautionCount + row.unknownCount}/${row.results.length}`;
  return 'Aucun conflit détecté';
}

function confidenceLabel(confidence: AnalysisResult['confidence']): string {
  return {
    confirmed: 'confirmé',
    probable: 'probable',
    estimated: 'estimé',
    unknown: 'inconnu',
  }[confidence];
}

function sourceLabel(source: ScanRecord['source']): string {
  return {
    sample: 'Exemple',
    manual: 'Manuel',
    'image-ocr': 'Photo',
    pdf: 'PDF',
    camera: 'Caméra',
  }[source];
}

function buildStats(items: AnalysisResult[]) {
  return {
    safe: items.filter((item) => item.status === 'safe').length,
    caution: items.filter((item) => item.status === 'caution').length,
    blocked: items.filter((item) => item.status === 'blocked').length,
    unknown: items.filter((item) => item.status === 'unknown').length,
  };
}

function buildGroupStats(rows: GroupAnalysisRow[]) {
  return {
    safe: rows.filter((row) => row.aggregateStatus === 'safe').length,
    caution: rows.filter((row) => row.aggregateStatus === 'caution').length,
    blocked: rows.filter((row) => row.aggregateStatus === 'blocked').length,
    unknown: rows.filter((row) => row.aggregateStatus === 'unknown').length,
  };
}

function syncActiveProfileFromDom() {
  const active = getActiveProfile();
  const nameInput = document.querySelector<HTMLInputElement>('#profileName');
  const strictnessSelect = document.querySelector<HTMLSelectElement>('#strictness');
  const forbiddenInput = document.querySelector<HTMLInputElement>('#forbiddenTerms');
  const cautionInput = document.querySelector<HTMLInputElement>('#cautionTerms');
  const hasRuleControls = Boolean(document.querySelector('input[data-kind="rule"]'));
  const hasAllergenControls = Boolean(document.querySelector('input[data-kind="allergen"]'));
  const hasIntoleranceControls = Boolean(document.querySelector('input[data-kind="intolerance"]'));

  if (!nameInput && !strictnessSelect && !forbiddenInput && !cautionInput && !hasRuleControls && !hasAllergenControls && !hasIntoleranceControls) return;

  const updated: UserProfile = {
    ...active,
    name: nameInput ? (nameInput.value.trim() || DEFAULT_PROFILE.name) : active.name,
    strictness: (strictnessSelect?.value as Strictness) || active.strictness,
    rules: hasRuleControls ? getCheckedValues<RuleId>('rule', rules) : active.rules,
    allergens: hasAllergenControls ? getCheckedValues<AllergenId>('allergen', allergens) : active.allergens,
    intolerances: hasIntoleranceControls ? getCheckedValues<AllergenId>('intolerance', allergens) : active.intolerances,
    customForbiddenTerms: forbiddenInput ? splitTerms(forbiddenInput.value) : active.customForbiddenTerms,
    customCautionTerms: cautionInput ? splitTerms(cautionInput.value) : active.customCautionTerms,
  };

  if (hasAllergenControls) updated.severeAllergens = getCheckedValues<AllergenId>('severe', updated.allergens);
  profiles = profiles.map((profile) => profile.id === updated.id ? updated : profile);
  saveProfiles(profiles);
}

function getCheckedValues<T extends string>(kind: string, allowed: readonly T[]): T[] {
  const allowedSet = new Set<string>(allowed);
  return Array.from(document.querySelectorAll<HTMLInputElement>(`input[data-kind="${kind}"]:checked`))
    .map((input) => input.value)
    .filter((value): value is T => allowedSet.has(value));
}

function splitTerms(value: string): string[] {
  return value
    .split(',')
    .map((term) => term.trim())
    .filter(Boolean);
}

function confirmDestructive(message: string): boolean {
  return window.confirm(message);
}

function clearCurrentAnalysis() {
  results = [];
  groupRows = [];
  offLookups = {};
  if (menuText === currentRecord?.rawText) {
    resetReader();
    readerTab = 'photo';
  }
  currentRecord = null;
  selectedIds.clear();
  serverAnswers = {};
  serverAssistantStatus = '';
}

function analyzeCurrentMenu(source: ScanRecord['source'] = activeSource) {
  if (reading) return announce('Lecture en cours.');
  syncActiveProfileFromDom();
  syncRestaurantDraftFromDom();

  const items = parseMenuText(menuText);
  if (!items.length) {
    readError = 'Aucun plat reconnu. Saisis un plat par ligne, avec son prix si possible.';
    readerTab = 'text';
    navigateToView('scanner');
    return;
  }
  settings.statusFilter = 'all';
  settings.resultSearch = '';
  persistSettings();
  readError = '';
  offLookups = {};
  ocrReport = buildOcrAdvancedReport(menuText, items, selectedImageName || undefined);
  const activeProfile = getActiveProfile();
  const enabledProfiles = getEnabledProfiles();
  const activeRestaurant = getActiveRestaurant();
  results = analyzeMenuItems(items, activeProfile, activeRestaurant ?? undefined);
  groupRows = analyzeMenuForGroup(items, enabledProfiles, activeRestaurant ?? undefined);
  activeSource = source;
  selectedIds.clear();
  serverAnswers = {};
  serverAssistantStatus = '';

  currentRecord = {
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
    createdAt: new Date().toISOString(),
    source,
    imageName: selectedImageName || undefined,
    rawText: menuText,
    profile: activeProfile,
    profiles: enabledProfiles,
    restaurant: activeRestaurant ?? undefined,
    results,
    groupRows: settings.mode === 'group' ? groupRows : undefined,
  };

  if (items.length > 0) {
    saveScanRecord(currentRecord);
    history = loadHistory();
  }
  navigateToView('results');
}

async function syncLearningWithBackend() {
  if (!backendConfigured) {
    syncStatus = 'Aucun service de synchronisation n’est configuré. Les corrections restent sur cet appareil.';
    render();
    return;
  }
  syncStatus = 'Synchronisation…';
  render();

  const health = await pingBackend(2200);
  if (!health?.ok) {
    syncStatus = 'Service indisponible. Tes données restent sur cet appareil. Réessaie plus tard.';
    render();
    return;
  }

  const remoteDishes = await fetchLearnedDishes().catch(() => []);
  learnedDishes = importLearnedDishes(remoteDishes);

  let pushed = 0;
  for (const dish of learnedDishes) {
    const saved = await pushLearnedDish(dish);
    if (saved) pushed += 1;
  }

  learnedDishes = importLearnedDishes(await fetchLearnedDishes().catch(() => []));
  syncStatus = `Sync terminée : ${remoteDishes.length} correction(s) reçue(s), ${pushed} correction(s) envoyée(s).`;

  reanalyzeCurrentState();
  render();
}

function openLearningDraftFromResult(itemId: string) {
  const result = findSingleResult(itemId) ?? findGroupRow(itemId)?.results[0];
  if (!result) return;

  const learned = result.matchedDish.learnedDish;
  learningDraft = {
    itemId,
    learnedId: learned?.id,
    source: 'analysis',
    dishName: result.menuItem.rawName,
    selectedIngredientIds: uniqueStrings(result.matchedDish.ingredients.map((ingredient) => ingredient.id)),
    ingredientSearch: '',
    restaurantName: currentRecord?.restaurant?.name ?? learned?.restaurantName ?? '',
    aliasesText: learned?.aliases.join(', ') ?? '',
    notes: learned?.notes ?? buildInitialLearningNotes(result),
    missingTerms: result.matchedDish.missingTerms,
  };
  render();
}

function openLearningDraftFromMemory(learnedId: string) {
  const dish = learnedDishes.find((item) => item.id === learnedId);
  if (!dish) return;

  learningDraft = {
    itemId: `memory-${dish.id}`,
    learnedId: dish.id,
    source: 'memory',
    dishName: dish.name,
    selectedIngredientIds: [...dish.ingredientIds],
    ingredientSearch: '',
    restaurantName: dish.restaurantName ?? '',
    aliasesText: dish.aliases.join(', '),
    notes: dish.notes ?? '',
    missingTerms: [],
  };
  render();
}

function syncLearningDraftFromDom() {
  if (!learningDraft) return;
  const restaurant = document.querySelector<HTMLInputElement>('#learningRestaurant');
  const aliases = document.querySelector<HTMLInputElement>('#learningAliases');
  const search = document.querySelector<HTMLInputElement>('#learningSearch');
  const notes = document.querySelector<HTMLTextAreaElement>('#learningNotes');

  learningDraft = {
    ...learningDraft,
    restaurantName: restaurant?.value.trim() ?? learningDraft.restaurantName,
    aliasesText: aliases?.value ?? learningDraft.aliasesText,
    ingredientSearch: search?.value ?? learningDraft.ingredientSearch,
    notes: notes?.value.trim() ?? learningDraft.notes,
  };
}

async function saveLearningDraft() {
  syncLearningDraftFromDom();
  if (!learningDraft) return;

  const selectedIngredientIds = uniqueStrings(learningDraft.selectedIngredientIds).filter((id) => Boolean(getIngredientById(id)));
  if (selectedIngredientIds.length === 0) {
    syncStatus = 'Impossible de sauvegarder : ajoute au moins un ingrédient reconnu.';
    render();
    return;
  }

  const draft = learningDraft;
  const previous = learnedDishes.find(d => d.id === draft.learnedId);
  const restaurantId = draft.source === 'analysis' && currentRecord?.restaurant?.name === draft.restaurantName
    ? currentRecord.restaurant.id
    : previous?.restaurantName === draft.restaurantName ? previous.restaurantId : undefined;
  const learned = upsertLearnedDish({
    menuItem: {
      id: learningDraft.itemId,
      rawName: learningDraft.dishName,
      normalizedName: normalizeText(learningDraft.dishName),
    },
    ingredientIds: selectedIngredientIds,
    aliases: splitTerms(learningDraft.aliasesText),
    restaurantName: learningDraft.restaurantName || undefined,
    restaurantId,
    notes: learningDraft.notes || undefined,
    source: 'manual-correction',
  });

  learnedDishes = getLearnedDishes();
  syncStatus = `Correction guidée sauvegardée pour “${learned.name}” avec : ${learnedDishToCsv(learned)}.`;
  learningDraft = null;

  reanalyzeCurrentState();
  render();
  announce('Correction enregistrée pour ' + learned.name);
}

function addIngredientToLearningDraft(ingredientId: string) {
  if (!learningDraft || !getIngredientById(ingredientId)) return;
  syncLearningDraftFromDom();
  learningDraft.selectedIngredientIds = uniqueStrings([...learningDraft.selectedIngredientIds, ingredientId]);
  learningDraft.ingredientSearch = '';
  render();
}

function removeIngredientFromLearningDraft(ingredientId: string) {
  if (!learningDraft) return;
  syncLearningDraftFromDom();
  learningDraft.selectedIngredientIds = learningDraft.selectedIngredientIds.filter((id) => id !== ingredientId);
  render();
}

function addLearningPack(packId: string) {
  if (!learningDraft) return;
  const pack = LEARNING_PACKS.find((item) => item.id === packId);
  if (!pack) return;
  syncLearningDraftFromDom();
  learningDraft.selectedIngredientIds = uniqueStrings([...learningDraft.selectedIngredientIds, ...pack.ingredientIds]).filter((id) => Boolean(getIngredientById(id)));
  render();
}

function updateLearningSearchResults(value: string) {
  if (!learningDraft) return;
  learningDraft.ingredientSearch = value;
  const box = document.querySelector<HTMLElement>('.ingredient-search-results');
  if (box) box.innerHTML = renderIngredientSearchResults(learningDraft);
}

function clearLearningIngredients() {
  if (!learningDraft) return;
  syncLearningDraftFromDom();
  learningDraft.selectedIngredientIds = [];
  render();
}

function reanalyzeCurrentState() {
  if (!currentRecord) return;
  const items = parseMenuText(currentRecord.rawText);
  selectedIds.clear();
  serverAnswers = {};
  serverAssistantStatus = '';
  offLookups = {};
  const activeProfile = getActiveProfile();
  const enabledProfiles = getEnabledProfiles();
  results = analyzeMenuItems(items, activeProfile, currentRecord.restaurant);
  groupRows = analyzeMenuForGroup(items, enabledProfiles, currentRecord.restaurant);
  if (currentRecord) {
    currentRecord = {
      ...currentRecord,
      profile: activeProfile,
      profiles: enabledProfiles,
      results,
      groupRows: settings.mode === 'group' ? groupRows : undefined,
    };
  }
}

function buildInitialLearningNotes(result: AnalysisResult): string {
  const notes: string[] = [];
  if (result.matchedDish.sourceNotes?.length) notes.push(result.matchedDish.sourceNotes.join(' '));
  if (result.matchedDish.missingTerms.length) notes.push(`Termes à vérifier : ${result.matchedDish.missingTerms.join(', ')}`);
  return notes.join('\n');
}



function createRestaurantDraft(restaurant?: RestaurantMemory | null): RestaurantDraft {
  return {
    name: restaurant?.name ?? '',
    city: restaurant?.city ?? '',
    address: restaurant?.address ?? '',
    notes: restaurant?.notes ?? '',
  };
}

function getActiveRestaurant(): RestaurantMemory | null {
  return restaurantMemories.find((item) => item.id === activeRestaurantId) ?? null;
}

function syncRestaurantDraftFromDom() {
  const name = document.querySelector<HTMLInputElement>('#restaurantName');
  const city = document.querySelector<HTMLInputElement>('#restaurantCity');
  const address = document.querySelector<HTMLInputElement>('#restaurantAddress');
  const notes = document.querySelector<HTMLTextAreaElement>('#restaurantNotes');

  restaurantDraft = {
    name: name?.value.trim() ?? restaurantDraft.name,
    city: city?.value.trim() ?? restaurantDraft.city,
    address: address?.value.trim() ?? restaurantDraft.address,
    notes: notes?.value.trim() ?? restaurantDraft.notes,
  };
}

function buildCurrentRestaurantMemory(refreshTimestamp = true): RestaurantMemory | null {
  const name = restaurantDraft.name.trim();
  if (!name) return null;
  const normalizedName = normalizeText([name, restaurantDraft.city, restaurantDraft.address].filter(Boolean).join(' | '));
  const existing = restaurantMemories.find((item) => item.id === activeRestaurantId || item.normalizedName === normalizedName);
  return {
    id: existing?.id ?? `restaurant-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    name,
    normalizedName,
    city: restaurantDraft.city || undefined,
    address: restaurantDraft.address || undefined,
    notes: restaurantDraft.notes || undefined,
    updatedAt: refreshTimestamp ? new Date().toISOString() : existing?.updatedAt ?? new Date().toISOString(),
    favorite: existing?.favorite ?? false,
    visitCount: existing?.visitCount ?? 0,
    lastUsedAt: existing?.lastUsedAt,
  };
}

async function saveRestaurantFromDraft() {
  syncRestaurantDraftFromDom();
  const restaurant = buildCurrentRestaurantMemory(true);
  if (!restaurant) {
    orderPlanStatus = 'Ajoute au moins un nom de restaurant avant de sauvegarder.';
    render();
    return;
  }

  restaurantMemories = upsertRestaurantMemory(restaurant);
  activeRestaurantId = restaurant.id;
  saveActiveRestaurantId(activeRestaurantId);
  restaurantDraft = createRestaurantDraft(restaurant);
  orderPlanStatus = `Fiche de ${restaurant.name} enregistrée.`;
  render();
}

async function syncRestaurantsWithBackend() {
  if (!backendConfigured) {
    orderPlanStatus = 'Aucun service de synchronisation n’est configuré. Les fiches restent sur cet appareil.';
    render();
    return;
  }
  syncRestaurantDraftFromDom();
  orderPlanStatus = 'Synchronisation restaurants…';
  render();

  const health = await pingBackend(2200);
  if (!health?.ok) {
    orderPlanStatus = 'Service indisponible. Tes données restent sur cet appareil. Réessaie plus tard.';
    render();
    return;
  }

  const localRestaurant = buildCurrentRestaurantMemory(false);
  if (localRestaurant) {
    restaurantMemories = upsertRestaurantMemory(localRestaurant);
    activeRestaurantId = localRestaurant.id;
    saveActiveRestaurantId(activeRestaurantId);
  }

  let failed = 0;
  for (const restaurant of restaurantMemories) {
    if (!await pushRestaurantMemory(restaurant)) failed++;
  }

  const remoteRestaurants = await fetchRestaurants().catch(() => []);
  restaurantMemories = importRestaurants(remoteRestaurants);
  if (activeRestaurantId && !restaurantMemories.some((item) => item.id === activeRestaurantId)) {
    activeRestaurantId = restaurantMemories[0]?.id ?? '';
    saveActiveRestaurantId(activeRestaurantId);
  }
  restaurantDraft = createRestaurantDraft(getActiveRestaurant());
  orderPlanStatus = failed ? `Envoi incomplet. Fiches non envoyées · ${failed}` : `Carnet synchronisé · ${restaurantMemories.length} adresse${restaurantMemories.length > 1 ? 's' : ''}`;
  render();
}

function loadRestaurantIntoDraft(id: string) {
  const restaurant = findRestaurantCandidateById(id);
  if (!restaurant) return;
  setRestaurantActive(restaurant, `Restaurant actif : ${restaurant.name}.`);
  render();
}

function clearActiveRestaurant() {
  activeRestaurantId = '';
  saveActiveRestaurantId('');
  restaurantDraft = createRestaurantDraft(null);
  orderPlanStatus = 'Scan détaché de tout restaurant.';
  render();
}

function findRestaurantCandidateById(id: string): RestaurantMemory | null {
  const pool = mergeRestaurantPools(restaurantMemories, restaurantRemoteMatches);
  return buildRestaurantCandidates(pool, publicDbCache, communityQueue).find((item) => item.id === id)
    ?? pool.find((item) => item.id === id)
    ?? null;
}

function setRestaurantActive(restaurant: RestaurantMemory, statusMessage?: string) {
  restaurantMemories = upsertRestaurantMemory(restaurant);
  activeRestaurantId = restaurant.id;
  saveActiveRestaurantId(activeRestaurantId);
  restaurantDraft = createRestaurantDraft(restaurant);
  if (statusMessage) orderPlanStatus = statusMessage;
}

async function markRestaurantAsHere(id?: string) {
  syncRestaurantDraftFromDom();
  const source = id ? findRestaurantCandidateById(id) : (buildCurrentRestaurantMemory(false) ?? getActiveRestaurant());
  if (!source) {
    orderPlanStatus = 'Ajoute ou sélectionne un restaurant avant de marquer “Je suis ici”.';
    render();
    return;
  }

  const visited = markRestaurantVisit(source);
  setRestaurantActive(visited, `Restaurant actif : ${visited.name}. Visite enregistrée.`);
  render();


}

async function toggleFavoriteRestaurant(id?: string) {
  syncRestaurantDraftFromDom();
  const source = id ? findRestaurantCandidateById(id) : (getActiveRestaurant() ?? buildCurrentRestaurantMemory(false));
  if (!source) {
    orderPlanStatus = 'Sélectionne un restaurant avant de le passer en favori.';
    render();
    return;
  }

  const updated = toggleRestaurantFavorite(source);
  setRestaurantActive(updated, updated.favorite ? `Restaurant ajouté aux favoris : ${updated.name}.` : `Restaurant retiré des favoris : ${updated.name}.`);
  render();


}

function buildInsightForRestaurant(restaurant: RestaurantMemory) {
  return buildRestaurantInsight(restaurant, {
    mode: settings.mode,
    activeProfile: getActiveProfile(),
    enabledProfiles: getEnabledProfiles(),
    learnedDishes,
    publicDb: publicDbCache,
    queuedContributions: communityQueue,
  });
}

function loadKnownMenuForRestaurant(id?: string) {
  const restaurant = id ? findRestaurantCandidateById(id) : getActiveRestaurant();
  if (!restaurant) {
    orderPlanStatus = 'Sélectionne un restaurant avant de charger son menu connu.';
    render();
    return;
  }

  const insight = buildInsightForRestaurant(restaurant);
  if (!insight.knownDishes.length) {
    orderPlanStatus = `Aucun menu connu pour ${restaurant.name}.`;
    render();
    return;
  }

  if (reading) return announce('Attends la fin de la lecture du menu.');
  resetReader();
  readerTab = 'text';
  setRestaurantActive(restaurant, `Menu connu chargé : ${insight.knownDishes.length} plat(s) pour ${restaurant.name}.`);
  menuText = insight.compatibility.menuText || buildKnownMenuText(insight.knownDishes, `Menu connu · ${restaurant.name}`);
  activeSource = 'manual';
  resetTranslationState('Menu connu chargé : traduction à relancer si besoin.');
  analyzeCurrentMenu('manual');
}

async function copyKnownMenuForRestaurant(id?: string) {
  const restaurant = id ? findRestaurantCandidateById(id) : getActiveRestaurant();
  if (!restaurant) return;
  const insight = buildInsightForRestaurant(restaurant);
  const text = insight.compatibility.menuText || buildKnownMenuText(insight.knownDishes, `Menu connu · ${restaurant.name}`);
  if (!text.trim()) {
    orderPlanStatus = `Aucun menu connu à copier pour ${restaurant.name}.`;
    render();
    return;
  }
  if (!await copyText(text)) return;
  orderPlanStatus = `Menu connu de ${restaurant.name} copié.`;
  render();
}

async function fetchRestaurantRemoteSearch() {
  if (!backendConfigured) {
    orderPlanStatus = 'La recherche distante n’est pas configurée.';
    render();
    return;
  }
  syncRestaurantDraftFromDom();
  const query = settings.restaurantSearch || restaurantDraft.name;
  const city = settings.restaurantCityFilter || restaurantDraft.city;
  if (!query && !city) {
    orderPlanStatus = 'Renseigne une recherche ou une ville avant de chercher côté backend.';
    render();
    return;
  }
  orderPlanStatus = 'Recherche restaurant côté backend…';
  render();
  const health = await pingBackend(2200);
  if (!health?.ok) {
    orderPlanStatus = 'Service indisponible. Tes données restent sur cet appareil. Réessaie plus tard.';
    render();
    return;
  }
  restaurantRemoteMatches = await searchRestaurantsRemote(query, city, 80).catch(() => []);
  orderPlanStatus = `${restaurantRemoteMatches.length} restaurant(s) trouvé(s) côté backend.`;
  render();
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const dialog = showDialog('Copie manuelle', `<div class="dialog-content">
      <p>Ton navigateur limite la copie automatique. Sélectionne le texte pour le copier.</p>
      <textarea readonly rows="9" aria-label="Texte à copier">${escapeHtml(text)}</textarea></div>`);
    dialog.querySelector('textarea')?.select();
    return false;
  }
}

async function copyCurrentOrderPlan(button: HTMLElement) {
  if (!currentRecord) return;
  if (selectedIds.size) return copySafeOrderPlan(button);
  if (!await copyText(buildOrderPlanText(currentRecord, currentRecord.restaurant))) return;
  button.textContent = 'Plan copié';
  orderPlanStatus = 'Plan de commande copié dans le presse-papiers.';
}

async function copySafeOrderPlan(button: HTMLElement) {
  const plan = getCurrentSafeOrderPlan();
  if (!plan) return;
  const total = selectedIds.size ? '\n\n' + subtotal(getSelection().map(item => item.menuItem)) : '';
  if (!await copyText(plan.shortText + total)) return;
  button.textContent = 'Plan copié';
  orderPlanStatus = 'Plan de commande copié dans le presse-papiers.';
}


function getCurrentServerAssistantBundle() {
  const plan = getCurrentSafeOrderPlan();
  if (!plan) return null;
  return buildServerAssistant(plan, {
    tone: serverAssistantTone,
    language: serverAssistantLanguage,
    urgency: serverAssistantUrgency,
  }, serverAnswers);
}

async function copyServerAssistantText(button: HTMLElement, kind: 'main' | 'compact' | 'emergency' | 'answers') {
  const assistant = getCurrentServerAssistantBundle();
  if (!assistant) return;

  const text = kind === 'compact'
    ? assistant.compactScript.fullText
    : kind === 'emergency'
      ? assistant.emergencyScript.fullText
      : kind === 'answers'
        ? assistant.answerSheet
        : assistant.mainScript.fullText;

  if (!await copyText(text)) return;
  button.textContent = kind === 'compact'
    ? 'Version courte copiée'
    : kind === 'emergency'
      ? 'Urgence copiée'
      : kind === 'answers'
        ? 'Réponses copiées'
        : 'Script copié';
  serverAssistantStatus = 'Script copié dans le presse-papiers.';
}

function speakServerAssistant() {
  const assistant = getCurrentServerAssistantBundle();
  if (!assistant) return;
  if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
    serverAssistantStatus = 'Lecture vocale indisponible dans ce navigateur. Copie le script à la place.';
    render();
    return;
  }

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(assistant.compactScript.fullText);
  utterance.lang = {
    fr: 'fr-FR',
    en: 'en-US',
    es: 'es-ES',
    it: 'it-IT',
    de: 'de-DE',
  }[serverAssistantLanguage];
  utterance.rate = serverAssistantTone === 'short' ? 1.03 : 0.92;
  window.speechSynthesis.speak(utterance);
  serverAssistantStatus = 'Lecture vocale lancée.';
  render();
}

function saveServerAssistantAnswersToRecord() {
  const assistant = getCurrentServerAssistantBundle();
  if (!assistant || !currentRecord) return;
  currentRecord = {
    ...currentRecord,
    notes: [
      ...(currentRecord.notes ?? []),
      `Assistant serveur · ${new Date().toLocaleString('fr-FR')}\n${assistant.answerSheet}`,
    ],
  };
  saveScanRecord(currentRecord);
  history = loadHistory();
  serverAssistantStatus = 'Réponses enregistrées dans l’historique du menu.';
  render();
}


async function queueContributionFromResult(itemId: string) {
  const result = findSingleResult(itemId) ?? findGroupRow(itemId)?.results[0];
  if (!result) return;
  const contribution = makeContributionFromAnalysis(result, currentRecord?.restaurant);
  queueCommunityContribution(contribution);
}

function queueContributionFromLearnedDish(learnedId: string) {
  const dish = learnedDishes.find((item) => item.id === learnedId);
  if (!dish) return;
  const restaurant = restaurantMemories.find(r => r.id === dish.restaurantId);
  const contribution = makeContributionFromLearnedDish(dish, restaurant);
  queueCommunityContribution(contribution);
}

function queueCommunityContribution(contribution: PublicDishContribution) {
  if (!isContributionShareable(contribution)) {
    communityStatus = 'Ajoute au moins un ingrédient reconnu pour préparer le partage.';
    announce(communityStatus);
    render();
    return;
  }
  communityQueue = enqueueCommunityContribution(contribution);
  announce('Partage préparé. Retrouve-le dans Communauté.');
  communityStatus = `Contribution ajoutée à la file locale : ${summarizeContribution(contribution)}.`;
  render();
}

async function syncCommunityDatabase() {
  if (!backendConfigured) {
    communityStatus = 'Aucun service de partage n’est configuré. La file reste locale et peut être exportée en JSON.';
    render();
    return;
  }
  communityStatus = 'Synchronisation de la base communautaire…';
  render();

  const health = await pingBackend(2400);
  if (!health?.ok) {
    communityStatus = 'Service indisponible. Tes données restent sur cet appareil. Réessaie plus tard.';
    render();
    return;
  }

  let pushed = 0;
  let failed = 0;
  for (const contribution of communityQueue) {
    if (contribution.status !== 'queued' && !contribution.lastSyncError) continue;
    const remote = await pushCommunityContribution(contribution);
    if (remote) {
      communityQueue = updateCommunityContribution({ ...remote, lastSyncError: undefined });
      pushed += 1;
    } else {
      communityQueue = updateCommunityContribution({ ...contribution, lastSyncError: 'Échec sync backend', updatedAt: new Date().toISOString() });
      failed += 1;
    }
  }

  const publicDb = await fetchPublicDatabase();
  if (publicDb) {
    publicDbCache = publicDb;
    saveCachedPublicDatabase(publicDb);
    searchCommunityCache(communitySearch);
  }

  communityStatus = `Sync communauté terminée : ${pushed} envoyée(s), ${failed} échec(s), ${publicDbCache?.stats.contributions ?? 0} entrée(s) publiques en cache.`;
  render();
}

async function fetchPublicDatabaseToCache() {
  if (!backendConfigured) {
    communityStatus = 'Aucune base publique distante n’est configurée.';
    render();
    return;
  }
  communityStatus = 'Téléchargement de la base publique…';
  render();
  const publicDb = await fetchPublicDatabase();
  if (!publicDb) {
    communityStatus = 'Base publique indisponible. Réessaie plus tard.';
    render();
    return;
  }
  publicDbCache = publicDb;
  saveCachedPublicDatabase(publicDb);
  searchCommunityCache(communitySearch);
  communityStatus = `Base publique téléchargée : ${publicDb.stats.contributions} plat(s), ${publicDb.stats.restaurants} restaurant(s).`;
  render();
}

function importPublicDatabaseIntoLearnedMemory() {
  if (!publicDbCache?.dishes.length) {
    communityStatus = 'Aucune base publique en cache à importer.';
    render();
    return;
  }

  const importable = publicDbCache.dishes.filter(contributionIsImportable);
  const learned = importable.map(contributionToLearnedDish);
  learnedDishes = importLearnedDishes(learned);
  communityStatus = `${learned.length} plat(s) communautaire(s) importé(s) dans la mémoire locale. Ils seront utilisés comme source estimée/probable.`;
  reanalyzeCurrentState();
  render();
}

function exportCommunityData() {
  const local = getCommunityTab() === 'local';
  const db = local ? buildPublicDatabaseExport(communityQueue) : publicDbCache;
  if (!db) return;
  downloadPublicDatabaseExport(db, `can-i-eat-it-${local ? 'contributions' : 'public-db'}-${new Date().toISOString().slice(0, 10)}.json`);
  communityStatus = local ? 'Contributions exportées sans profil ni notes privées. Vérifie les noms et adresses avant de partager le fichier.' : 'Base publique exportée.';
  render();
}

function clearLocalCommunityQueue() {
  clearCommunityQueue();
  communityQueue = [];
  communityStatus = 'File locale communautaire vidée.';
  render();
}

function searchCommunityCache(query: string) {
  communitySearch = query;
  const normalized = normalizeText(query);
  if (!normalized || !publicDbCache) {
    publicSearchResults = [];
    return;
  }
  publicSearchResults = publicDbCache.dishes.filter((item) => normalizeText([
    item.dishName,
    item.restaurantName,
    item.restaurantCity,
    item.ingredientIds.join(' '),
    item.aliases.join(' '),
  ].filter(Boolean).join(' ')).includes(normalized)).slice(0, 40);
}


async function loadModerationQueue() {
  if (!backendConfigured) {
    moderationStatus = 'La modération distante nécessite un service configuré.';
    render();
    return;
  }
  moderationStatus = 'Chargement des contributions…';
  render();

  const health = await pingBackend(2400);
  if (health?.ok) {
    const remote = await fetchCommunityContributions('', 1200).catch(() => []);
    moderationItems = remote;
    moderationStatus = `${remote.length} contribution(s) chargée(s) depuis le service de partage.`;
  } else {
    moderationItems = getModerationSourceItems();
    moderationStatus = `Service hors ligne · vérification locale de ${moderationItems.length} contribution(s) depuis la file/cache.`;
  }
  render();
}

function loadModerationFromCache() {
  moderationItems = [...communityQueue, ...(publicDbCache?.dishes ?? [])].filter((item, index, all) => all.findIndex((candidate) => candidate.id === item.id) === index);
  moderationStatus = `${moderationItems.length} contribution(s) chargée(s) depuis le cache public et la file locale.`;
  render();
}

function findModerationContribution(id: string): PublicDishContribution | null {
  return getModerationSourceItems().find((item) => item.id === id)
    ?? publicDbCache?.dishes.find((item) => item.id === id)
    ?? communityQueue.find((item) => item.id === id)
    ?? null;
}

function upsertContributionEverywhere(item: PublicDishContribution) {
  moderationItems = upsertContributionInArray(moderationItems, item);

  if (communityQueue.some((contribution) => contribution.id === item.id)) {
    communityQueue = upsertContributionInArray(communityQueue, item);
    saveCommunityQueue(communityQueue);
  }

  if (publicDbCache) {
    publicDbCache = {
      ...publicDbCache,
      exportedAt: new Date().toISOString(),
      dishes: upsertContributionInArray(publicDbCache.dishes, item),
    };
    saveCachedPublicDatabase(publicDbCache);
  }
}

function upsertContributionInArray(items: PublicDishContribution[], item: PublicDishContribution): PublicDishContribution[] {
  const next = items.some((existing) => existing.id === item.id)
    ? items.map((existing) => existing.id === item.id ? item : existing)
    : [item, ...items];
  return next.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
}

function buildModerationNote(review: ModerationReview, status: ContributionStatus): string {
  const issues = review.issues
    .filter((issue) => issue.severity !== 'info')
    .map((issue) => `${qualityIssueSeverityLabel(issue.severity)}: ${issue.message}`)
    .join(' / ');
  return [`review -> ${communityStatusLabel(status)}.`, issues].filter(Boolean).join(' ');
}

async function moderateContributionStatus(id: string, status: ContributionStatus, trustScore?: number, silent = false) {
  const item = findModerationContribution(id);
  if (!item) {
    moderationStatus = 'Contribution introuvable dans la queue de modération.';
    render();
    return;
  }

  const review = buildModerationReviews(getModerationSourceItems()).find((entry) => entry.contribution.id === id)
    ?? buildModerationReviews([item])[0];
  const note = buildModerationNote(review, status);
  const localPatch = applyModerationPatch(item, status, note, trustScore ?? (status === review.recommendedStatus ? review.recommendedTrustScore : undefined));

  const health = await pingBackend(1800);
  let persisted: PublicDishContribution | null = null;
  if (health?.ok) {
    persisted = item.status === 'queued'
      ? await pushCommunityContribution(localPatch)
      : await updateContributionStatus(item.id, localPatch.status, localPatch.moderationNotes ?? note, localPatch.trustScore);
  }

  upsertContributionEverywhere(persisted ?? localPatch);
  moderationStatus = persisted
    ? `Contribution “${persisted.dishName}” mise à jour côté backend : ${communityStatusLabel(persisted.status)}.`
    : `Contribution “${localPatch.dishName}” mise à jour localement : ${communityStatusLabel(localPatch.status)}.`;

  if (!silent) render();
}

async function applySafeModerationBatch() {
  const candidates = buildModerationReviews(filterModerationItems(getModerationSourceItems()))
    .filter((review) => ['community_verified', 'trusted'].includes(review.recommendedStatus)
      && !review.issues.some((issue) => issue.severity === 'blocker')
      && review.issues.filter((issue) => issue.severity === 'warning').length === 0)
    .slice(0, 25);

  if (!candidates.length) {
    moderationStatus = 'Aucune recommandation sûre à appliquer automatiquement dans le filtre actuel.';
    render();
    return;
  }

  moderationStatus = `Application de ${candidates.length} recommandation(s) sûre(s)…`;
  render();
  for (const review of candidates) {
    await moderateContributionStatus(review.contribution.id, review.recommendedStatus, review.recommendedTrustScore, true);
  }
  moderationStatus = `${candidates.length} recommandation(s) sûre(s) appliquée(s).`;
  render();
}

async function copyModerationSummary(id: string) {
  const item = findModerationContribution(id);
  if (!item) return;
  const review = buildModerationReviews(getModerationSourceItems()).find((entry) => entry.contribution.id === id)
    ?? buildModerationReviews([item])[0];
  const text = [
    `Can I Eat It — fiche de modération`,
    `Plat : ${item.dishName}`,
    `Restaurant : ${[item.restaurantName, item.restaurantCity, item.restaurantAddress].filter(Boolean).join(' · ') || 'non renseigné'}`,
    `Statut actuel : ${communityStatusLabel(item.status)} (${item.trustScore}/100)`,
    `Recommandation : ${communityStatusLabel(review.recommendedStatus)} (${review.recommendedTrustScore}/100)`,
    `Ingrédients : ${item.ingredientIds.map((ingredientId) => getIngredientById(ingredientId)).filter((ingredient): ingredient is Ingredient => Boolean(ingredient)).map(ingredientDisplayLabel).join(', ') || 'aucun'}`,
    `Points qualité : ${review.issues.map((issue) => `${qualityIssueSeverityLabel(issue.severity)} - ${issue.message}`).join(' | ') || 'aucun'}`,
  ].join('\n');
  if (!await copyText(text)) return;
  moderationStatus = 'Fiche modération copiée.';
  render();
}

async function mergeModerationClusterByKey(key: string) {
  const source = getModerationSourceItems();
  const cluster = findContributionDuplicateClusters(source).find((item) => item.key === key);
  if (!cluster) {
    moderationStatus = 'Cluster de doublons introuvable.';
    render();
    return;
  }

  const merged = mergeContributionCluster(cluster);
  const health = await pingBackend(1800);
  let persisted = merged;
  if (health?.ok) {
    persisted = await pushCommunityContribution(merged) ?? merged;
  }
  upsertContributionEverywhere(persisted);

  for (const item of cluster.items) {
    if (item.id === persisted.id) continue;
    await moderateContributionStatus(item.id, 'deprecated', Math.min(item.trustScore, 35), true);
  }

  moderationStatus = `Cluster fusionné : “${persisted.dishName}” conserve ${persisted.ingredientIds.length} ingrédient(s), ${cluster.items.length - 1} doublon(s) obsolété(s).`;
  render();
}

function getActiveProfile(): UserProfile {
  return profiles.find((profile) => profile.id === settings.activeProfileId) ?? profiles[0] ?? DEFAULT_PROFILE;
}

function getEnabledProfiles(): UserProfile[] {
  if (settings.mode === 'single') return [getActiveProfile()];
  const selected = profiles.filter((profile) => settings.enabledProfileIds.includes(profile.id ?? ''));
  return (selected.length ? selected : [getActiveProfile()]).map(profile => ({ ...profile, enabled: true }));
}

function filterResults(items: AnalysisResult[]): AnalysisResult[] {
  const query = normalizeText(settings.resultSearch);
  return items.filter((item) => {
    if (settings.statusFilter !== 'all' && item.status !== settings.statusFilter) return false;
    if (!query) return true;
    const text = normalizeText([
      item.menuItem.rawName,
      item.menuItem.description,
      item.menuItem.section,
      item.reasons.map((reason) => reason.message).join(' '),
      item.matchedDish.ingredients.map((ingredient) => ingredient.names[0]).join(' '),
    ].filter(Boolean).join(' '));
    return text.includes(query);
  });
}

function filterGroupRows(rows: GroupAnalysisRow[]): GroupAnalysisRow[] {
  const query = normalizeText(settings.resultSearch);
  return rows.filter((row) => {
    if (settings.statusFilter !== 'all' && row.aggregateStatus !== settings.statusFilter) return false;
    if (!query) return true;
    const text = normalizeText([
      row.menuItem.rawName,
      row.menuItem.description,
      row.menuItem.section,
      row.results.flatMap((result) => result.reasons.map((reason) => reason.message)).join(' '),
    ].filter(Boolean).join(' '));
    return text.includes(query);
  });
}

function normalizeSettings(value: AppSettings): AppSettings {
  const fallbackProfileId = profiles[0]?.id ?? DEFAULT_SETTINGS.activeProfileId;
  const activeProfileId = profiles.some((profile) => profile.id === value.activeProfileId) ? value.activeProfileId : fallbackProfileId;
  const enabledProfileIds = value.enabledProfileIds.filter((id) => profiles.some((profile) => profile.id === id));
  return {
    ...DEFAULT_SETTINGS,
    ...value,
    activeProfileId,
    enabledProfileIds: uniqueStrings([...enabledProfileIds, activeProfileId]),
  };
}

function persistSettings() {
  settings = normalizeSettings(settings);
  saveSettings(settings);
}

function syncMenuTextFromDom() {
  const textarea = document.querySelector<HTMLTextAreaElement>('#menuText');
  menuText = textarea?.value ?? menuText;
}

function renderPreservingInput(
  target: HTMLInputElement | HTMLTextAreaElement,
  openDetailsSelector = '',
): void {
  const inputId = target.id;
  const selectionStart = target.selectionStart;
  const selectionEnd = target.selectionEnd;
  render();

  if (openDetailsSelector) {
    const drawer = document.querySelector<HTMLDetailsElement>(openDetailsSelector);
    if (drawer) drawer.open = true;
  }

  const replacement = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(`#${inputId}`);
  if (!replacement) return;
  replacement.focus({ preventScroll: true });
  if (selectionStart !== null && selectionEnd !== null) {
    replacement.setSelectionRange(selectionStart, selectionEnd);
  }
}

function enforceExclusiveDietRule(target: HTMLInputElement | HTMLSelectElement): void {
  if (!(target instanceof HTMLInputElement) || target.dataset.kind !== 'rule' || !target.checked) return;
  const exclusiveRules: RuleId[] = ['vegetarian', 'vegan', 'pescetarian'];
  if (!exclusiveRules.includes(target.value as RuleId)) return;

  for (const input of document.querySelectorAll<HTMLInputElement>('input[data-kind="rule"]')) {
    if (input !== target && exclusiveRules.includes(input.value as RuleId)) input.checked = false;
  }
}

function resetTranslationState(status = '') {
  translationReport = null;
  translationStatus = status;
}

function findSingleResult(itemId: string): AnalysisResult | undefined {
  return results.find((result) => result.menuItem.id === itemId);
}

function findGroupRow(itemId: string): GroupAnalysisRow | undefined {
  return groupRows.find((row) => row.menuItem.id === itemId);
}

function uniqueStrings(values: string[]): string[] {
  return Array.from(new Set(values));
}

function resetReader() {
  menuText = selectedImageName = imagePreview = ocrZoneDraft = ocrStatus = readError = '';
  selectedImageFile = ocrReport = null;
  translationOpen = diagnosticOpen = false;
  activeSource = 'manual';
  resetTranslationState();
}

function savePreferences(next: UserProfile) {
  profiles = profiles.map(item => item.id === next.id ? next : item);
  saveProfiles(profiles);
  reanalyzeCurrentState();
  render();
}

function showProfiles() {
  const active = getActiveProfile();
  const dialog = showDialog('Mes profils', `<div class="dialog-content profiles-list">
    ${profiles.map(p => `<button data-id="${escapeHtml(p.id ?? '')}">${icon('UserRound')} ${escapeHtml(p.name)} ${p.id === active.id ? icon('Check') : ''}</button>`).join('')}
    <a href="#/profile">${icon('Settings2')} Gérer mes profils ${icon('ChevronRight')}</a>
    <a href="#/profile/history">${icon('History')} Historique ${icon('ChevronRight')}</a>
    <a href="#/profile/nutrition">${icon('ChartPie')} Objectifs nutritionnels ${icon('ChevronRight')}</a>
    <a href="#/profile/account">${icon('Cloud')} Compte et sauvegardes ${icon('ChevronRight')}</a>
    <a href="#/profile/privacy">${icon('LockKeyhole')} Données et confidentialité ${icon('ChevronRight')}</a>
    ${canOfferInstallation() ? `<button data-install>${icon('Download')} Installer l’application</button>` : ''}
  </div>`);
  dialog.querySelector('[data-install]')?.addEventListener('click', async () => {
    dialog.close();
    if (await offerInstallation()) return;
    showDialog('Installer l’application', `<div class="dialog-content">
      <p><strong>Sur iPhone ou iPad</strong><br>Dans Safari, ouvre le menu Partager puis choisis « Sur l’écran d’accueil » et « Ajouter ».</p>
      <p><strong>Sur Android ou ordinateur</strong><br>Dans le menu de Chrome ou Edge, choisis « Installer l’application » ou « Ajouter à l’écran d’accueil » si cette option est proposée.</p>
      <p class="muted">Ouvre l’app une première fois avec Internet pour préparer la lecture hors ligne.</p>
    </div>`);
  });
  dialog.addEventListener('click', e => {
    const id = (e.target as Element).closest<HTMLElement>('[data-id]')?.dataset.id;
    if (!id) return;
    if (id === settings.activeProfileId) return dialog.close();
    settings.activeProfileId = id;
    persistSettings();
    reanalyzeCurrentState();
    dialog.close();
    render();
  });
}

async function readFile(file: File, camera = false) {
  if (reading) return;
  const pdf = file.type === 'application/pdf' || /[.]pdf$/i.test(file.name);
  if (!pdf && !/^image\/(png|jpe?g|webp|heic|heif)$/i.test(file.type)) {
    readError = 'Format non reconnu. Utilise une photo JPG, PNG ou WEBP, ou un document PDF.';
    render();
    return;
  }
  if (file.size > 15 * 1024 * 1024) {
    readError = 'Fichier trop lourd. Choisis un fichier de 15 Mo maximum.';
    render();
    return;
  }
  if (menuText.trim() && menuText !== currentRecord?.rawText && !confirmDestructive('Remplacer le texte en cours par cette lecture ?')) return;
  const previous = selectedImageName;
  const previousStatus = ocrStatus;
  reading = true;
  readError = '';
  readingProgress = 0;
  selectedImageName = file.name;
  ocrStatus = 'Préparation du menu…';
  render();
  function progress(label: string, value: number) {
    readingProgress = value;
    ocrStatus = label + ' · ' + Math.round(value * 100) + ' %';
    const bar = document.querySelector<HTMLProgressElement>('.working progress');
    const line = document.querySelector('.working .status-line');
    if (line) line.textContent = ocrStatus;
    if (bar) bar.value = value;
  }
  try {
    let text: string, preview = '';
    if (pdf) {
      const { readMenuPdf } = await import('./engine/pdf');
      text = await readMenuPdf(file, progress);
    } else {
      preview = await fileToImagePreview(file);
      const result = await readMenuImageAdvanced(file, p => progress(p.status, p.progress));
      text = result.text;
    }
    if (!text.trim()) throw new Error('Aucun texte détecté. Essaie une autre photo ou saisis le menu.');
    if (text.length > 80000) throw new Error('Document trop long. Importe le menu en plusieurs parties.');
    resetReader();
    menuText = text;
    selectedImageName = file.name;
    selectedImageFile = file;
    imagePreview = preview;
    activeSource = camera ? 'camera' : pdf ? 'pdf' : 'image-ocr';
    ocrReport = buildOcrAdvancedReport(text, parseMenuText(text), file.name);
    ocrZoneDraft = buildOcrZoneDraft(text, ocrReport);
    ocrStatus = `${ocrReport.menuItemsDetected} plats détectés · ${ocrReport.priceCount} prix · Vérifie les ingrédients.`;
    readerTab = 'text';
  } catch (error) {
    selectedImageName = previous;
    ocrStatus = previousStatus;
    readError = error instanceof Error ? error.message : 'Lecture impossible. Essaie une photo plus nette.';
  } finally {
    reading = false;
    render();
  }
}

for (const name of ['dragover', 'dragleave', 'drop'] as const) {
  app.addEventListener(name, event => {
    const area = document.getElementById('dropArea');
    if (!area || !event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    area.classList.toggle('dragging', name === 'dragover');
    if (name === 'drop' && event.dataTransfer.files[0]) void readFile(event.dataTransfer.files[0]);
  });
}
app.addEventListener('paste', event => {
  const file = event.clipboardData?.files[0];
  if (getAppView() !== 'scanner' || !file) return;
  event.preventDefault();
  void readFile(file);
});
app.addEventListener('toggle', event => {
  const target = event.target as HTMLDetailsElement;
  if (!target.isConnected) return;
  if (target.id === 'translation') translationOpen = target.open;
  if (target.id === 'diagnostic') diagnosticOpen = target.open;
}, true);

app.addEventListener('click', async (event) => {
  const target = event.target as HTMLElement;
  const button = target.closest<HTMLElement>('[data-action]');
  if (!button) return;

  const action = button.dataset.action;

  if (action === 'show-server-card') {
    const plan = getCurrentSafeOrderPlan();
    if (plan) showServerCard(serverAssistantLanguage, getSelection().map(item => item.menuItem.rawName),
      language => buildServerAssistant(plan, { language, tone: serverAssistantTone, urgency: serverAssistantUrgency }, serverAnswers).mainScript);
    return;
  }
  if (action === 'clear-filters') {
    settings.statusFilter = 'all';
    settings.resultSearch = '';
    persistSettings();
    render();
    return;
  }
  if (action === 'edit-menu' && currentRecord) {
    if (reading) return announce('Attends la fin de la lecture du menu.');
    if (menuText !== currentRecord.rawText) {
      if (menuText.trim() && !confirmDestructive('Remplacer le texte en cours par le menu analysé ?')) return;
      resetReader();
      menuText = currentRecord.rawText;
    }
    activeSource = currentRecord.source;
    readerTab = 'text';
    navigateToView('scanner');
    return;
  }
  if (action === 'toggle-dish') {
    const id = button.dataset.itemId!;
    const status = settings.mode === 'group' ? findGroupRow(id)?.aggregateStatus : findSingleResult(id)?.status;
    if (!status || status === 'blocked') return;
    const before = button.getBoundingClientRect().top;
    const wasOpen = button.parentElement?.querySelector('details')?.open;
    if (!selectedIds.delete(id)) selectedIds.add(id);
    serverAnswers = {};
    serverAssistantStatus = '';
    render();
    const next = app.querySelector<HTMLElement>(`.dish-bookmark[data-item-id="${id}"]`);
    if (next && button.classList.contains('dish-bookmark')) {
      if (wasOpen) next.parentElement?.querySelector('details')?.setAttribute('open', '');
      window.scrollBy(0, next.getBoundingClientRect().top - before);
      next.focus({preventScroll:true});
    }
    announce(selectedIds.has(id) ? 'Plat ajouté à ma sélection' : 'Plat retiré de ma sélection');
    return;
  }
  if (action === 'reader-tab') {
    readerTab = button.dataset.tab as MenuInput;
    readError = '';
    render();
    if (readerTab === 'text') document.getElementById('menuText')?.focus({preventScroll:true});
    return;
  }
  if (action === 'profiles') return showProfiles();
  if (action === 'open-preferences') return editPreferences(getActiveProfile(),button.dataset.panel!,savePreferences);
  if (action === 'quick-rule') {
    const profile = getActiveProfile();
    savePreferences({...profile, rules: toggleDiet(profile.rules, button.dataset.rule as RuleId)});
    document.querySelector<HTMLElement>(`[data-rule="${button.dataset.rule}"]`)?.focus({preventScroll:true});
    return;
  }
  if (action === 'browse-file') return document.getElementById(readerTab === 'pdf' ? 'pdfInput' : 'imageInput')?.click();
  if (action === 'zoom') {
    showDialog('Photo du menu', `<img class="menu-preview" src="${imagePreview}" alt="Menu original">`);
    return;
  }
  if (action === 'reset-input' || action === 'new-scan') {
    if (menuText.trim() && menuText !== currentRecord?.rawText && !confirmDestructive('Effacer le texte en cours ?')) return;
    resetReader();
    readerTab = action === 'new-scan' ? 'photo' : 'text';
    navigateToView('scanner');
    return;
  }
  if (action === 'toggle-examples') {
    examplesExpanded = !examplesExpanded;
    render();
    return;
  }
  if (action === 'sample') {
    const sample = examples.find(item => item.id === button.dataset.sampleId);
    if (!sample || reading) return;
    if (menuText.trim() && activeSource !== 'sample' && menuText !== currentRecord?.rawText && !confirmDestructive('Remplacer ton texte par cet exemple ?')) return;
    resetReader();
    menuText = sample.text;
    readerTab = 'text';
    activeSource = 'sample';
    render();
    document.querySelector('.reader')?.scrollIntoView({block:'nearest'});
    return;
  }
  if (action === 'capture-camera') {
    const file = await takePhoto();
    if (file) await readFile(file, true);
    return;
  }
  if (action === 'run-ocr' && selectedImageFile) return readFile(selectedImageFile, activeSource === 'camera');
  if (action === 'show-translation') {
    translationOpen = true;
    if (menuText.trim()) translationReport = buildMenuTranslationReport(menuText, translationSourceLanguage);
    render();
    document.getElementById('translation')?.scrollIntoView({block:'start'});
    return;
  }
  if (action === 'export-profiles') {
    try {
      downloadProfiles(profiles);
    } catch (error) {
      announce(error instanceof Error ? error.message : 'Export impossible.');
    }
    return;
  }
  if (action === 'import-profiles') return document.getElementById('profileFile')?.click();
  if (action === 'remove-scan') {
    const id = button.dataset.recordId!;
    if (!confirmDestructive('Supprimer ce menu de l’historique ?')) return;
    history = removeScanRecord(id);
    if (currentRecord?.id === id) clearCurrentAnalysis();
    render();
    return;
  }
  if (action === 'filter-status') {
    const status = button.dataset.status as DecisionStatus;
    settings.statusFilter = getResultsTab() === 'dishes' && settings.statusFilter === status ? 'all' : status;
    settings.resultSearch = '';
    persistSettings();
    if (getResultsTab() === 'dishes') render();
    else location.hash = '#/results/dishes';
    return;
  }

  if (action === 'build-ocr-report') {
    const items = parseMenuText(menuText);
    ocrReport = buildOcrAdvancedReport(menuText, items, selectedImageName || undefined);
    ocrStatus = summarizeOcrReport(ocrReport);
    render();
    return;
  }

  if (action === 'auto-correct-ocr') {
    menuText = autoCorrectOcrMenuText(menuText);
    const items = parseMenuText(menuText);
    ocrReport = buildOcrAdvancedReport(menuText, items, selectedImageName || undefined);
    ocrZoneDraft = buildOcrZoneDraft(menuText, ocrReport);
    ocrStatus = `Texte nettoyé · ${summarizeOcrReport(ocrReport)}`;
    activeSource = 'manual';
    resetTranslationState('Texte OCR nettoyé : traduction à relancer si besoin.');
    render();
    return;
  }

  if (action === 'use-ocr-preview') {
    if (!ocrReport?.correctedTextPreview) return;
    menuText = ocrReport.correctedTextPreview;
    const items = parseMenuText(menuText);
    ocrReport = buildOcrAdvancedReport(menuText, items, selectedImageName || undefined);
    ocrZoneDraft = buildOcrZoneDraft(menuText, ocrReport);
    ocrStatus = `Aperçu appliqué · ${summarizeOcrReport(ocrReport)}`;
    activeSource = 'manual';
    resetTranslationState('Preview OCR appliquée : traduction à relancer si besoin.');
    render();
    return;
  }

  if (action === 'extract-ocr-zone') {
    const items = parseMenuText(menuText);
    ocrReport = ocrReport ?? buildOcrAdvancedReport(menuText, items, selectedImageName || undefined);
    ocrZoneDraft = buildOcrZoneDraft(menuText, ocrReport);
    ocrStatus = ocrZoneDraft ? 'Zone douteuse isolée. Corrige-la ou analyse-la séparément.' : 'Aucune zone douteuse isolable.';
    render();
    return;
  }

  if (action === 'analyze-ocr-zone') {
    if (!ocrZoneDraft.trim()) return;
    menuText = autoCorrectOcrMenuText(ocrZoneDraft);
    activeSource = 'manual';
    analyzeCurrentMenu('manual');
    return;
  }

  if (action === 'merge-ocr-zone') {
    if (!ocrZoneDraft.trim()) return;
    menuText = mergeZoneIntoMenuText(menuText, autoCorrectOcrMenuText(ocrZoneDraft));
    const items = parseMenuText(menuText);
    ocrReport = buildOcrAdvancedReport(menuText, items, selectedImageName || undefined);
    ocrStatus = 'Zone fusionnée au menu complet.';
    activeSource = 'manual';
    resetTranslationState('Zone OCR fusionnée : traduction à relancer si besoin.');
    render();
    return;
  }

  if (action === 'clear-ocr-zone') {
    ocrZoneDraft = '';
    render();
    return;
  }

  if (action === 'build-translation-report') {
    syncMenuTextFromDom();
    translationReport = buildMenuTranslationReport(menuText, translationSourceLanguage);
    translationStatus = translationReport.summary;
    render();
    return;
  }

  if (action === 'apply-translation') {
    syncMenuTextFromDom();
    translationReport = translationReport ?? buildMenuTranslationReport(menuText, translationSourceLanguage);
    menuText = applyMenuTranslationToText(translationReport);
    const items = parseMenuText(menuText);
    ocrReport = buildOcrAdvancedReport(menuText, items, selectedImageName || undefined);
    ocrZoneDraft = buildOcrZoneDraft(menuText, ocrReport);
    activeSource = 'manual';
    translationStatus = 'Texte enrichi appliqué au champ menu. Tu peux analyser normalement.';
    render();
    return;
  }

  if (action === 'translate-analyze') {
    syncMenuTextFromDom();
    translationReport = buildMenuTranslationReport(menuText, translationSourceLanguage);
    menuText = applyMenuTranslationToText(translationReport);
    translationStatus = `Traduction appliquée puis analyse lancée · ${translationReport.summary}`;
    activeSource = 'manual';
    analyzeCurrentMenu('manual');
    return;
  }

  if (action === 'copy-translated-menu') {
    if (!translationReport) return;
    if (!await copyText(translationReport.analysisText)) return;
    translationStatus = 'Texte traduit/enrichi copié.';
    render();
    return;
  }

  if (action === 'clear-translation-report') {
    resetTranslationState();
    render();
    return;
  }

  if (action === 'analyze') {
    syncMenuTextFromDom();
    analyzeCurrentMenu();
    return;
  }

  if (action === 'set-mode') {
    if (settings.mode === button.dataset.mode) return;
    settings.mode = button.dataset.mode === 'group' ? 'group' : 'single';
    reanalyzeCurrentState();
    persistSettings();
    render();
    return;
  }

  if (action === 'new-profile' || action === 'add-member') {
    syncActiveProfileFromDom();
    const profileId = `profile-${Date.now()}`;
    const profile: UserProfile = {
      ...DEFAULT_PROFILE,
      id: profileId,
      name: 'Profil ' + (profiles.length + 1),
      rules: [],
      allergens: [],
      intolerances: [],
      customForbiddenTerms: [],
      customCautionTerms: [],
    };
    profiles = [profile, ...profiles];
    settings.activeProfileId = profileId;
    settings.enabledProfileIds = uniqueStrings([...settings.enabledProfileIds, profileId]);
    saveProfiles(profiles);
    persistSettings();
    reanalyzeCurrentState();
    if (action === 'add-member') navigateToView('profile');
    else {
      render();
      document.querySelector<HTMLInputElement>('#profileName')?.select();
    }
    return;
  }

  if (action === 'duplicate-profile') {
    syncActiveProfileFromDom();
    const active = getActiveProfile();
    const copy: UserProfile = {
      ...active,
      id: `profile-${Date.now()}`,
      name: `${active.name} copie`,
      enabled: true,
    };
    profiles = [copy, ...profiles];
    settings.activeProfileId = copy.id ?? settings.activeProfileId;
    settings.enabledProfileIds = uniqueStrings([...(settings.enabledProfileIds ?? []), copy.id ?? '']);
    saveProfiles(profiles);
    persistSettings();
    reanalyzeCurrentState();
    render();
    return;
  }

  if (action === 'delete-profile') {
    const active = getActiveProfile();
    if (profiles.length <= 1) return;
    if (!confirmDestructive(`Supprimer définitivement le profil “${active.name}” ?`)) return;
    if (active.id) clearGoal(active.id);
    profiles = profiles.filter((profile) => profile.id !== active.id);
    settings.activeProfileId = profiles[0]?.id ?? DEFAULT_SETTINGS.activeProfileId;
    settings.enabledProfileIds = settings.enabledProfileIds.filter((id) => id !== active.id);
    if (settings.enabledProfileIds.length === 0 && profiles[0]?.id) settings.enabledProfileIds = [profiles[0].id];
    saveProfiles(profiles);
    persistSettings();
    reanalyzeCurrentState();
    render();
    return;
  }

  if (action === 'reset-profiles') {
    if (!confirmDestructive('Réinitialiser tous les profils et effacer les résultats en cours ?')) return;
    importGoals([], [], true);
    profiles = resetAllProfiles();
    settings = normalizeSettings(DEFAULT_SETTINGS);
    results = [];
    groupRows = [];
    currentRecord = null;
    serverAnswers = {};
    serverAssistantStatus = '';
    render();
    return;
  }

  if (action === 'clear-all-local-data') {
    if (!confirmDestructive('Effacer définitivement les profils, scans, restaurants, corrections et caches de cette app ?')) return;
    if (!clearAllLocalData()) return announce('Effacement incomplet. Vérifie le stockage de ce navigateur.');
    window.location.hash = '#/scanner';
    window.location.reload();
    return;
  }

  if (action === 'clear-results') {
    if (!confirmDestructive('Effacer les résultats de l’analyse en cours ?')) return;
    clearCurrentAnalysis();
    navigateToView('scanner');
    return;
  }

  if (action === 'clear-history') {
    if (!confirmDestructive('Effacer tout l’historique des scans sur cet appareil ?')) return;
    clearHistory();
    history = [];
    clearCurrentAnalysis();
    render();
    return;
  }

  if (action === 'refresh-backend') {
    syncStatus = 'Vérification de la connexion…';
    render();
    syncStatus = (await pingBackend())?.ok ? 'Synchronisation disponible.' : 'Service indisponible. Tes données restent sur cet appareil.';
    render();
    return;
  }

  if (action === 'sync-backend') {
    await syncLearningWithBackend();
    return;
  }

  if (action === 'attach-restaurant-scan') {
    const activeRestaurant = getActiveRestaurant();
    if (!activeRestaurant || !currentRecord) return;
    currentRecord = { ...currentRecord, restaurant: activeRestaurant };
    reanalyzeCurrentState();
    saveScanRecord(currentRecord);
    history = loadHistory();
    orderPlanStatus = `Menu associé à ${activeRestaurant.name} sur cet appareil.`;
    render();
    return;
  }

  if (action === 'new-restaurant') {
    activeRestaurantId = '';
    saveActiveRestaurantId('');
    restaurantDraft = createRestaurantDraft(null);
    orderPlanStatus = '';
    render();
    document.getElementById('restaurantName')?.focus();
    return;
  }

  if (action === 'save-restaurant') {
    await saveRestaurantFromDraft();
    return;
  }

  if (action === 'sync-restaurants') {
    await syncRestaurantsWithBackend();
    return;
  }

  if (action === 'load-restaurant') {
    const id = button.dataset.restaurantId;
    if (id) loadRestaurantIntoDraft(id);
    return;
  }

  if (action === 'clear-restaurant') {
    clearActiveRestaurant();
    return;
  }

  if (action === 'restaurant-i-am-here') {
    await markRestaurantAsHere();
    return;
  }

  if (action === 'restaurant-i-am-here-id') {
    const id = button.dataset.restaurantId;
    if (!id) return;
    await markRestaurantAsHere(id);
    return;
  }

  if (action === 'toggle-active-restaurant-favorite') {
    await toggleFavoriteRestaurant();
    return;
  }

  if (action === 'toggle-restaurant-favorite-id') {
    const id = button.dataset.restaurantId;
    if (!id) return;
    await toggleFavoriteRestaurant(id);
    return;
  }

  if (action === 'restaurant-load-known-menu') {
    loadKnownMenuForRestaurant();
    return;
  }

  if (action === 'restaurant-load-known-menu-id') {
    const id = button.dataset.restaurantId;
    if (!id) return;
    loadKnownMenuForRestaurant(id);
    return;
  }

  if (action === 'restaurant-copy-known-menu') {
    await copyKnownMenuForRestaurant();
    return;
  }

  if (action === 'restaurant-remote-search') {
    await fetchRestaurantRemoteSearch();
    return;
  }

  if (action === 'forget-restaurant') {
    const id = button.dataset.restaurantId;
    if (!id) return;
    const restaurant = findRestaurantCandidateById(id);
    if (!confirmDestructive(`Oublier la fiche “${restaurant?.name ?? 'ce restaurant'}” sur cet appareil ?`)) return;
    restaurantMemories = removeRestaurantMemory(id);
    if (activeRestaurantId === id) {
      activeRestaurantId = '';
      restaurantDraft = createRestaurantDraft(null);
    }
    orderPlanStatus = 'Restaurant oublié localement.';
    render();
    return;
  }

  if (action === 'copy-order-plan') {
    await copyCurrentOrderPlan(button);
    return;
  }

  if (action === 'copy-safe-order-plan') {
    await copySafeOrderPlan(button);
    return;
  }

  if (action === 'copy-server-assistant-main') {
    await copyServerAssistantText(button, 'main');
    return;
  }

  if (action === 'copy-server-assistant-compact') {
    await copyServerAssistantText(button, 'compact');
    return;
  }

  if (action === 'copy-server-assistant-emergency') {
    await copyServerAssistantText(button, 'emergency');
    return;
  }

  if (action === 'copy-server-answer-sheet') {
    await copyServerAssistantText(button, 'answers');
    return;
  }

  if (action === 'save-server-answer-sheet') {
    saveServerAssistantAnswersToRecord();
    return;
  }

  if (action === 'speak-server-assistant') {
    speakServerAssistant();
    return;
  }

  if (action === 'reset-server-answers') {
    if (!confirmDestructive('Effacer toutes les réponses notées pour cet échange ?')) return;
    serverAnswers = {};
    serverAssistantStatus = 'Réponses serveur réinitialisées.';
    render();
    return;
  }

  if (action === 'community-sync') {
    await syncCommunityDatabase();
    return;
  }

  if (action === 'community-fetch-db') {
    await fetchPublicDatabaseToCache();
    return;
  }

  if (action === 'community-import-public-db') {
    importPublicDatabaseIntoLearnedMemory();
    return;
  }

  if (action === 'community-export-json') {
    exportCommunityData();
    return;
  }

  if (action === 'community-clear-queue') {
    if (!confirmDestructive('Vider toute la file locale de corrections préparées ?')) return;
    clearLocalCommunityQueue();
    return;
  }

  if (action === 'moderation-load') {
    await loadModerationQueue();
    return;
  }

  if (action === 'moderation-load-cache') {
    loadModerationFromCache();
    return;
  }

  if (action === 'moderation-apply-safe-batch') {
    await applySafeModerationBatch();
    return;
  }

  if (action === 'moderation-set-status') {
    const id = button.dataset.contributionId;
    const status = button.dataset.status as ContributionStatus | undefined;
    if (!id || !status) return;
    await moderateContributionStatus(id, status);
    return;
  }

  if (action === 'moderation-apply-recommendation') {
    const id = button.dataset.contributionId;
    const status = button.dataset.status as ContributionStatus | undefined;
    const trust = Number(button.dataset.trust);
    if (!id || !status) return;
    await moderateContributionStatus(id, status, Number.isFinite(trust) ? trust : undefined);
    return;
  }

  if (action === 'moderation-copy-summary') {
    const id = button.dataset.contributionId;
    if (!id) return;
    await copyModerationSummary(id);
    return;
  }

  if (action === 'moderation-merge-cluster') {
    const key = button.dataset.clusterKey;
    if (!key) return;
    await mergeModerationClusterByKey(key);
    return;
  }

  if (action === 'learn-dish') {
    const itemId = button.dataset.itemId;
    if (!itemId) return;
    openLearningDraftFromResult(itemId);
    return;
  }

  if (action === 'share-dish-public') {
    const itemId = button.dataset.itemId;
    if (!itemId) return;
    await queueContributionFromResult(itemId);
    return;
  }

  if (action === 'edit-learned-dish') {
    const id = button.dataset.learnedId;
    if (!id) return;
    openLearningDraftFromMemory(id);
    return;
  }

  if (action === 'share-learned-public') {
    const id = button.dataset.learnedId;
    if (!id) return;
    queueContributionFromLearnedDish(id);
    return;
  }

  if (action === 'learning-close') {
    learningDraft = null;
    render();
    return;
  }

  if (action === 'learning-add-ingredient') {
    const id = button.dataset.ingredientId;
    if (!id) return;
    addIngredientToLearningDraft(id);
    return;
  }

  if (action === 'learning-remove-ingredient') {
    const id = button.dataset.ingredientId;
    if (!id) return;
    removeIngredientFromLearningDraft(id);
    return;
  }

  if (action === 'learning-pack') {
    const packId = button.dataset.packId;
    if (!packId) return;
    addLearningPack(packId);
    return;
  }

  if (action === 'learning-clear') {
    if (!confirmDestructive('Retirer tous les ingrédients sélectionnés de cette correction ?')) return;
    clearLearningIngredients();
    return;
  }

  if (action === 'learning-save') {
    await saveLearningDraft();
    return;
  }

  if (action === 'forget-learned-dish') {
    const id = button.dataset.learnedId;
    if (!id) return;
    const learnedDish = learnedDishes.find((item) => item.id === id);
    if (!confirmDestructive(`Oublier la correction “${learnedDish?.name ?? 'ce plat'}” ?`)) return;
    removeLearnedDish(id);
    learnedDishes = getLearnedDishes();
    syncStatus = 'Correction oubliée localement.';
    reanalyzeCurrentState();
    render();
    return;
  }

  if (action === 'load-history') {
    const record = history.find((item) => item.id === button.dataset.recordId);
    if (!record) return;
    if (reading) return announce('Attends la fin de la lecture du menu.');
    if (menuText.trim() && menuText !== currentRecord?.rawText && !confirmDestructive('Remplacer le texte en cours par ce menu ?')) return;
    resetReader();
    menuText = record.rawText;
    readerTab = 'text';
    currentRecord = record;
    activeSource = record.source;
    offLookups = {};
    settings.resultSearch = '';
    settings.statusFilter = 'all';
    persistSettings();
    reanalyzeCurrentState();
    navigateToView('results');
    return;
  }

  if (action === 'copy-questions') {
    const itemId = button.dataset.itemId;
    if (!itemId) return;
    const result = findSingleResult(itemId);
    const text = result?.askServerQuestions.join('\n') || 'Aucune question nécessaire.';
    if (!await copyText(text)) return;
    button.textContent = 'Copié';
    return;
  }

  if (action === 'copy-group-questions') {
    const itemId = button.dataset.itemId;
    if (!itemId) return;
    const row = findGroupRow(itemId);
    const text = uniqueStrings(row?.results.flatMap((result) => result.askServerQuestions) ?? []).join('\n') || 'Aucune question nécessaire.';
    if (!await copyText(text)) return;
    button.textContent = 'Copié';
    return;
  }

  if (action === 'copy-question-sheet') {
    if (!currentRecord) return;
    const sheet = selectedIds.size ? getCurrentServerAssistantBundle()?.mainScript.fullText : buildQuestionSheet(currentRecord);
    if (!sheet || !await copyText(sheet)) return;
    button.textContent = 'Questions copiées';
    return;
  }

  if (action === 'export-json') {
    if (currentRecord) downloadScanAsJson(currentRecord);
    return;
  }

  if (action === 'off-lookup') {
    const itemId = button.dataset.itemId;
    if (!itemId) return;
    const result = findSingleResult(itemId);
    if (!result) return;

    button.textContent = 'Recherche en cours…';
    const lookup = await lookupOpenFoodFacts(result.menuItem.rawName).catch(() => null);
    if (!button.isConnected) return;
    if (!lookup) {
      offLookups[itemId] = 'Aucune source produit exploitable trouvée. Pour un plat restaurant, la confirmation serveur reste prioritaire.';
    } else {
      const urlPart = lookup.url && /^https:\/\/(?:[\w-]+\.)?openfoodfacts\.org\//i.test(lookup.url) ? `<br><a href="${escapeHtml(lookup.url)}" target="_blank" rel="noreferrer">Ouvrir la fiche source</a>` : '';
      offLookups[itemId] = `Source ${lookup.source} · confiance ${lookup.confidence}<br><strong>Ingrédients trouvés :</strong> ${escapeHtml(lookup.ingredients.join(', ') || 'non renseignés')}<br><strong>Allergènes :</strong> ${escapeHtml(lookup.allergens.join(', ') || 'non renseignés')}${urlPart}`;
    }
    const actions = button.closest('.result-actions-drawer')!;
    actions.previousElementSibling?.closest('.lookup-box')?.remove();
    actions.insertAdjacentHTML('beforebegin', `<div class="lookup-box">${offLookups[itemId]}</div>`);
    button.textContent = 'Chercher sur Open Food Facts';
  }
});

app.addEventListener('change', async (event) => {
  const target = event.target as HTMLInputElement | HTMLSelectElement;

  if (target.id === 'vaultFile') return;
  if (target instanceof HTMLInputElement && target.type === 'file') {
    const file = target.files?.[0];
    target.value = '';
    if (!file) return;
    if (target.id !== 'profileFile') return readFile(file, target.id === 'cameraInput');
    try {
      const transfer = await importProfiles(file, profiles);
      profiles = transfer.profiles;
      saveProfiles(profiles);
      persistSettings();
      reanalyzeCurrentState();
      profileTransferStatus = `Profils ajoutés : ${transfer.added} · Déjà présents : ${transfer.skipped}.`;
    } catch (error) {
      profileTransferStatus = error instanceof Error ? error.message : 'Import impossible.';
    }
    render();
    return;
  }

  if (target.id === 'riskFirst' && target instanceof HTMLInputElement) {
    settings.riskFirst = target.checked;
    persistSettings();
    render();
    return;
  }

  if (target.id === 'statusFilter' && target instanceof HTMLSelectElement) {
    settings.statusFilter = target.value as AppSettings['statusFilter'];
    persistSettings();
    render();
    return;
  }

  if (target.id === 'moderationFilter' && target instanceof HTMLSelectElement) {
    moderationFilter = target.value as typeof moderationFilter;
    render();
    return;
  }

  if (target.id === 'restaurantSort' && target instanceof HTMLSelectElement) {
    settings.restaurantSort = target.value as AppSettings['restaurantSort'];
    persistSettings();
    render();
    return;
  }

  if (target.id === 'restaurantOnlyFavorites' && target instanceof HTMLInputElement) {
    settings.restaurantOnlyFavorites = target.checked;
    persistSettings();
    render();
    return;
  }

  if (target.id === 'translationSourceLanguage' && target instanceof HTMLSelectElement) {
    translationSourceLanguage = target.value as MenuTranslationLanguage;
    resetTranslationState(`Langue source ${menuTranslationLanguageLabel(translationSourceLanguage)} sélectionnée. Relance “Traduire menu”.`);
    render();
    return;
  }

  if (target.matches('select[data-action="server-answer-select"]') && target instanceof HTMLSelectElement) {
    const questionId = target.dataset.questionId;
    const answer = target.value as ServerAnswerValue;
    if (!questionId) return;
    if (answer === 'unanswered') delete serverAnswers[questionId];
    else serverAnswers[questionId] = answer;
    serverAssistantStatus = `Réponse serveur notée : ${answerValueLabel(answer)}.`;
    render();
    return;
  }

  if (target.id === 'serverAssistantLanguage' && target instanceof HTMLSelectElement) {
    serverAssistantLanguage = target.value as ServerAssistantLanguage;
    serverAssistantStatus = 'Langue de l’assistant serveur mise à jour.';
    render();
    return;
  }

  if (target.id === 'serverAssistantTone' && target instanceof HTMLSelectElement) {
    serverAssistantTone = target.value as ServerAssistantTone;
    serverAssistantStatus = 'Ton de l’assistant serveur mis à jour.';
    render();
    return;
  }

  if (target.id === 'serverAssistantUrgency' && target instanceof HTMLSelectElement) {
    serverAssistantUrgency = target.value as ServerAssistantUrgency;
    serverAssistantStatus = 'Priorité de l’assistant serveur mise à jour.';
    render();
    return;
  }

  if (target.id === 'activeProfileId' && target instanceof HTMLSelectElement) {
    settings.activeProfileId = target.value;
    persistSettings();
    reanalyzeCurrentState();
    render();
    return;
  }

  if (target.matches('input[data-kind="group-profile"]')) {
    settings.enabledProfileIds = Array.from(document.querySelectorAll<HTMLInputElement>('input[data-kind="group-profile"]:checked')).map((input) => input.value);
    if (!settings.enabledProfileIds.includes(settings.activeProfileId)) {
      settings.enabledProfileIds.push(settings.activeProfileId);
    }
    persistSettings();
    reanalyzeCurrentState();
    render();
    return;
  }

  if (target.matches('input[data-kind], #strictness')) {
    enforceExclusiveDietRule(target);
    syncActiveProfileFromDom();
    reanalyzeCurrentState();
    render();
  }
});

app.addEventListener('input', (event) => {
  const target = event.target as HTMLInputElement | HTMLTextAreaElement;

  if (target.id === 'resultSearch') {
    settings.resultSearch = target.value;
    persistSettings();
    renderPreservingInput(target);
    return;
  }

  if (target.id === 'communitySearch') {
    searchCommunityCache(target.value);
    renderPreservingInput(target);
    return;
  }

  if (target.id === 'moderationSearch') {
    moderationSearch = target.value;
    renderPreservingInput(target, '.moderation-drawer');
    return;
  }

  if (target.id === 'restaurantSearch') {
    settings.restaurantSearch = target.value;
    persistSettings();
    renderPreservingInput(target);
    return;
  }

  if (target.id === 'restaurantCityFilter') {
    settings.restaurantCityFilter = target.value;
    persistSettings();
    renderPreservingInput(target, '.restaurant-filters');
    return;
  }

  if (['restaurantName', 'restaurantCity', 'restaurantAddress', 'restaurantNotes'].includes(target.id)) {
    syncRestaurantDraftFromDom();
    return;
  }

  if (target.id === 'learningSearch') {
    updateLearningSearchResults(target.value);
    return;
  }

  if (['learningRestaurant', 'learningAliases', 'learningNotes'].includes(target.id)) {
    syncLearningDraftFromDom();
    return;
  }

  if (target.id === 'ocrZoneDraft') {
    ocrZoneDraft = target.value;
    for (const action of ['analyze-ocr-zone','merge-ocr-zone','clear-ocr-zone']) {
      const btn = document.querySelector<HTMLButtonElement>(`[data-action="${action}"]`);
      if (btn) btn.disabled = !ocrZoneDraft.trim();
    }
    return;
  }

  if (target.id === 'menuText') {
    menuText = target.value;
    if (!selectedImageFile) activeSource = 'manual';
    translationReport = null;
    translationStatus = '';
    readError = '';
    ocrReport = null;
    document.querySelector('.reader .error')?.remove();
    return;
  }
  if (['profileName', 'forbiddenTerms', 'cautionTerms'].includes(target.id)) {
    syncActiveProfileFromDom();
    reanalyzeCurrentState();
  }
});

window.addEventListener('keydown', (event) => {
  if (!learningDraft) return;
  if (event.key === 'Escape') {
    learningDraft = null;
    render();
    return;
  }
  if (event.key !== 'Tab') return;

  const dialog = document.querySelector<HTMLElement>('#learningDialog');
  if (!dialog) return;
  const focusable = Array.from(dialog.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'));
  if (!focusable.length) {
    event.preventDefault();
    dialog.focus();
    return;
  }
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});

window.addEventListener('hashchange', () => {
  window.scrollTo({ top: 0, behavior: 'auto' });
  render();
});

initNutrition(app, render);
initNearby(app, render, restaurant => {
  setRestaurantActive(restaurant);
  location.hash = '#/restaurants';
  announce(restaurant.name + ' ajouté à tes adresses.');
}, (restaurant, knownMenu) => {
  if (reading) return announce('Attends la fin de la lecture du menu.');
  resetReader();
  setRestaurantActive(restaurant);
  menuText = knownMenu;
  readerTab = 'text';
  activeSource = 'manual';
  resetTranslationState();
  navigateToView('scanner');
});
initCommunityCloud(app, render, () => communityQueue,
  item => { communityQueue = updateCommunityContribution(item); },
  db => {
    publicDbCache = db;
    saveCachedPublicDatabase(db);
    searchCommunityCache(communitySearch);
  });
initAccount(app, render, () => ({
  profiles,
  activeId: settings.activeProfileId,
  goals: exportGoals().filter(goal => profiles.some(p => p.id === goal.profileId)),
  updatedAt: new Date().toISOString(),
}), value => {
  profiles = value.profiles;
  saveProfiles(profiles);
  importGoals(value.goals ?? [], profiles.map(p => p.id!), true);
  settings = { ...settings, activeProfileId: value.activeId, enabledProfileIds: [value.activeId], mode: 'single' };
  persistSettings();
  reanalyzeCurrentState();
});
reanalyzeCurrentState();
render();
