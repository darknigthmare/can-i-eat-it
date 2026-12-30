import './nutrition.css';
import {
  clearGoal, estimate, exportGoals, focuses, importGoals, manualServing, nutrients, nutritionAlerts, resizeServing, totals,
  type Goal, type Nutrient, type Serving, type Values,
} from './engine/nutrition';
import type { AnalysisResult, DecisionStatus, GroupAnalysisRow, MenuItem, UserProfile } from './types';
import { announce, escapeHtml, icon } from './ui';
import { selectionControl } from './selection';

export { exportGoals, importGoals };

type Context = {
  profile: UserProfile;
  results: AnalysisResult[];
  selectedIds: Set<string>;
  groupRows?: GroupAnalysisRow[];
};

const labels = {
  kcal: 'Énergie', protein: 'Protéines', carbs: 'Glucides', sugars: 'Dont sucres', fat: 'Lipides', salt: 'Sel',
};
const statusLabels = { safe: 'Compatible', caution: 'À vérifier', blocked: 'À éviter', unknown: 'Inconnu' };
const priority: Record<Goal['focus'], Nutrient[]> = {
  balance: [], strength: ['protein', 'kcal'], endurance: ['carbs', 'protein'],
  massGain: ['protein', 'kcal', 'carbs'], weightLoss: ['kcal', 'protein', 'fat'],
  diabetes: ['carbs', 'sugars'],
  weight: ['kcal', 'fat'], carbs: ['carbs', 'sugars'], salt: ['salt'],
};

function focusHint(focus: Goal['focus']) {
  if (focus === 'diabetes') return 'Les glucides et les sucres s’affichent en premier. Ces estimations ne permettent pas de prévoir ta glycémie ni d’adapter un traitement.';
  if (focus === 'massGain') return 'Compare les protéines, l’énergie et les glucides de ta portion à tes propres repères.';
  if (focus === 'weightLoss') return 'L’énergie, les protéines et les lipides s’affichent en premier. Aucun déficit calorique n’est proposé.';
  return 'Ta priorité change l’ordre des indicateurs. Fixe toi-même tes repères pour un repas.';
}

// Manual labels and portions belong to a particular menu item, never to its name alone.
const portions = new WeakMap<MenuItem, Serving>();
let menuItems = new Map<string, MenuItem>();

function serving(item: MenuItem) {
  return portions.get(item) ?? estimate(item);
}

function number(value: number, precision = 1): string {
  return value.toLocaleString('fr-FR', { maximumFractionDigits: precision });
}

function measure(key: Nutrient, value?: number): string {
  if (value === undefined) return '—';
  const precision = key === 'kcal' ? 0 : key === 'salt' ? 2 : 1;
  const amount = value > 0 && value < 10 ** -precision ? '&lt; ' + number(10 ** -precision, precision) : number(value, precision);
  return amount + (key === 'kcal' ? ' kcal' : ' g');
}

function quantityLabel(entry: Serving): string {
  return number(entry.quantity, 2) + (entry.unit === 'g' ? ' g' : entry.quantity >= 2 ? ' portions' : ' portion');
}

export function renderNutritionBadge(item: MenuItem): string {
  const entry = serving(item);
  if (!entry || entry.values.kcal === undefined) return '';
  return `<span class="nutrition-badge">${entry.manual ? 'Saisie' : 'Estim.'} · ${measure('kcal', entry.values.kcal)} pour ${quantityLabel(entry)}</span>`;
}

export function renderNutritionSummary(items: MenuItem[]): string {
  if (!items.length) return '';
  const { counts, values, size } = totals(items.map(serving));
  const summary = counts.kcal ? `≈ ${measure('kcal', values.kcal)}${counts.kcal < size ? ` · partiel (${counts.kcal}/${size})` : ''}` : 'Énergie à renseigner';
  return `<a class="text-btn nutrition-link" href="#/results/nutrition">Nutrition · ${summary} ${icon('ArrowRight', 16)}</a>`;
}

