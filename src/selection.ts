import type { DecisionStatus, MenuItem } from './types';
import { icon, escapeHtml } from './ui';

export function subtotal(items: Pick<MenuItem,'price'>[]) {
  const sums = new Map<string, number>();
  let missing = 0;
  for (const { price } of items) {
    const match = price?.match(/^(\d+)(?:\.(\d{1,2}))?([€$£¥円])$/);
    if (!match) { missing++; continue; }
    const currency = match[3] === '円' ? '¥' : match[3];
    const cents = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
    sums.set(currency, (sums.get(currency) ?? 0) + cents);
  }
  if (!sums.size) return 'Prix non indiqués';
  const amounts = Array.from(sums, ([symbol, cents]) =>
    (cents / 100).toLocaleString('fr-FR', {minimumFractionDigits: cents % 100 ? 2 : 0}) + ' ' + symbol);
  return [missing ? 'Sous-total' : 'Total estimé', ...amounts, ...(missing ? [missing + (missing === 1 ? ' prix manquant' : ' prix manquants')] : [])].join(' · ');
}

export function selectionControl(item: MenuItem, status: DecisionStatus, selected: boolean) {
  if (status === 'blocked') return '';
  const label = escapeHtml((selected ? 'Retirer de ma sélection — ' : 'Ajouter à ma sélection — ') + item.rawName);
  return `<button class="dish-bookmark icon-btn" data-action="toggle-dish" data-item-id="${item.id}"
    aria-pressed="${selected}" aria-label="${label}" title="${label}">${icon('Bookmark',21)}</button>`;
}

export function selectionPanel(choices: {menuItem: MenuItem; status: DecisionStatus}[], showLink: boolean) {
  if (!choices.length) return '';
  return `<section class="selection" aria-label="Ma sélection">
    <div class="card__header card__header--wrap">
      <h2>Ma sélection</h2><strong>${subtotal(choices.map(c => c.menuItem))}</strong>
      ${showLink ? `<a class="text-btn" href="#/results/assistant">Questions au serveur ${icon('ArrowRight',17)}</a>` : ''}
    </div>
    <div class="actions">
      ${choices.map(({menuItem: item, status}) => `<button class="ghost" data-action="toggle-dish" data-item-id="${item.id}" aria-label="Retirer ${escapeHtml(item.rawName)}">
        ${escapeHtml(item.rawName)} ${status !== 'safe' ? '<span class="status-badge status-badge--caution">À vérifier</span>' : ''}${icon('X',15)}</button>`).join('')}
    </div>
    <p class="muted">Le plan et les questions concernent uniquement cette sélection. Confirme les ingrédients et les prix sur place.</p>
  </section>`;
}
