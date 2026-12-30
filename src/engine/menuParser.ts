import type { MenuItem } from '../types';
import { GLOSSARY } from './menuTranslation';
import { normalizeText, titleCase } from './text';

const PRICE_REGEX = /(?:^|\s)(?:(\d{1,4}(?:[,.]\d{1,2})?)\s*(€|£|\$|eur\b|euros?\b|¥|円)|([€£$¥])\s*(\d{1,4}(?:[,.]\d{1,2})?))/i;
const SECTION_HINT_REGEX = /^(entr[ée]es?|starters?|tapas|plats?|sp[ée]cialit[ée]s?|burgers?|tacos|sandwichs?|menus?|desserts?|boissons?|drinks?|pizzas?|salades?|bowls?|p[âa]tes?|pasta|viandes?|grillades?|poissons?|formules?|accompagnements?|extras?)$/i;
const IGNORE_LINE_REGEX = /^(restaurant|carte|prix|service|allergenes?|menu connu|du\s+jour|page\s+\d+|scan|photo)$/i;
const DESCRIPTION_PREFIX = /^(?:avec|sans|sauce|servi(?:e|s|es)?|garniture|supplement|composition|ingredients?|allergenes?|traces?|peut contenir|contient|may contain|contains|with|without|au choix)\b/i;
const SECTION_NAMES = new Set(GLOSSARY.filter((entry) => entry.category === 'section')
  .flatMap((entry) => Object.values(entry.terms).flat()).map(normalizeText));

export function parseMenuText(rawText: string): MenuItem[] {
  const cleanedLines = rawText
    .replace(/\r/g, '\n')
    .replace(/([0-9]{1,3})\s*[,.]\s*([0-9]{2})\s*(?:e|eur|euros?)\b/gi, '$1,$2€')
    .split('\n')
    .flatMap((line) => splitLikelyJoinedLines(line))
    .map(cleanLine)
    .filter(Boolean);

  const items: MenuItem[] = [];
  let currentSection = '';

  for (let index = 0; index < cleanedLines.length; index += 1) {
    const line = cleanedLines[index];
    if (cleanedLines.length > 1 && isSectionLine(line)) {
      currentSection = titleCase(normalizeText(line));
      continue;
    }
    if (shouldIgnore(line)) continue;

    const parsed = parseLine(line, currentSection);
    if (parsed) {
      while (index + 1 < cleanedLines.length && looksLikeDescription(cleanedLines[index + 1])) {
        const maybeDescription = cleanedLines[index + 1];
        parsed.description = [parsed.description, maybeDescription].filter(Boolean).join(' · ');
        index += 1;
      }
      items.push(parsed);
    }
  }

  return dedupeItems(items).slice(0, 80);
}

function parseLine(line: string, section?: string): MenuItem | null {
  const withoutBullets = line.replace(/^(?:[-–—•*]+|\d+[.)](?=\s))\s*/, '').trim();
  const priceMatch = withoutBullets.match(PRICE_REGEX);
  const price = priceMatch
    ? (priceMatch[1] || priceMatch[4]).replace(',', '.') + (priceMatch[2] || priceMatch[3]).replace(/^eur.*$/i, '€')
    : undefined;
  const lineWithoutPrice = (priceMatch ? withoutBullets.replace(priceMatch[0], ' ') : withoutBullets)
    .replace(/\s*[-–—:]\s*$/, '')
    .trim();

  const [namePart, ...descriptionParts] = lineWithoutPrice
    .split(/\s[-–—:]\s|\s{2,}/)
    .map((part) => part.trim())
    .filter(Boolean);

  const rawName = cleanDishName(namePart ?? lineWithoutPrice);
  const description = descriptionParts.join(' · ') || inferDescription(lineWithoutPrice, rawName);

  if (!rawName || shouldIgnore(rawName)) return null;

  return {
    id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    rawName,
    normalizedName: normalizeText(rawName),
    description: description || undefined,
    price,
    section: inferSection(rawName) || section,
  };
}

function cleanLine(line: string): string {
  return line
    .replace(/[|]+/g, ' ')
    .replace(/\.{2,}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanDishName(value: string): string {
  return value
    .replace(/\b(x\s?\d+|\d+\s?pcs?|\d+\s?pi[eè]ces?)\b/gi, ' ')
    .replace(/\s*[-–—:]\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function inferSection(name: string): string {
  const normalized = normalizeText(name);
  if (/\b(cheesecake|dessert|tiramisu|brownie|cookie|gateau|mousse|glace|sorbet|crepe|panna cotta)\b/.test(normalized)) return 'Desserts';
  if (/\b(frites?|potatoes|onion rings?|accompagnement)\b/.test(normalized)) return 'Accompagnements';
  if (/\b(eau|soda|cola|limonade|jus|cafe|the|boisson)\b/.test(normalized)) return 'Boissons';
  return '';
}

function splitLikelyJoinedLines(line: string): string[] {
  // A note after a price can contain the only allergen disclosure for that dish.
  const withBreaks = line
    .replace(/(\d{1,4}(?:[,.]\d{1,2})?\s*(?:€|euros?|eur|£|\$))\s+(?=\p{L})/giu,
      (match, price: string, offset: number) => PRICE_REGEX.test(line.slice(offset + match.length)) ? price + '\n' : match)
    .replace(/([a-zà-ÿ])\s{4,}(?=[A-ZÉÈÀÂÊÎÔÛÇ][\wÀ-ÿ'’ -]{2,})/g, '$1\n')
    .replace(/(\b(?:ENTR[ÉE]ES?|PLATS?|DESSERTS?|BOISSONS?|BURGERS?|TACOS|PIZZAS?|SALADES?|FORMULES?)\b)\s+(?=[A-ZÉÈÀÂÊÎÔÛÇ])/g, '$1\n');
  return withBreaks.split('\n');
}

function isSectionLine(line: string): boolean {
  const normalized = normalizeText(line).replace(/:$/, '').trim();
  return SECTION_HINT_REGEX.test(normalized) || SECTION_NAMES.has(normalized);
}

function shouldIgnore(line: string): boolean {
  const normalized = normalizeText(line);
  if (IGNORE_LINE_REGEX.test(normalized)) return true;
  if (/^\d+$/.test(normalized)) return true;
  if (normalized.length < 3 && !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(normalized)) return true;
  return false;
}

function looksLikeDescription(line: string): boolean {
  if (PRICE_REGEX.test(line) || isSectionLine(line) || /\s[-–—]\s/.test(line)) return false;
  const normalized = normalizeText(line);
  return DESCRIPTION_PREFIX.test(normalized) || /[,;]/.test(normalized);
}

function inferDescription(fullLine: string, name: string): string {
  const normalizedName = normalizeText(name);
  const full = normalizeText(fullLine);
  if (full === normalizedName) return '';
  const extra = full.replace(normalizedName, '').trim();
  return extra.length > 8 ? extra : '';
}

function dedupeItems(items: MenuItem[]): MenuItem[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.normalizedName}-${item.price ?? ''}-${normalizeText(item.description ?? '')}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