function fields(values: Values, forGoals = false) {
  return `<div class="nut-fields">${nutrients.map(key => `
    <label class="field"><span>${labels[key]} (${key === 'kcal' ? 'kcal' : 'g'})</span>
      <input inputmode="decimal" autocomplete="off" name="${key}" placeholder="—"
        pattern="[0-9]{1,6}([.,][0-9]{1,3})?" value="${values[key] ?? ''}" />
    </label>`).join('')}</div>
    <small>${forGoals ? 'Laisse vide ce que tu ne souhaites pas suivre.' : 'Laisse les valeurs inconnues vides. Inscris 0 uniquement si la source le précise.'}</small>`;
}

export function renderProfileGoals(profile: UserProfile, hasMenu: boolean) {
  const profileId = profile.id || 'profile-default';
  const goal = exportGoals().find(item => item.profileId === profileId) ?? { profileId, focus: 'balance', targets: {} };
  return `<h2 id="profile-panel-title">Objectifs nutritionnels</h2>
    <p class="muted">Tes repères servent à comparer les portions de ta sélection. Ils ne changent aucune alerte alimentaire.</p>
    <div class="nut-page nut-profile">${renderGoals(profile, goal, true)}</div>
    <a class="text-btn" href="${hasMenu ? '#/results/nutrition' : '#/scanner'}">${hasMenu ? 'Voir les portions du menu' : 'Scanner un menu'} ${icon('ArrowRight')}</a>`;
}

function renderGoals(profile: UserProfile, goal: Goal, open = false) {
  return `<details class="nut-goals compact-action-drawer" ${open ? 'open' : ''}>
    <summary>${icon('Settings2', 18)} Mes objectifs par repas · ${escapeHtml(profile.name)} ${icon('ChevronDown', 17)}</summary>
    <form data-nut-form="goal" data-profile="${escapeHtml(goal.profileId)}">
      <label class="field"><span>Ma priorité</span>
        <select name="focus">${Object.entries(focuses).map(([key, label]) => `<option value="${key}" ${key === goal.focus ? 'selected' : ''}>${label}</option>`).join('')}</select>
      </label>
      <p class="muted" data-nut-focus-hint aria-live="polite">${focusHint(goal.focus)}</p>
      ${fields(goal.targets, true)}
      <small>Une alerte signale les dépassements de tes repères de sel, de sucres et de lipides. Ces repères sont personnels et sans portée médicale.</small>
      <div class="actions">
        <button class="primary" type="submit">Enregistrer mes objectifs</button>
        ${goal.focus !== 'balance' || Object.keys(goal.targets).length
          ? '<button class="text-btn" type="button" data-nut-reset="goal">Effacer mes objectifs</button>' : ''}
      </div>
      <small>Enregistrés sur cet appareil pour ce profil. Aucun besoin calorique ou objectif de poids n’est calculé.</small>
    </form>
  </details>`;
}

function renderAlerts(values: Values, targets: Values, total?: ReturnType<typeof totals>) {
  const alerts = nutritionAlerts(values, targets);
  if (!alerts.length) return '';
  return `<span class="nut-alerts" role="note">
    <span class="nut-alert-title">${icon('Info', 17)} ${alerts.length === 1 ? 'Repère personnel dépassé' : 'Repères personnels dépassés'} · ${total ? 'sélection' : 'cette portion'}</span>
    ${alerts.map(({ key, amount, target }) => {
      const partial = total && total.counts[key] < total.size;
      const label = key === 'sugars' ? 'Sucres' : labels[key];
      const comparison = number(amount, 3) === number(target, 3)
        ? `plus de ${number(target, 3)} g` : `${number(amount, 3)} g pour un repère de ${number(target, 3)} g`;
      return `<span><b>${label}</b> · ${comparison}${partial ? ' · total partiel' : ''}</span>`;
    }).join('')}
  </span>`;
}

