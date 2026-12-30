import { describe, expect, it } from 'vitest';
import { parseMenuText } from './menuParser';

describe('menuParser', () => {
  it('conserve les plats courts et ne confond pas deux recettes de même nom et prix', () => {
    const items = parseMenuText('Falafel\nBol - riz, tomates 8€\nBol - crevettes, riz 8€\nOmelette');
    expect(items.map((item) => item.rawName)).toEqual(['Falafel', 'Bol', 'Bol', 'Omelette']);
    expect(items[2].description).toBe('crevettes, riz');
  });

  it('garde la devise et la mention de traces qui suit le prix', () => {
    const items = parseMenuText('Chicken salad $12.50\nSushi 9£ traces de sésame\n豆腐 400円');
    expect(items.map((item) => item.price)).toEqual(['12.50$', '9£', '400円']);
    expect(items[1].description).toContain('traces de sésame');
    expect(items[2].rawName).toBe('豆腐');
  });

  it('retire le séparateur placé avant le prix', () => {
    const [item] = parseMenuText('Cheesecake spéculoos - 4,90€');

    expect(item.rawName).toBe('Cheesecake spéculoos');
    expect(item.price).toBe('4.90€');
  });

  it('corrige les sections évidentes après une section précédente', () => {
    const items = parseMenuText('Tacos\nTacos poulet - 10€\nFrites maison - 3,50€\nCheesecake spéculoos - 4,90€');

    expect(items.map((item) => [item.rawName, item.section])).toEqual([
      ['Tacos poulet', 'Tacos'],
      ['Frites maison', 'Accompagnements'],
      ['Cheesecake spéculoos', 'Desserts'],
    ]);
  });
});
