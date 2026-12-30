# Can I Eat It?

Application web installable de lecture de menus de restaurant. Le scanner accepte une photo, du texte ou un PDF. Les quatre exemples permettent de tester le parcours sans envoyer de fichier. Le dépôt contient aussi les projets Tauri et Capacitor.

## Premier essai

1. Choisir les préférences et allergies sur le scanner. En mode groupe, ajouter ou sélectionner les personnes à table.
2. Essayer **Pizzeria** ou importer une carte. Relire le texte, les prix et les ingrédients avant de lancer **Analyser le menu**. Limites de 15 Mo par fichier, 10 pages par PDF et 80 plats par analyse.
3. Examiner les raisons de chaque verdict. Les signets permettent de sélectionner des plats et de calculer un total par devise. Les prix absents sont signalés. Un seul profil incompatible suffit à exclure un plat commun.
4. Consulter **Plan de commande** et **Assistant serveur**. Le texte en cinq langues reprend les plats sélectionnés. Les réponses enregistrées sont consultables en rouvrant le menu dans l’historique.
5. Pour garder une adresse, ouvrir **Restaurants** puis **Associer le menu actuel**. Les corrections faites avec cette adresse s’appliquent à ce restaurant.
6. Ouvrir **Nutrition** pour ajuster les portions, comparer les macronutriments et définir des repères personnels. Les estimations dépendent des recettes types et des quantités. [Méthode et sources](docs/NUTRITION.md).
7. Choisir **Montrer au serveur** sur le ticket pour afficher ou imprimer les questions dans une des cinq langues. Dans **Profil → Allergies**, signaler les allergies graves à mettre en évidence.
8. Dans **Restaurants → Autour de moi**, saisir une adresse ou autoriser la localisation pour cette recherche. Les distances sont à vol d’oiseau. Les mentions OpenStreetMap ne certifient pas les ingrédients.

**Sécurité alimentaire.** Un résultat compatible indique qu’aucun conflit n’a été détecté. L’OCR peut confondre un titre avec un plat, oublier un ingrédient ou mal lire un prix. Une recette type, une traduction par dictionnaire et les réponses enregistrées ne garantissent pas l’absence d’allergène. Confirmer la composition, les traces et les conditions de préparation avec le restaurant. Voir [les règles de sécurité](docs/SAFETY.md).

## Installation et comptes

- Pour installer la version web, ouvrir le menu du profil et choisir **Installer l’application**. [Préparation d’Android, iOS et du bureau](docs/NATIVE.md).
- **Profil → Compte** permet de créer une clé de sauvegarde et de transférer ses profils et objectifs avec un fichier chiffré. Conserver la clé à part. Sur le second appareil, saisir la clé et ouvrir le fichier avant de confirmer le remplacement des profils.
- Le compte Supabase est facultatif. Pour activer la connexion par e-mail, la synchronisation manuelle du coffre et la communauté modérée, suivre le [guide Supabase](docs/SUPABASE.md). Sans configuration, le mode local et l’export fonctionnent seuls.

## Développement

Utiliser Node.js 24 et pnpm. La version minimale déclarée de Node.js est 22.13.

```bash
pnpm install --frozen-lockfile
pnpm run dev:full
```

Le serveur de développement écoute sur le port 5173. L’API SQLite locale écoute sur le port 4177. Pour travailler uniquement sur le client, utiliser `pnpm run dev`. Les tests se lancent avec `pnpm run test`.

## Hors connexion et données personnelles

