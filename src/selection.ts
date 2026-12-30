import './selection.css';
import type { DecisionStatus, MenuItem } from './types';
import { icon, escapeHtml } from './ui';

function parsePrice(price?: string) {
  const match = price?.trim().match(/^(\d{1,9})(?:[.,](\d{1,2}))?\s*([€$£¥円])$/);
  if (!match) return;
  return {
    currency: match[3] === '円' ? '¥' : match[3],
    cents: Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0')),
  };
}

function money(cents: number, currency: string) {
  return (cents / 100).toLocaleString('fr-FR', { minimumFractionDigits: cents % 100 ? 2 : 0 }) + ' ' + currency;
}

function ticketTotals(items: Pick<MenuItem, 'price'>[]) {
  const sums = new Map<string, number>();
  let missing = 0;
  for (const item of items) {
    const price = parsePrice(item.price);
    if (!price) { missing++; continue; }
    sums.set(price.currency, (sums.get(price.currency) ?? 0) + price.cents);
  }
  return {
    label: !sums.size ? 'Prix non indiqués' : missing ? 'Sous-total' : 'Total estimé',
    amounts: Array.from(sums, ([symbol, cents]) => money(cents, symbol)),
    note: sums.size && missing ? missing + (missing === 1 ? ' prix manquant' : ' prix manquants') : '',
  };
}

export function subtotal(items: Pick<MenuItem, 'price'>[]) {
  const { label, amounts, note } = ticketTotals(items);
  return [label, ...amounts, note].filter(Boolean).join(' · ');
}

export function selectionControl(item: MenuItem, status: DecisionStatus, selected: boolean) {
  if (status === 'blocked') return '';
  const label = escapeHtml((selected ? 'Retirer de ma sélection — ' : 'Ajouter à ma sélection — ') + item.rawName);
  return `<button class="dish-bookmark icon-btn" data-action="toggle-dish" data-item-id="${escapeHtml(item.id)}"
    aria-pressed="${selected}" aria-label="${label}" title="${label}">${icon('Bookmark',21)}</button>`;
}

type Choice = { menuItem: MenuItem; status: DecisionStatus };

function ticketLine({ menuItem: item, status }: Choice, index: number) {
  const price = parsePrice(item.price);
  const name = escapeHtml(item.rawName);
  return `<li class="ticket-line">
    <span class="ticket-index" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span>
    <div class="ticket-description">
      <b>${name}</b>
      ${status !== 'safe' ? `<span class="ticket-caution">${icon('TriangleAlert',14)} À vérifier</span>` : ''}
    </div>
    <span class="ticket-price">${price ? money(price.cents, price.currency) : '<span aria-label="Prix non indiqué" title="Prix non indiqué">—</span>'}</span>
    <button class="ticket-remove" data-action="toggle-dish" data-item-id="${escapeHtml(item.id)}"
      aria-label="Retirer ${name} de ma sélection" title="Retirer ${name}">${icon('X',16)}</button>
  </li>`;
}

export function selectionPanel(choices: Choice[], showLink: boolean, nutrition: (items: MenuItem[]) => string) {
  const lines = choices.filter(choice => choice.status !== 'blocked');
  if (!lines.length) return '';
  const items = lines.map(choice => choice.menuItem);
  const { label, amounts, note } = ticketTotals(items);
  return `<section class="selection order-ticket" aria-label="Ma sélection">
    <div class="ticket-paper" aria-hidden="true"></div>
    <div class="ticket-body">
      <div class="ticket-heading">
        ${icon('ClipboardList', 22)} <h2>Ma sélection</h2>
        <span class="ticket-count">${items.length} plat${items.length > 1 ? 's' : ''}</span>
      </div>
      <ol class="ticket-lines">${lines.map(ticketLine).join('')}</ol>
      <div class="ticket-foot">
        ${nutrition(items)}
        <p>Le plan et les questions portent sur ces plats. Confirme les ingrédients et les prix sur place.</p>
      </div>
    </div>
    <div class="ticket-stub">
      <div class="ticket-bill">
        <span>${label}</span>
        ${amounts.length ? `<strong>${amounts.map(amount => `<span>${amount}</span>`).join('')}</strong>` : ''}
        ${note ? `<small>${note}</small>` : ''}
      </div>
      <button class="primary" data-action="show-server-card">${icon('HandPlatter', 18)} Montrer au serveur</button>
      ${showLink ? `<a class="text-btn" href="#/results/assistant">Questions au serveur ${icon('ArrowRight', 16)}</a>` : ''}
    </div>
  </section>`;
}
