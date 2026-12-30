import { icon, escapeHtml as html, type IconName } from './ui';
import { examples } from './data/examples';
import { EU_MAJOR_ALLERGENS } from './data/ingredients';
import { RULE_LABELS, STRICTNESS_LABELS } from './data/rules';
import type { RuleId, Strictness, UserProfile } from './types';

export type MenuInput = 'photo' | 'text' | 'pdf';
type ScannerState = {
  tab: MenuInput;
  menu: string;
  busy: boolean;
  status: string;
  error: string;
  filename: string;
  preview: string;
  progress: number;
  restaurant?: string;
};

const tabs: [MenuInput, IconName, string][] = [
  ['photo', 'Camera', 'Photo'], ['text', 'Type', 'Texte'], ['pdf', 'FileText', 'PDF'],
];
export function renderReader(state: ScannerState) {
  const {tab, menu, busy, status, error, filename, progress, preview, restaurant} = state;
  const pdf = tab === 'pdf';
  return `
  <section class="reader panel" aria-label="Importer un menu">
    <div class="read-tabs" role="group" aria-label="Format du menu">
      ${tabs.map(([id, glyph, label]) => `<button data-action="reader-tab" data-tab="${id}" aria-pressed="${tab === id}" ${busy ? 'disabled' : ''}>${icon(glyph, 20)}${label}</button>`).join('')}
    </div>
    <input id="imageInput" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" hidden>
    <input id="cameraInput" type="file" accept="image/*" capture="environment" hidden>
    <input id="pdfInput" type="file" accept="application/pdf,.pdf" hidden>
    ${busy ? `<div class="drop-area working" role="status">
      <img class="mascot" alt="" src="/tomate.webp" />
      <h2>${html(filename)}</h2>
      <progress value="${progress}" max="1" aria-label="Lecture en cours"></progress>
      <span class="status-line">${html(status)}</span>
    </div>` : tab === 'text' ? `
    <div class="editor">
      <div class="editor-row"><label for="menuText">${filename ? 'Vérifie le texte extrait' : 'Texte du menu'}</label>
        <button class="text-btn" data-action="reset-input">${icon('RotateCcw', 15)} Effacer</button>
      </div>
      ${filename ? `<div class="attachment">
        ${preview ? `<button data-action="zoom" class="photo-thumb" aria-label="Agrandir la photo"><img src="${preview}" alt="">${icon('ZoomIn', 15)}</button>` : icon('FileText')}
        <div><strong>${html(filename)}</strong><small>${html(status)}</small></div>
        <button class="icon-btn" data-action="run-ocr" title="Relancer la lecture" aria-label="Relancer la lecture">${icon('RotateCcw', 18)}</button>
      </div>` : ''}
      <textarea id="menuText" rows="6" spellcheck="false" maxlength="80000" placeholder="Colle ou saisis un plat par ligne…&#10;&#10;Pizza Margherita – tomate, mozzarella, basilic 12 €&#10;Risotto aux champignons 14 €">${html(menu)}</textarea>
      <div class="editor-row">
        <button class="text-btn" data-action="show-translation">${icon('Languages')} Traduire</button>
        <button class="primary" data-action="analyze">Analyser le menu ${icon('ArrowRight')}</button>
      </div>
    </div>` : `
    <div class="drop-area" id="dropArea">
      <img class="mascot" src="/tomate.webp" alt="" fetchpriority="high">
      <h2>${pdf ? 'Dépose ton PDF ici' : 'Dépose la photo de ton menu ici'}</h2>
      <p>${pdf ? 'PDF texte ou numérisé · 10 pages, 15 Mo max.' : 'JPG, PNG ou WEBP · 15 Mo max.'}</p>
      <div class="upload-actions">
        <button class="primary" data-action="browse-file">${icon('Upload')}${pdf ? 'Importer un PDF' : 'Importer une photo'}</button>
        ${pdf ? '' : `<button class="ghost" data-action="capture-camera">${icon('Camera')}Prendre une photo</button>`}
      </div>
    </div>`}
    ${error ? `<div class="error" role="alert">${icon('TriangleAlert')}${html(error)}</div>` : ''}
    ${menu && tab !== 'text' && !busy ? `<button class="text-btn resume" data-action="reader-tab" data-tab="text">${icon('FileText', 16)} Reprendre le texte en cours ${icon('ArrowRight', 16)}</button>` : ''}
    ${restaurant ? `<div class="local-note">${icon('MapPin', 16)}${html(restaurant)} <button class="text-btn" data-action="clear-restaurant">Détacher</button></div>` : ''}
    <div class="local-note">${icon('LockKeyhole', 15)} Ton menu reste sur ton appareil.</div>
  </section>`;
}