- En production, ouvrir une première fois l’application sur HTTPS ou localhost et attendre la fin de l’installation du service worker. Les polices, PDF.js et les modèles Tesseract français et anglais sont fournis avec l’application. Le service worker reste désactivé en développement. Utiliser `pnpm run build` puis `pnpm run preview` pour vérifier le mode hors connexion.
- Les images et PDF sont traités dans le navigateur. Les profils et l’historique textuel restent en stockage local non chiffré. Une réouverture depuis l’historique recalcule les résultats avec les profils actuels. L’export JSON classique du profil et l’export d’analyse contiennent des données personnelles en clair. Le coffre chiffre les profils et objectifs avec AES-GCM avant l’envoi ou le téléchargement. Il exclut les scans et l’historique.
- La recherche par lieu interroge Nominatim. La recherche d’adresses envoie le centre et le rayon à Overpass. Le bouton **Garder hors ligne** mémorise le lieu et la position avec la recherche. Les profils et restrictions ne sont pas transmis à ces services.
- La synchronisation manuelle des corrections et des fiches de restaurants utilise le service configuré et peut inclure leurs notes. Dans **Communauté**, le partage exclut les notes privées, les profils et les scans. Relire les noms et adresses avant d’envoyer ou d’exporter des contributions. La recherche facultative Open Food Facts transmet le nom du plat au service.
- L’application web ne contacte pas automatiquement un serveur SQLite tiers. Hors de localhost, configurer `VITE_CIEI_BACKEND_URL` pour activer le service. Les variables de compilation `VITE_` sont visibles du client. Ne jamais y intégrer un secret administrateur.

## Fonctionnalités présentes

- Interface web responsive.
- Import photo ou prise de photo mobile via `<input capture="environment">`.
- Bouton caméra mobile native via Capacitor Camera quand l'app tourne dans un shell mobile.
- OCR local avec Tesseract.js `fra+eng`.
- Prétraitement image léger avant OCR : redimensionnement, niveaux de gris, contraste.
- **OCR avancé V11** : diagnostic qualité `/100`, prix détectés, sections, colonnes probables et problèmes à contrôler.
- **Nettoyage OCR V11** : correction des prix `12,90e`, séparation des plats collés, symboles parasites, lignes trop longues.
- **Zone à recontrôler V11** : extraction d'un bloc douteux, correction manuelle, analyse de la zone seule ou fusion au menu complet.
- **Traduction menu V12** : détection auto ou langue forcée, traduction offline de termes culinaires et enrichissement du texte pour l'analyse.
- Langues V12 embarquées : français, anglais, espagnol, italien, allemand, japonais, turc et arabe.
- Conservation du nom original + ajout des ingrédients français reconnus : utile pour `prosciutto`, `guanciale`, `panna`, `shrimp`, `wine`, `queso`, `Schwein`, `豚肉`, etc.
- Lignes inconnues listées séparément pour éviter de faire croire à une traduction certaine.
- Zone de correction manuelle du texte OCR.
- Extraction de lignes de menu, prix, sections et descriptions.
- Profils multiples sauvegardés localement.
- Mode solo ou mode groupe.
- Profil utilisateur : végétarien, vegan, pescétarien, sans porc, sans alcool, halal, casher, carême/vendredi sans viande, sans bœuf, faible lactose, sans gluten, règles custom.
- Allergies et intolérances basées sur les 14 allergènes majeurs européens.
- Moteur de décision : Compatible / À vérifier / À éviter / Inconnu.
- Statuts explicites et niveau de confiance pour prioriser sans présenter une estimation comme une certitude.
- Questions à poser au restaurant, copiables plat par plat ou en feuille complète.
- Historique local dans `localStorage`.
- Export JSON d'une analyse.
- Base locale ingrédients + plats courants enrichie.
- **Correction guidée** : modale de composition avec recherche, chips, catégories, niveaux de risque et packs rapides.
- **Édition des plats appris** depuis la mémoire locale.
- **Badges ingrédients** visibles directement dans les résultats.
- **Carnet restaurants** : recherche par nom/ville/plat/note, favoris, récents, bouton “Je suis ici” et menu connu rechargeable.
- **Plan de commande** : panneau de décision rapide avec colonnes “à commander”, “possible avec demande” et “à éviter”.
- **Modifications ciblées** : les demandes sans fromage, porc, alcool, gluten ou contamination séparée ne sont proposées que si le profil actif l’exige.
- **Script serveur copiable V9** : texte poli prêt à lire au restaurant avec questions consolidées.
- **Plan de commande copiable** : synthèse restaurant + meilleurs choix + modifications + questions + plats à éviter.
- **Assistant serveur V12** : script multilingue français/anglais/espagnol/italien/allemand, ton poli/court/allergie urgente/règle stricte, priorités allergènes/religieux/végé-santé, lecture vocale navigateur/mobile, réponses cochables et réanalyse après confirmation.
- **Backend local SQLite optionnel et sécurisé** : origine autorisée, jeton utilisateur et jeton administrateur séparés dès que le service est exposé au réseau.
- **Base communautaire** : file locale, synchronisation uniquement si un service est configuré, import du cache et export JSON.
- **Modération locale** : validation/rejet et fusion de doublons disponibles uniquement depuis une instance locale reliée au backend.
- Connecteur Open Food Facts expérimental pour chercher une source produit/ingrédients.
- Application installable avec mise en cache des ressources nécessaires à l’analyse.
- Structure prête pour EXE Windows/macOS/Linux avec Tauri v2.
- Structure prête Android/iOS avec Capacitor.
- Tests unitaires du moteur via Vitest.

