export function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/[’']/g, ' ')
    .replace(/[^\p{L}\p{M}\p{N}€.,:;\-\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function includesAny(text: string, terms: string[]): string[] {
  const words = (value: string) => normalizeText(value).replace(/[.,:;-]/g, ' ').replace(/\s+/g, ' ').trim();
  const normalized = ` ${words(text)} `;
  return terms.filter((term) => {
    const word = words(term);
    if (!word) return false;
    if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(word)) return normalized.includes(word);
    return normalized.includes(` ${word} `) || normalized.includes(` ${word}s `);
  });
}

export function unique<T>(items: T[]): T[] {
  return Array.from(new Set(items));
}

export function titleCase(value: string): string {
  return value
    .split(' ')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}