function renderTotals(selected: MenuItem[], goal: Goal, order: Nutrient[]) {
  const total = totals(selected.map(serving));
  const { values, counts, size } = total;
  const partial = nutrients.some(key => counts[key] < size);
  return `<div class="nut-total" aria-live="polite" aria-atomic="true">
    <div class="nut-header">
      <div><p class="eyebrow">${focuses[goal.focus]}</p>
      <h2>${size ? 'Ma sélection' : 'Mon repas'}</h2></div>
      ${size ? `<span>${size} plat${size > 1 ? 's' : ''}</span>` : icon('HandPlatter', 28)}
    </div>
    ${renderAlerts(values, goal.targets, total)}
    ${!size ? `<p>Utilise le marque-page ${icon('Bookmark', 17)} pour additionner les portions de ton repas.</p>`
      : `<div class="nut-grid">${order.map(key => {
        const target = goal.targets[key];
        const value = values[key];
        const complete = counts[key] === size;
        return `<div class="nut-metric">
          <span>${labels[key]}</span>
          <strong>${measure(key, value)}</strong>
          ${!complete ? `<small>${counts[key] ? `Partiel · ${counts[key]}/${size}` : 'Non renseigné'}</small>`
            : target && value !== undefined ? `<progress max="${target}" value="${Math.min(value, target)}" aria-label="${labels[key]}"></progress>
            <small>${number(100 * value / target, 0)} % de ${measure(key, target)}</small>` : ''}
        </div>`;
      }).join('')}</div>
      <p>${partial ? 'Total partiel. Chaque indicateur additionne les seules valeurs connues. ' : ''}Les portions et les recettes peuvent varier.</p>`}
    ${Object.keys(goal.targets).length ? `<p class="nut-targets">Repères par repas · ${order.filter(key => goal.targets[key]).map(key => labels[key] + ' ' + measure(key, goal.targets[key])).join(' · ')}</p>` : ''}
  </div>`;
}

function manualForm(item: MenuItem, entry?: Serving) {
  const manual = entry?.manual;
  return `<details class="nut-edit" ${!entry ? 'open' : ''}>
    <summary>${manual ? 'Modifier mes valeurs' : 'Saisir les valeurs du restaurant ou de l’étiquette'}</summary>
    <form data-nut-form="manual" data-item="${escapeHtml(item.id)}">
      <div class="split-fields">
        <label class="field"><span>Source</span><select name="source">
          ${['Restaurant', 'Étiquette', 'Ma recette'].map(value => `<option ${value === manual?.source ? 'selected' : ''}>${value}</option>`).join('')}
        </select></label>
        <label class="field"><span>Valeurs pour</span><select name="basis">
          <option value="portion">Une portion</option><option value="g" ${manual && entry?.unit === 'g' ? 'selected' : ''}>100 g</option>
        </select></label>
      </div>
      ${fields(manual?.values ?? {})}
      <small>La saisie remplace toute l’estimation de ce plat jusqu’à la prochaine analyse.</small>
      <button class="primary" type="submit">Appliquer les valeurs</button>
    </form>
  </details>`;
}