## Installation web simple

```bash
pnpm install
pnpm run dev
```

Puis ouvrir :

```text
http://localhost:5173
```

## Lancer avec backend local SQLite

Terminal 1 :

```bash
pnpm install
pnpm run server
```

Terminal 2 :

```bash
pnpm run dev
```

Par défaut :

```text
Backend : http://localhost:4177
SQLite  : data/can-i-eat-it.sqlite
```

Sur Windows :

```text
LANCER_WEB_AVEC_BACKEND.bat
```

ou seulement le backend :

```text
LANCER_BACKEND_SQLITE.bat
```


## OCR avancé V11

La V11 ajoute une couche de contrôle entre la photo et l'analyse alimentaire.

Le panneau **OCR avancé V11** affiche :

- un score de qualité OCR `/100` ;
- le nombre de plats détectés ;
- le nombre de prix reconnus ;
- les sections repérées ;
- le nombre de colonnes probables ;
- les lignes suspectes à vérifier.

Actions disponibles :

```text
Diagnostic OCR          -> calcule la qualité du texte actuel
Nettoyer texte          -> applique les corrections OCR courantes
Isoler zone douteuse    -> extrait les lignes à vérifier
Appliquer preview       -> remplace le texte par la version nettoyée
Analyser cette zone     -> analyse seulement le bloc corrigé
Fusionner au menu       -> ajoute le bloc corrigé au menu complet
```

Cela permet de corriger rapidement un menu multi-colonnes ou une photo floue avant de lancer la décision alimentaire.

Documentation : `docs/V11_ADVANCED_OCR.md`.


## Traduction menu étranger V12

La V12 ajoute une couche entre l'OCR et l'analyse alimentaire.

Le panneau **Traduction menu V12** permet de :

- détecter automatiquement la langue probable du menu ;
- forcer une langue si l'OCR se trompe ;
- enrichir chaque ligne avec des ingrédients français exploitables par le moteur ;
- repérer avant analyse les termes à risque : porc, alcool, lait/lactose, gluten, œufs, crustacés/mollusques, arachide, soja, moutarde, sésame, céleri, sulfites, gélatine, bouillon ;
- garder une liste de lignes inconnues à vérifier auprès du restaurant.

Exemple :

```text
Carbonara guanciale pecorino 13,90€
```

devient pour l'analyse :

```text
Carbonara guanciale pecorino 13,90€ — carbonara — pâtes, œuf, fromage, porc possible, porc, fromage, gluten blé, œuf
```

Boutons :

```text
Traduire menu        -> génère le rapport de traduction
Appliquer au texte   -> remplace le champ menu par la version enrichie
Traduire + analyser  -> enrichit puis lance directement l'analyse alimentaire
Copier texte enrichi -> copie la version utile pour debug ou contribution
```

Documentation : `docs/V12_MENU_TRANSLATION.md`.

## Carnet de restaurants

