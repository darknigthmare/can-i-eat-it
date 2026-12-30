import { expect, test } from 'vitest';
import { subtotal, selectionControl } from './selection';

test('La sélection additionne les centimes sans mélanger les devises', () => {
  expect(subtotal(['2.10€','1.20€','8$','50¥','25円'].map(price => ({price})))).toBe('Total estimé · 3,30 € · 8 $ · 75 ¥');
  expect(subtotal([{}, {price:'11£'}])).toBe('Sous-total · 11 £ · 1 prix manquant');
  expect(subtotal([{}])).toBe('Prix non indiqués');
});

test('Un plat à éviter ne peut pas être ajouté à la commande', () => {
  expect(selectionControl({id:'1',rawName:'Pizza',normalizedName:'pizza'}, 'blocked', false)).toBe('');
});
