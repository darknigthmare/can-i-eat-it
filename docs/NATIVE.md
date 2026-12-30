# Applications natives Can I Eat It

Les projets mobiles embarquent le client web et ses modèles OCR. Les projets Android Studio et Xcode sont générés localement dans `android/` et `ios/`. Le projet Tauri est suivi dans `src-tauri/`. Les API distantes éventuelles restent des services séparés.

## Préparer le client

Utiliser Node.js 24 et pnpm 11.25.0 à la racine du dépôt.

```sh
pnpm install --frozen-lockfile
pnpm run build
```

Les commandes `pnpm run mobile:add:android`, `pnpm run mobile:add:ios` et `pnpm run mobile:sync` relancent le build avant de préparer les projets. Pour compiler, utiliser `pnpm run mobile:debug:android` ou `pnpm run mobile:debug:ios`. Le script `scripts/native.mjs` peut aussi réutiliser directement `dist/`. Les commandes suivantes créent la plateforme si elle manque et mettent à jour un projet existant.

| Objectif | Commande |
| --- | --- |
| Préparer Android Studio | `node scripts/native.mjs android` |
| Préparer Xcode avec Swift Package Manager | `node scripts/native.mjs ios` |
| Actualiser les plateformes déjà présentes | `node scripts/native.mjs sync` |
| Ouvrir Android Studio | `pnpm run mobile:open:android` |
| Ouvrir Xcode | `pnpm run mobile:open:ios` |

Le script applique les textes de permission, les icônes, l’écran de démarrage et la version marketing. Conserver les adaptations durables de ces éléments dans le script. Les numéros de build des boutiques et la signature restent à gérer dans les outils natifs.

## Android

Installer le JDK 21 et le SDK Android 36. Configurer `ANDROID_HOME` ou ouvrir le projet dans Android Studio pour créer `android/local.properties`.

```sh
node scripts/native.mjs android --debug
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

Le projet utilise le wrapper Gradle de Capacitor. La capture passe par la caméra système et l’import par le sélecteur de fichiers. Le client ne demande pas d’accès général au stockage. La recherche de proximité déclare les permissions de localisation au premier plan utilisées par la WebView. Sur Android 12 et plus, on peut choisir la position approximative. La sauvegarde automatique Android est désactivée pour les données locales.

## iPhone et iPad

Utiliser un Mac avec Xcode et le simulateur iOS installés. La première compilation résout les dépendances Swift Package Manager.

```sh
node scripts/native.mjs ios --debug
open -a Simulator
xcrun simctl install booted ios/build/Build/Products/Debug-iphonesimulator/App.app
xcrun simctl launch booted com.darknigthmare.canieatit
```

Attendre le démarrage du simulateur avant `simctl install`. Pour un appareil physique, ouvrir le projet Xcode, sélectionner l’équipe de signature et choisir l’appareil. Les messages relatifs à la caméra, aux photos et à la position pendant l’utilisation sont ajoutés à `Info.plist`. Vérifier la caméra sur appareil réel.

## Bureau

Installer [les prérequis Tauri](https://v2.tauri.app/start/prerequisites/) de l’OS cible, notamment Rust stable et Cargo. Sous Linux, il faut les bibliothèques de développement WebKitGTK 4.1, GTK et librsvg. Sous Windows, installer les outils de compilation Visual C++ et WebView2. Sur macOS, installer Xcode et ses outils en ligne de commande.

```sh
pnpm run tauri:dev
pnpm run tauri:build
```

Ces deux commandes démarrent ou compilent le client via la configuration Tauri. Les paquets de l’OS courant arrivent dans `src-tauri/target/release/bundle/`. La zone de dépôt HTML reçoit les glisser-déposer. Les descriptions macOS pour la caméra et la localisation se trouvent dans `src-tauri/Info.plist`.

Après une modification de `public/icon.svg`, exécuter `node scripts/native-icons.mjs` avec ImageMagick 7 pour régénérer les images de bureau, l’icône iOS opaque et l’image de lancement. Les icônes Android sont générées à chaque préparation avec la CLI Tauri du projet.

## Compilation de test dans GitHub Actions

Le [workflow Native debug](../.github/workflows/native-debug.yml) est à déclenchement manuel dans **Actions**. Il produit trois archives de test conservées sept jours dans le dépôt. La version Android est un APK de débogage, la version iOS vise le simulateur et le fichier Windows est un exécutable sans signature de distribution. Le workflow ne publie rien dans les boutiques. Les appareils physiques, la caméra, la localisation et les demandes de permission restent à vérifier sur chaque plateforme.