La recherche fonctionne sur les noms, villes, adresses, notes et plats connus. Une fiche permet de rouvrir le dernier menu enregistré, d’afficher les plats connus, de marquer un favori ou d’enregistrer une visite. Le restaurant sélectionné reste associé aux prochains scans jusqu’à sa désélection. Une correction ancienne qui ne précise que le nom de l’enseigne doit être vérifiée pour chaque adresse.

## Plan de commande

Les résultats regroupent les plats sans conflit détecté, ceux à vérifier et ceux à éviter. Le plan propose des modifications ciblées et des questions. La sélection est temporaire et se réinitialise à chaque nouvelle analyse ou modification du profil. Le script peut être copié, montré à l’écran ou lu à voix haute si la synthèse vocale est disponible.

## Modération & Qualité V7/V9

La V7 ajoute un panneau **Modération & qualité** au-dessus de la base communautaire.

Objectifs :

- garder les contributions publiques en `pending_review` tant qu'elles ne sont pas relues ;
- détecter les contributions inutilisables : plat vide, composition vide, notes pouvant contenir un mail/téléphone ;
- signaler les infos faibles : pas de restaurant, source peu fiable, score bas, composition trop courte ;
- recommander automatiquement un statut : `pending_review`, `community_verified`, `trusted`, `rejected` ou `deprecated` ;
- ajuster le score de confiance selon source, preuves, restaurant, nombre d'ingrédients et doublons concordants ;
- regrouper les doublons par plat + restaurant + ville/adresse ;
- fusionner les doublons en conservant la contribution la plus fiable et en obsolétant les autres ;
- copier une fiche de review lisible.

Les actions de modération utilisent le backend si disponible. Si le backend est hors ligne, l'app peut tout de même faire une review locale depuis la file offline et le cache public.

## Community Database V12

La V6 ajoute le panneau Community Database, conservé et intégré dans la V12.

Ce qui peut être partagé :

- nom du plat ;
- restaurant/ville/adresse optionnelle ;
- ingrédients confirmés ou estimés ;
- allergènes/tags alimentaires dérivés des ingrédients ;
- type de source, sans les notes libres.

Ce qui n'est jamais partagé :

- profil utilisateur ;
- religion ou régime personnel ;
- allergies personnelles ;
- intolérances personnelles ;
- historique privé ;
- règles custom du profil.

Flux recommandé :

1. Analyse un menu.
2. Corrige un plat avec **Corriger / apprendre** si nécessaire.
3. Clique sur **Préparer le partage** sur le plat ou sur **Partager** depuis la mémoire apprise.
4. La contribution part dans une file locale offline.
5. Clique sur **Synchroniser** quand le backend est disponible.
6. Le backend transforme le statut `queued` en `pending_review`.
7. Chaque onglet permet d’exporter ses données en JSON. La base publique du serveur ne contient que les contributions validées.

Statuts prévus :

```text
queued -> pending_review -> community_verified -> trusted
                       └-> rejected / deprecated
```

Le backend local fournit aussi :

```text
GET   /api/contributions
POST  /api/contributions
PATCH /api/contributions/:id/status        # statut + notes + score de confiance
GET   /api/restaurants/search?q=...&city=...
GET   /api/public-db
GET   /api/public-db/search?q=...
GET   /api/export                          # export complet local
```

La table `contribution_moderation_events` garde un historique des changements de statut.

L'export public est volontairement compatible avec un dépôt GitHub open-data, par exemple :

```text
public-database/
  can-i-eat-it-public-db.latest.json
  exports/
    can-i-eat-it-public-db-2026-07-09.json
```

## Build web

```bash
pnpm run build
pnpm run preview
```

## Tests

```bash
pnpm run test
```

## Build EXE / desktop avec Tauri

Prérequis Windows : Rust, Node.js, Microsoft C++ Build Tools, WebView2.

```bash
pnpm install
pnpm run tauri:dev
pnpm run tauri:build
```

Le build final sera généré dans `src-tauri/target/release/bundle`.

