# Nutrition et objectifs personnels

Dans les résultats d’une analyse, l’onglet **Nutrition** présente les portions du menu. Un marque-page ajoute un plat aux totaux de la sélection. Un plat à éviter reste exclu, même si un seul profil du groupe est concerné. Ni les valeurs nutritionnelles ni les objectifs ne changent les décisions du moteur de compatibilité.

## Utilisation

1. Dans **Mes objectifs par repas**, choisis une priorité et renseigne les repères que tu souhaites comparer. Les modes sport affichent d’abord les protéines ou les glucides. **Prise de masse** met en avant les protéines, l’énergie et les glucides. **Perte de poids** affiche l’énergie, les protéines et les lipides en premier. Ces modes ne calculent ni déficit ni surplus calorique.
2. Ouvre un plat pour consulter les hypothèses, ajuster la portion puis recalculer. Pour les plats partagés, indique la part qui te revient. Le total est comparé aux objectifs du profil actif.
3. Si le restaurant donne des valeurs précises, saisis-les pour une portion ou pour 100 g. Vérifie le poids indiqué après la saisie. Les valeurs personnelles remplacent toute l’estimation de ce plat. Une case vide signifie « inconnu ». Un zéro indique une quantité nulle déclarée.
4. Si une valeur manque pour un plat, le sous-total concerné indique sa couverture. La barre de progression reste masquée pour ce nutriment. Si les valeurs connues dépassent déjà ton repère de sel, de sucres ou de lipides, l’alerte reste visible avec la mention **total partiel**.

## Alertes et suivi du diabète

Chaque portion et la somme des plats sélectionnés sont comparées séparément aux repères du repas. Une alerte apparaît pour le sel, les sucres ou les lipides uniquement en cas de dépassement strict du repère personnel renseigné. Deux portions peuvent donc déclencher ensemble une alerte alors qu’aucune ne la déclenche seule. En l’absence de repère ou de valeur connue, aucune conclusion n’est tirée. Ces alertes ne constituent pas des seuils médicaux et ne modifient aucune décision de compatibilité.

**Suivi du diabète · mode prudent** affiche en premier les glucides et les sucres. Les sucres font partie des glucides et incluent les sucres naturellement présents et ceux ajoutés. Ces estimations ne prédisent pas la glycémie et ne doivent pas servir à ajuster une dose de médicament. Une estimation de recette ne confirme jamais la composition ou l’absence de traces.

## Provenance et calculs hors ligne

Les 54 références de `src/data/nutrition.ts` proviennent des données publiques du **US Department of Agriculture, Agricultural Research Service, Nutrient Data Laboratory, USDA National Nutrient Database for Standard Reference, Release 28** (2015). Les identifiants NDB à cinq chiffres permettent de retrouver les aliments dans les archives [USDA FoodData Central](https://fdc.nal.usda.gov/). Les lignes de `ABBREV.txt` et les noms de `FOOD_DES.txt` ont été consultés via la [copie distribuée avec fda-nutrient-database 1.0.2](https://registry.npmjs.org/fda-nutrient-database/-/fda-nutrient-database-1.0.2.tgz). Seules les données numériques sélectionnées sont reprises, avec des libellés français abrégés.

- La table contient les valeurs pour 100 g de partie comestible. Les poids, assemblages et équivalences utilisés dans `src/engine/nutrition.ts` sont des exemples de l’application. Une pizza Margherita de 300 g est ainsi rapprochée d’une pizza au fromage USDA n° 21299. La portion réelle, les garnitures et la cuisson peuvent changer sensiblement le résultat. Le poids explicitement indiqué en grammes à la fin du libellé remplace le poids prévu.
- Le moteur compare l’intitulé et la description aux formulations répertoriées. Il ne déduit aucune nutrition d’un ingrédient isolé dans un plat inconnu.
- Les glucides disponibles sont approximés par les glucides totaux USDA moins les fibres. En cas d’écart d’arrondi entre mesures, ils ne peuvent pas être inférieurs aux sucres déclarés. Le sel en grammes est le sodium en milligrammes multiplié par 2,5 puis divisé par 1 000. Les sommes utilisent les valeurs avant arrondi.
- Une mesure manquante pour un ingrédient de la recette rend l’indicateur indisponible pour le plat entier. L’énergie provient de la table ou de la saisie. Elle n’est pas reconstituée à partir d’informations incomplètes.

## Données personnelles

Les objectifs sont enregistrés après validation dans `can-i-eat-it:nutrition-goals:v1` par identifiant de profil. Les fonctions `exportGoals` et `importGoals` permettent de joindre ces repères aux profils. L’import ignore les objectifs mal formés et les identifiants non autorisés. La consultation n’entraîne aucune écriture. L’effacement des données locales inclut les objectifs.

Les portions et les valeurs saisies restent liées aux objets de l’analyse en cours. Elles ne sont ni appliquées aux autres plats du même nom ni conservées après une nouvelle analyse ou le rechargement de la page.

Les tests ciblés s’exécutent avec `pnpm exec vitest run src/engine/nutrition.test.ts`.