const quickRules: [RuleId, IconName, string][] = [
  ['vegetarian','Leaf','#3b883f'], ['vegan','Sprout','#368667'], ['halal','Moon','#4e7a9c'],
  ['gluten_free','WheatOff','#bf8112'], ['no_pork','Ham','#ce6362'], ['no_alcohol','WineOff','#8364b8'],
];

export function renderPreferences(profile: UserProfile, groupPicker: string, multiple: boolean) {
  const alerts = [
    ...profile.allergens.map(id => ({ id, kind: profile.severeAllergens?.includes(id) ? 'Allergie grave' : 'Allergie' })),
    ...profile.intolerances.map(id => ({ id, kind: 'Intolérance' })),
  ];
  const otherRules = profile.rules.filter(rule => !quickRules.some(([id]) => id === rule));
  return `<aside class="preferences panel">
    <div class="pref-title">
      ${icon('SlidersHorizontal', 22)}
      <h2>${groupPicker ? 'Profils du groupe' : 'Profil alimentaire'}</h2>
      <a href="#/profile" class="icon-btn" title="Modifier mon profil" aria-label="Modifier mon profil">${icon('Pencil', 17)}</a>
    </div>
    ${groupPicker ? `<div class="pref-group">${groupPicker}<button class="ghost" data-action="add-member">${icon('Plus')}Ajouter un profil</button>
      <p class="muted">Chaque plat sera vérifié pour toutes les personnes cochées. Un conflit individuel suffit à exclure un plat commun.</p></div>` : `
    ${multiple ? `<button class="text-btn" data-action="profiles">${icon('UserRound')}${html(profile.name)} ${icon('ChevronDown')}</button>` : ''}
    <div class="pref-section">
      <div class="editor-row"><h3>Régimes et préférences</h3>
        <button class="text-btn accent" data-action="open-preferences" data-panel="diet">Tout voir ${icon('ChevronRight', 15)}</button>
      </div>
      <div class="diet-options">
        ${quickRules.map(([id, glyph, tint]) => `<button data-action="quick-rule" data-rule="${id}" aria-pressed="${profile.rules.includes(id)}">
          <span style="color:${tint}">${icon(glyph,18)}</span>${RULE_LABELS[id]}
        </button>`).join('')}
        ${otherRules.map(id => `<button data-action="quick-rule" data-rule="${id}" aria-pressed="true">${icon('Check',16)}${RULE_LABELS[id]}</button>`).join('')}
      </div>
      ${profile.customForbiddenTerms.length + profile.customCautionTerms.length ? `<a class="text-btn" href="#/profile/personal">${profile.customForbiddenTerms.length + profile.customCautionTerms.length} termes personnels ${icon('ChevronRight',14)}</a>` : ''}
    </div>
    <div class="pref-section">
      <h3>Allergies et intolérances</h3>
      <div class="allergy-list">
        ${alerts.map(alert => `<button data-action="open-preferences" data-panel="${alert.kind.startsWith('Allergie') ? 'allergies' : 'intolerances'}">${alert.kind} · ${html(EU_MAJOR_ALLERGENS.find(a => a.id === alert.id)?.label ?? alert.id)}</button>`).join('')}
        <button class="add-alert" data-action="open-preferences" data-panel="allergies">${icon('Plus',17)} Ajouter${alerts.length ? '' : ' une restriction'}</button>
      </div>
    </div>
    <label class="risk-level">${icon('ShieldCheck',20)} Niveau de prudence
      <span class="level-select"><select id="strictness">${(['relaxed','normal','strict'] as Strictness[]).map(id => `<option value="${id}" ${profile.strictness === id ? 'selected' : ''}>${STRICTNESS_LABELS[id]}</option>`).join('')}</select>${icon('ChevronDown', 15)}</span>
    </label>`}
  </aside>`;
}

export function renderExamples(expanded: boolean, busy: boolean) {
  return `<section class="examples">
    <div class="editor-row">
      <h2>Essayer avec un exemple</h2>
      <button class="text-btn" data-action="toggle-examples" aria-expanded="${expanded}">${expanded ? 'Réduire' : 'Tout voir'} ${icon(expanded ? 'ChevronDown' : 'ArrowRight',17)}</button>
    </div>
    <div class="sample-list">
      ${examples.slice(0, expanded ? examples.length : 4).map(({id, name}, index) => `
        <button class="sample" data-action="sample" data-sample-id="${id}" ${busy ? 'disabled' : ''}>
          ${index < 4 ? `<span class="sample-photo food-${index}" aria-hidden="true"><img src="/menus.webp" alt=""></span>` : ''}
          <span class="sample-title">${html(name)}${icon('ArrowUpRight', 18)}</span>
        </button>`).join('')}
    </div>
  </section>`;
}