## Build mobile avec Capacitor

```bash
pnpm install
pnpm run build
pnpm run mobile:add:android
pnpm run mobile:sync
pnpm run mobile:open:android
```

Pour iOS :

```bash
pnpm run mobile:add:ios
pnpm run mobile:sync
pnpm run mobile:open:ios
```

## Utiliser la correction guidée

Après une analyse, clique sur **Corriger / apprendre** sur un plat.

La modale permet de :

- chercher un ingrédient par nom, catégorie ou tag ;
- ajouter/retirer des ingrédients avec des chips ;
- utiliser des packs rapides comme **Lait/fromage**, **Gluten/panure**, **Sauce maison risquée**, **Viande halal à vérifier** ;
- préremplir le restaurant actif ;
- ajouter des alias OCR pour mieux reconnaître le plat la prochaine fois ;
- noter la source : confirmé par serveur, menu officiel, sauce sans alcool, cuisson séparée, etc. ;
- modifier une correction depuis le panneau **Mémoire apprise**.

Les ingrédients explicitement lus sur la carte restent pris en compte, même lorsqu’une recette a été mémorisée.

## Architecture

```text
src/
  data/
    dishes.ts          Base de plats connus + menus exemples
    ingredients.ts     Base ingrédients, tags et allergènes
    profiles.ts        Profils modèles pour solo/groupe
    rules.ts           Règles utilisateur
  engine/
    backendClient.ts   Client HTTP vers le backend local SQLite
    camera.ts          Capture Capacitor Camera avec fallback
    community.ts       Contributions publiques, modération qualité, doublons, export GitHub JSON
    compatibility.ts   Moteur de décision solo + groupe + mémoire apprise
    export.ts          Export JSON et feuille de questions
    learning.ts        Corrections guidées, recherche ingrédients, résolution et mémoire
    menuParser.ts      Extraction plats/sections/prix depuis OCR/texte
    ocr.ts             Tesseract.js + prétraitement image
    openFoodFacts.ts   Connecteur API produit
    pwa.ts             Service worker optionnel
    recommendations.ts Classement meilleurs choix et plan de commande
    safeOrder.ts      Mode Commande sûre : choix, modifications, script serveur
    storage.ts         LocalStorage profils/historique/réglages/restaurants/community
    text.ts            Normalisation texte
  main.ts              Interface et logique UI
  styles.css           Design responsive
server/
  server.mjs           Backend HTTP local sans Express
  schema.sql           Tables SQLite
src-tauri/             Shell desktop Tauri v2
capacitor.config.ts    Shell mobile Capacitor
public/sw.js           Cache des ressources de production
```

## Logique du moteur

Chaque ingrédient possède des tags, par exemple :

```ts
porc -> meat, pork, animal_product
fromage -> milk, dairy, lactose, cheese, animal_product, rennet_risk
vin -> alcohol, wine, may_contain_alcohol, sulphites
sauce maison -> hidden_sauce_risk, unknown_source
friture -> fried_shared_oil_risk, cross_contamination_risk
```

Le moteur compare les tags avec le profil utilisateur.

Exemples :

- Profil halal strict + burger bœuf : bloqué ou à vérifier selon mention/certification halal.
- Profil végétarien + pizza jambon : non compatible.
- Intolérance lactose + tacos sauce fromagère : à vérifier / non compatible selon prudence.
- Allergie arachide + pad thaï : non compatible.
- Mode groupe : le plat peut être OK pour un profil, à vérifier pour un autre, et bloqué pour un troisième.

## Limites assumées

- OCR dépend de la qualité photo, lumière, angle et police du menu.
- La base plat/ingrédient doit continuer à être enrichie.
- Les contributions publiques doivent être modérées avant d'être considérées fiables.
- Open Food Facts est plus adapté aux produits emballés qu'aux plats restaurant.
- L'app ne peut pas garantir l'absence d'allergène ou de contamination croisée.
- Le statut vert signifie “aucun conflit détecté”, pas “garanti sans risque”.