function renderDish(item: MenuItem, status: DecisionStatus, selected: boolean, order: Nutrient[], targets: Values) {
  const entry = serving(item);
  const id = escapeHtml(item.id);
  return `<article class="nut-dish dish-entry">
    ${selectionControl(item, status, selected)}
    <details class="result" data-nut-id="${id}">
      <summary>
        <span class="nut-heading">
          <span class="status-badge status-badge--${status}">${statusLabels[status]}</span>
          <strong>${escapeHtml(item.rawName)}</strong>
        </span>
        ${entry ? `<span class="nut-source">${entry.manual ? 'Saisie · ' + escapeHtml(entry.source) : 'Estimation USDA'} · ${quantityLabel(entry)}</span>
          <span class="nut-macroline">${order.map(key => `<span>${labels[key]} <b>${measure(key, entry.values[key])}</b></span>`).join('')}</span>
          ${renderAlerts(entry.values, targets)}`
          : '<span class="nut-source">Valeurs inconnues · Saisir les données</span>'}
        ${icon('ChevronDown', 18)}
      </summary>
      <div class="nut-body">
        ${item.description ? `<p class="muted">${escapeHtml(item.description)}</p>` : ''}
        ${status === 'blocked' ? '<p class="error">Plat à éviter. Les données nutritionnelles ne modifient pas cette alerte.</p>' : ''}
        ${entry ? `
          <form class="nut-portion" data-nut-form="portion" data-item="${id}">
            <label class="field"><span>${entry.unit === 'g' ? 'Ma portion en grammes' : 'Nombre de portions'}</span>
              <input required inputmode="decimal" autocomplete="off" name="quantity" pattern="[0-9]{1,4}([.,][0-9]{1,2})?" value="${entry.quantity}"/>
            </label>
            <button type="submit" class="ghost">Recalculer</button>
            ${portions.has(item) ? '<button type="button" class="text-btn" data-nut-reset="item">Réinitialiser</button>' : ''}
          </form>
          <small>${entry.manual ? `Saisie personnelle · ${escapeHtml(entry.source)} · pour ${entry.unit === 'g' ? '100 g' : 'une portion'}` : escapeHtml(entry.source)}</small>` : ''}
        ${manualForm(item, entry)}
      </div>
    </details>
  </article>`;
}

export function renderNutrition({ profile, results, selectedIds, groupRows }: Context): string {
  const profileId = profile.id || 'profile-default';
  const goal = exportGoals().find(item => item.profileId === profileId) ?? { profileId, focus: 'balance', targets: {} };
  const order = [...new Set([...priority[goal.focus], ...nutrients])];
  const rows = groupRows ? groupRows.map(row => ({ menuItem: row.menuItem, status: row.blockedCount ? 'blocked' as const : row.aggregateStatus })) : results;
  menuItems = new Map(rows.map(row => [row.menuItem.id, row.menuItem]));
  const selected = rows.filter(row => row.status !== 'blocked' && selectedIds.has(row.menuItem.id)).map(row => row.menuItem);
  return `<section class="nut-page">
    <div class="nut-overview">
      ${renderTotals(selected, goal, order)}
      ${renderGoals(profile, goal)}
      ${groupRows ? `<p class="notice">Les alertes de compatibilité concernent tout le groupe. Les repères nutritionnels concernent seulement ${escapeHtml(profile.name)}. Ajuste les portions à sa part.</p>` : ''}
      <p class="muted">Les sucres sont inclus dans les glucides. Ces estimations ne permettent pas de prévoir ta glycémie ni d’adapter un traitement.</p>
      <details class="nut-help">
        <summary>Comment sont calculées les valeurs ?</summary>
        <p>Les exemples de portions et recettes utilisent les données pour 100 g de l’USDA, Standard Reference 28. Ouvre un plat pour voir ses références et ajuster son poids. La recette réelle, le sel, la cuisson et les sauces peuvent modifier ces valeurs.</p>
        <p>Les glucides estimés excluent les fibres. Le sel correspond au sodium multiplié par 2,5. Un tiret indique une valeur manquante. Les plats sans référence précise restent à compléter.</p>
        <p>Les objectifs ne changent aucune alerte alimentaire. Vérifie la composition et les risques de contamination auprès du restaurant.</p>
      </details>
    </div>
    <div class="nut-list">
      <h2>Les portions du menu</h2>
      <p class="muted">Ouvre un plat pour ajuster sa portion ou compléter ses valeurs.</p>
      ${rows.map(({ menuItem, status }) => renderDish(menuItem, status, selectedIds.has(menuItem.id), order, goal.targets)).join('')}
    </div>
  </section>`;
}

function readNumber(data: FormData, key: string) {
  const raw = String(data.get(key) ?? '').trim();
  return raw ? Number(raw.replace(',', '.')) : undefined;
}

