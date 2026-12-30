import { captureMenuPhoto, isNativeCameraAvailable } from './engine/camera';
import { EU_MAJOR_ALLERGENS } from './data/ingredients';
import { RULE_LABELS, RULE_DESCRIPTIONS } from './data/rules';
import { icon, escapeHtml as html, announce } from './ui';
import type { AllergenId, RuleId, UserProfile } from './types';

export function showDialog(title: string, content: string) {
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-labelledby', 'dialog-title');
  dialog.innerHTML = `<div class="dialog-head"><h2 id="dialog-title">${html(title)}</h2>
    <button class="icon-btn" aria-label="Fermer" data-close>${icon('X')}</button></div>${content}`;
  document.body.append(dialog);
  dialog.addEventListener('click', event => {
    const target = event.target as Element;
    if (target.closest('[data-close],a')) dialog.close();
    if (target === dialog) {
      const r = dialog.getBoundingClientRect();
      if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close();
    }
  });
  dialog.addEventListener('close', () => dialog.remove(), {once:true});
  dialog.showModal();
  return dialog;
}

export function severeOptions(profile: UserProfile): string {
  if (!profile.allergens.length) return '';
  return `<div class="severe-options">
    <strong>Quelles allergies sont graves ?</strong>
    <p>Les allergies cochées ici seront signalées comme graves au serveur. Toutes les allergies déclarées bloquent un plat en cas de détection.</p>
    <div class="actions">${EU_MAJOR_ALLERGENS.filter(entry => profile.allergens.includes(entry.id)).map(entry =>
      `<label class="toggle"><input type="checkbox" data-kind="severe" value="${entry.id}"
        ${profile.severeAllergens?.includes(entry.id) ? 'checked' : ''}>${html(entry.label)}</label>`).join('')}</div>
  </div>`;
}

export function editPreferences(profile: UserProfile, panel: string, apply: (next: UserProfile) => void) {
  const panels = { diet: 'Régimes', allergies: 'Allergies', intolerances: 'Intolérances' };
  const draft = structuredClone(profile);
  const dialog = showDialog('Préférences · ' + profile.name, `
    <div class="dialog-content">
      <div class="pref-tabs">${Object.entries(panels).map(([id,label]) => `<button data-panel="${id}">${label}</button>`).join('')}</div>
      <div id="options"></div>
    </div>
    <div class="dialog-foot"><button class="ghost" data-close>Annuler</button><button class="primary" data-save>Enregistrer ${icon('Check')}</button></div>`);
  function paint() {
    dialog.querySelectorAll<HTMLButtonElement>('[data-panel]').forEach(btn => btn.setAttribute('aria-pressed',String(btn.dataset.panel === panel)));
    const property = panel === 'diet' ? 'rules' : panel === 'allergies' ? 'allergens' : 'intolerances';
    const choices = panel === 'diet'
      ? Object.entries(RULE_LABELS).map(([id, label]) => ({id, label, examples: RULE_DESCRIPTIONS[id as RuleId]}))
      : EU_MAJOR_ALLERGENS;
    const hint = panel === 'allergies' ? 'Un allergène détecté bloque le plat. Demande aussi confirmation pour les traces.'
      : panel === 'diet' ? 'Ces règles s’appliquent à chaque analyse.' : 'Une intolérance déclenche une alerte selon le niveau de prudence.';
    dialog.querySelector('#options')!.innerHTML = `<p class="muted">${hint}</p><div class="check-grid">
      ${choices.map(({id, label, examples}) => `<label class="check-card" title="${html(examples)}">
        <input type="checkbox" value="${id}" ${(draft[property] as string[]).includes(id) ? 'checked' : ''}><span>${html(label)}</span>
      </label>`).join('')}</div><div id="severe-allergies">${panel === 'allergies' ? severeOptions(draft) : ''}</div><a class="text-btn" href="#/profile/personal">Mes termes personnalisés ${icon('ChevronRight', 16)}</a>`;
  }
  paint();
  dialog.addEventListener('change', event => {
    const input = event.target as HTMLInputElement;
    if (panel === 'diet') {
      draft.rules = toggleDiet(draft.rules, input.value as RuleId);
      dialog.querySelectorAll<HTMLInputElement>('input').forEach(box => box.checked = draft.rules.includes(box.value as RuleId));
    } else {
      if (input.dataset.kind === 'severe') {
        const previous = draft.severeAllergens ?? [];
        draft.severeAllergens = input.checked ? [...previous, input.value as AllergenId] : previous.filter(id => id !== input.value);
        return;
      }
      const key = panel === 'allergies' ? 'allergens' : 'intolerances';
      const id = input.value as AllergenId;
      draft[key] = input.checked ? [...draft[key], id] : draft[key].filter(item => item !== id);
      if (panel === 'allergies') {
        draft.severeAllergens = (draft.severeAllergens ?? []).filter(item => draft.allergens.includes(item));
        dialog.querySelector('#severe-allergies')!.innerHTML = severeOptions(draft);
      }
    }
  });
  dialog.addEventListener('click', (event) => {
    const button = (event.target as Element).closest('button');
    if (button?.dataset.panel) {
      panel = button.dataset.panel;
      paint();
    }
    if (button?.hasAttribute('data-save')) {
      dialog.close();
      apply(draft);
    }
  });
}

export function toggleDiet(values: RuleId[], id: RuleId) {
  const exclusive = ['vegetarian','vegan','pescetarian'];
  if (values.includes(id)) return values.filter(rule => rule !== id);
  return [...values.filter(rule => !exclusive.includes(id) || !exclusive.includes(rule)), id];
}

export async function takePhoto() {
  if (isNativeCameraAvailable()) return captureMenuPhoto();
  if (!navigator.mediaDevices?.getUserMedia || navigator.maxTouchPoints > 0) {
    document.getElementById('cameraInput')?.click();
    return null;
  }
  const dialog = showDialog('Prendre une photo', `<div class="dialog-content">
    <video autoplay muted playsinline></video><p class="muted">Autorise l’accès à la caméra puis cadre ton menu.</p>
    <div class="actions"><button class="ghost" data-upload>Importer une photo</button>
    <button class="primary" data-capture disabled>${icon('Camera')}Prendre la photo</button></div></div>`);
  const video = dialog.querySelector('video')!;
  const capture = dialog.querySelector('button[data-capture]') as HTMLButtonElement;
  dialog.querySelector('[data-upload]')!.addEventListener('click', () => {
    dialog.close();
    document.getElementById('imageInput')?.click();
  });
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({video:{ facingMode:'environment', width: {ideal: 2048} }});
  } catch {
    dialog.querySelector('p')!.textContent = 'Caméra indisponible. Vérifie les autorisations du navigateur ou importe une photo.';
    video.hidden = capture.hidden = true;
    return null;
  }
  const stop = () => stream.getTracks().forEach(track => track.stop());
  if (!dialog.open) { stop(); return null; }
  video.srcObject = stream;
  video.onloadeddata = () => { capture.disabled = false; };
  return new Promise<File | null>(resolve => {
    dialog.addEventListener('close', () => { stop(); resolve(null); }, {once: true});
    capture.onclick = () => {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext('2d')!.drawImage(video,0,0);
      canvas.toBlob(blob => {
        if (!blob) announce('Impossible de prendre la photo.');
        resolve(blob ? new File([blob],'Menu.jpg',{type:blob.type}) : null);
        dialog.close();
      }, 'image/jpeg', 0.94);
    };
  });
}
