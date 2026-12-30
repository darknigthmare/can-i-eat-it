import { SAMPLE_MENUS } from './dishes';

// Des cartes courtes pour découvrir l’analyse avec ou sans restrictions.
export const examples = [
  { id: 'pizza', name: 'Pizzeria', text: `Pizza Margherita – tomate, mozzarella, basilic 11€
Pizza Reine – jambon, champignons et fromage 13€
Pizza quatre fromages – gorgonzola, chèvre, parmesan, mozzarella 14€
Pizza végétarienne – tomates, olives, légumes grillés 12€
Pâtes Carbonara – guanciale, œuf et pecorino 14€
Tiramisu – mascarpone, café, biscuits et œufs 7€` },
  { ...SAMPLE_MENUS[0], name: 'Burger & Co' },
  { id: 'sushi', name: 'Japonais', text: `Soupe miso – bouillon de poisson, tofu et soja 4€
Sushi saumon – saumon cru et riz 6€
Maki avocat sésame 6€
California crevette – crevette, mayonnaise et concombre 9€
Ramen tonkotsu – porc, œuf et nouilles de blé 14€
Edamame – fèves de soja 5€` },
  { id: 'salade', name: 'Méditerranéen', text: `Salade grecque – tomates, feta, concombre et olives 12€
Houmous – pois chiches et tahini de sésame 6€
Falafels – pois chiches, persil et épices 7€
Pita au poulet – pain de blé et sauce yaourt 11€
Poisson grillé – citron et riz 17€
Baklava – pistaches, noix et miel 6€` },
  ...SAMPLE_MENUS.slice(1).map(item => ({ ...item, name: item.name.replace('V12 menu', 'Menu') })),
];
