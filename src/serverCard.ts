import './serverCard.css';
import { showDialog } from './dialogs';
import { languageName, type ServerAssistantLanguage, type ServerAssistantScript } from './engine/serverAssistant';
import { escapeHtml, icon } from './ui';

const dishLabels: Record<ServerAssistantLanguage, string> = {
  fr: 'Plats sélectionnés',
  en: 'Selected dishes',
  es: 'Platos seleccionados',
  it: 'Piatti selezionati',
  de: 'Ausgewählte Gerichte',
};

function cardContent(language: ServerAssistantLanguage, dishes: string[], script: ServerAssistantScript): string {
  // The text version appends the selection to the greeting. Render that list separately here.
  const greeting = script.intro.split(/\n(?:Plats|Dishes|Platos|Piatti|Gerichte) · /, 1)[0];
  return `
    <h3>${escapeHtml(greeting)}</h3>
    ${dishes.length ? `<div class="server-card-dishes">
      <h4>${icon('HandPlatter', 21)}${dishLabels[language]}</h4>
      <ul>${dishes.map(dish => `<li><bdi>${escapeHtml(dish)}</bdi></li>`).join('')}</ul>
    </div>` : ''}
    <ol class="server-card-questions">
      ${script.lines.map(question => {
        const allergy = /allerg|al[eé]rg/iu.test(question);
        return `<li ${allergy ? 'class="server-card-allergy"' : ''}>
          ${allergy ? icon('TriangleAlert', 22) : ''}
          <span>${escapeHtml(question)}</span>
        </li>`;
      }).join('')}
    </ol>
    <p class="server-card-outro">${escapeHtml(script.outro)}</p>`;
}

export function showServerCard(
  language: ServerAssistantLanguage,
  dishes: string[],
  getScript: (lang: ServerAssistantLanguage) => ServerAssistantScript,
): void {
  const languages = Object.keys(dishLabels) as ServerAssistantLanguage[];
  const dialog = showDialog('Montrer au serveur', `
    <div class="server-card-controls">
      <label>${icon('Languages')}<select aria-label="Langue de la carte">
        ${languages.map(lang => `<option lang="${lang}" value="${lang}" ${lang === language ? 'selected' : ''}>${languageName(lang)}</option>`).join('')}
      </select></label>
      <button class="ghost" type="button" data-print-card>${icon('Printer', 18)} Imprimer</button>
    </div>
    <article class="server-card-sheet" aria-live="polite" aria-atomic="true"></article>`);
  dialog.classList.add('server-card-dialog');
  const sheet = dialog.querySelector<HTMLElement>('.server-card-sheet')!;
  const select = dialog.querySelector('select')!;
  function render(lang: ServerAssistantLanguage) {
    sheet.lang = lang;
    sheet.innerHTML = cardContent(lang, dishes, getScript(lang));
    dialog.scrollTop = 0;
  }
  render(language);
  select.addEventListener('change', () => render(select.value as ServerAssistantLanguage));
  dialog.querySelector('[data-print-card]')!.addEventListener('click', () => window.print());

  // A modal lives in the browser's top layer and may be clipped to the first printed page.
  const printSheet = document.createElement('article');
  printSheet.className = 'server-card-sheet server-card-print';
  function preparePrint() {
    printSheet.lang = sheet.lang;
    printSheet.innerHTML = sheet.innerHTML;
    document.body.append(printSheet);
  }
  const removePrint = () => printSheet.remove();
  window.addEventListener('beforeprint', preparePrint);
  window.addEventListener('afterprint', removePrint);
  dialog.addEventListener('close', () => {
    window.removeEventListener('beforeprint', preparePrint);
    window.removeEventListener('afterprint', removePrint);
    removePrint();
  }, { once: true });
}