export function initNutrition(root: HTMLElement, rerender: () => void): void {
  function refresh(message: string, id?: string) {
    const selector = id ? `[data-nut-id="${CSS.escape(id)}"]` : '.nut-goals';
    const before = root.querySelector(selector)?.getBoundingClientRect().top;
    rerender();
    const details = root.querySelector<HTMLDetailsElement>(selector);
    if (details) {
      if (id) details.open = true;
      if (before !== undefined) window.scrollBy(0, details.getBoundingClientRect().top - before);
      details.querySelector('summary')?.focus({ preventScroll: true });
    }
    announce(message);
  }

  root.addEventListener('change', event => {
    const select = event.target;
    if (!(select instanceof HTMLSelectElement) || !select.matches('[data-nut-form="goal"] select[name="focus"]')) return;
    const hint = select.form?.querySelector('[data-nut-focus-hint]');
    if (hint) hint.textContent = focusHint(select.value as Goal['focus']);
  });

  root.addEventListener('click', event => {
    const button = (event.target as Element).closest<HTMLElement>('[data-nut-reset]');
    const form = button?.closest('form');
    if (!form) return;
    if (form.dataset.profile) {
      clearGoal(form.dataset.profile);
      refresh('Objectifs effacés');
    } else {
      const item = menuItems.get(form.dataset.item ?? '');
      if (!item) return;
      portions.delete(item);
      refresh('Valeurs initiales rétablies', item.id);
    }
  });

  root.addEventListener('submit', event => {
    const form = event.target as HTMLFormElement;
    const mode = form.dataset.nutForm;
    if (!mode) return;
    event.preventDefault();
    const data = new FormData(form);
    const item = menuItems.get(form.dataset.item ?? '');
    const entry = item && serving(item);
    const invalid = (key: string, message: string) => {
      const input = form.elements.namedItem(key) as HTMLInputElement;
      input.setCustomValidity(message);
      input.reportValidity();
      input.setCustomValidity('');
    };
    if (mode === 'portion' && entry && item) {
      const quantity = readNumber(data, 'quantity');
      if (!quantity || quantity <= 0 || !Number.isFinite(quantity)) return invalid('quantity', 'Indique une quantité positive.');
      portions.set(item, resizeServing(entry, quantity));
      refresh('Portion recalculée', item.id);
      return;
    }
    const values: Values = {};
    for (const key of nutrients) {
      const value = readNumber(data, key);
      if (value === undefined) continue;
      if (!Number.isFinite(value) || value < 0 || value > 100000 || (mode === 'goal' && value === 0)) {
        return invalid(key, 'Vérifie cette valeur ou laisse le champ vide.');
      }
      values[key] = value;
    }
    if (mode === 'goal' && form.dataset.profile) {
      importGoals([{ profileId: form.dataset.profile, focus: data.get('focus'), targets: values }], [form.dataset.profile]);
      refresh('Objectifs mis à jour');
    }
    if (mode === 'manual' && item) {
      if (!Object.keys(values).length) return invalid('kcal', 'Renseigne au moins une valeur connue.');
      if (values.sugars !== undefined && values.carbs !== undefined && values.sugars > values.carbs) {
        return invalid('sugars', 'Les sucres sont déjà inclus dans les glucides.');
      }
      const unit = data.get('basis') === 'g' ? 'g' : 'portion';
      const source = String(data.get('source'));
      if (unit === 'g') {
        for (const key of nutrients) {
          if ((values[key] ?? 0) > (key === 'kcal' ? 900 : 100)) return invalid(key, 'Vérifie les valeurs pour 100 g.');
        }
        const total = (values.protein ?? 0) + (values.carbs ?? values.sugars ?? 0) + (values.fat ?? 0);
        if (total > 101) return invalid('protein', 'Le total des protéines, glucides et lipides dépasse 100 g.');
      }
      portions.set(item, manualServing(values, unit, source, entry));
      refresh('Valeurs appliquées à cette analyse', item.id);
    }
  });
}
