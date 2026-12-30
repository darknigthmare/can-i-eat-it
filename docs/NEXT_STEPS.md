# Suivi du concept

| Étape | Fonctions disponibles | Vérification restante |
| --- | --- | --- |
| V12 | Traduction locale de termes culinaires | Évaluer les recettes absentes du dictionnaire avec des cartes réelles |
| V13 | [Nutrition par portion, alertes et objectifs](NUTRITION.md) | Enrichir les recettes types à partir de références vérifiables |
| V14 | [Sauvegarde chiffrée, compte facultatif et communauté](SUPABASE.md) | Configurer chaque projet de production et tester deux comptes réels |
| V15 | Recherche de restaurants, indications de régimes et analyse des menus connus | Vérifier les résultats sur place, les informations cartographiques sont contributives |
| V16 | [Allergies graves et questions prioritaires](SAFETY.md) | Tester les formulations avec des restaurateurs dans chaque langue |
| V17 | Web installable, [préparation des applications natives](NATIVE.md) | Tester les paquets sur appareils et signer les versions de distribution |

Les objectifs initiaux sont repris ci-dessous.

## V12 — Traduction menu étranger

- Détecter la langue du menu.
- Traduire les noms/descriptions de plats en français.
- Garder le nom original du plat.
- Ajouter les ingrédients suspects par pays/cuisine.
- Traductions offline de base + connecteur cloud optionnel plus tard.

## V13 — Nutrition / santé

- Estimation calories/macros par plat.
- Mode sportif, perte de poids, prise de masse.
- Alertes sel/sucre/gras.
- Mode diabète prudent sans avis médical.

## V14 — Comptes optionnels et sync privée

- Mode invité local par défaut.
- Compte optionnel pour synchroniser PC/mobile.
- Chiffrement des profils sensibles.
- Export/import profil.
- Suppression des données.

## V15 — Carte communautaire

- Restaurants proches.
- Filtres halal, vegan, sans gluten, sans lactose, allergies.
- Score restaurant selon profil actif.
- Menus connus et plats recommandés autour de soi.

## V16 — Sécurité juridique / allergènes

- Messages de prudence plus visibles.
- Distinction allergie grave / intolérance / préférence.
- Niveau de confiance obligatoire sur chaque source.
- Confirmation restaurant prioritaire pour contamination croisée.

## V17 — Packaging final

- Icônes finales.
- Splash screen.
- Build web.
- Build Tauri EXE.
- Build Android/iOS.
- Dossier release complet.
