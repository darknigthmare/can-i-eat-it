import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

process.chdir(resolve(import.meta.dirname, '..'));
const require = createRequire(import.meta.url);
const { version } = require('../package.json');
const [target, option] = process.argv.slice(2);
const platforms = ['android', 'ios'];
const debug = option === '--debug';
if (![...platforms, 'sync'].includes(target) || (option && !debug) || (debug && target === 'sync')) {
  throw new Error('Usage : node scripts/native.mjs android|ios [--debug] ou node scripts/native.mjs sync');
}
if (!existsSync('dist/index.html')) throw new Error('Lance d’abord pnpm run build.');
const selected = target === 'sync' ? platforms.filter(platform => existsSync(platform)) : [target];
if (!selected.length) throw new Error('Crée d’abord le projet avec mobile:add:android ou mobile:add:ios.');

for (const platform of selected) {
  const create = !existsSync(platform);
  const args = [create ? 'add' : 'sync', platform];
  if (create && platform === 'ios') args.push('--packagemanager', 'SPM');
  execFileSync(process.execPath, [require.resolve('@capacitor/cli/bin/capacitor'), ...args], { stdio: 'inherit' });
  if (platform === 'android') prepareAndroid();
  else prepareIos();

  const web = platform === 'android' ? 'android/app/src/main/assets/public' : 'ios/App/App/public';
  for (const asset of ['index.html', 'ocr/worker.min.js', 'ocr/tesseract-core-lstm.wasm.js', 'ocr/fra.traineddata.gz', 'ocr/eng.traineddata.gz']) {
    if (!existsSync(join(web, asset))) throw new Error('Ressource manquante dans le projet ' + platform + ' : ' + asset);
  }
  console.log('Projet ' + platform + ' préparé, version ' + version);
  if (debug) buildDebug(platform);
}

function edit(path, update) {
  const previous = readFileSync(path, 'utf8');
  const next = update(previous);
  if (next !== previous) writeFileSync(path, next);
}

function prepareAndroid() {
  const main = 'android/app/src/main';
  const res = join(main, 'res');
  edit(join(main, 'AndroidManifest.xml'), xml => {
    // BridgeWebChromeClient needs both entries even when the user chooses approximate location.
    for (const permission of ['ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION']) {
      const key = 'android.permission.' + permission;
      if (!xml.includes(key)) xml = xml.replace('</manifest>', '    <uses-permission android:name="' + key + '" />\n</manifest>');
    }
    return xml.replace('android:allowBackup="true"', 'android:allowBackup="false"');
  });
  edit('android/app/build.gradle', gradle => gradle.replace(/versionName "[^"]+"/, 'versionName "' + version + '"'));
  edit(join(res, 'values/styles.xml'), xml => xml.replace('<item name="android:background">@drawable/splash</item>', [
    '<item name="windowSplashScreenBackground">@color/ic_launcher_background</item>',
    '<item name="windowSplashScreenAnimatedIcon">@mipmap/ic_launcher_foreground</item>',
    '<item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>',
  ].join('\n        ')));
  mkdirSync('android/app/build', { recursive: true });
  const staging = mkdtempSync('android/app/build/icons-');
  try {
    copyFileSync('public/icon.svg', join(staging, 'icon.svg'));
    // Keep the entire tomato inside Android's 66 dp adaptive mask on a 108 dp canvas.
    const artwork = readFileSync('public/icon.svg', 'utf8');
    writeFileSync(join(staging, 'foreground.svg'), artwork.replace('viewBox="0 0 64 64"', 'viewBox="-20 -20 104 104"'));
    const manifest = join(staging, 'icons.json');
    writeFileSync(manifest, JSON.stringify({
      default: 'icon.svg', bg_color: '#faf9f5', android_fg: 'foreground.svg',
    }));
    execFileSync(process.execPath, [require.resolve('@tauri-apps/cli/tauri.js'), 'icon', manifest, '-o', staging], { stdio: 'pipe' });
    cpSync(join(staging, 'android'), res, { recursive: true });
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

function prepareIos() {
  const app = 'ios/App/App';
  const permissions = {
    NSCameraUsageDescription: 'Photographier le menu pour en lire les plats sur cet appareil.',
    NSPhotoLibraryUsageDescription: 'Choisir une photo du menu pour en extraire le texte.',
    NSPhotoLibraryAddUsageDescription: 'Enregistrer la photo du menu si tu le demandes.',
    NSLocationWhenInUseUsageDescription: 'Trouver les restaurants à proximité quand tu le demandes.',
  };
  edit(join(app, 'Info.plist'), plist => {
    for (const [key, usage] of Object.entries(permissions)) {
      if (!plist.includes('<key>' + key + '</key>')) {
        plist = plist.replace('<dict>', '<dict>\n\t<key>' + key + '</key>\n\t<string>' + usage + '</string>');
      }
    }
    return plist;
  });
  edit('ios/App/App.xcodeproj/project.pbxproj', project =>
    project.replace(/MARKETING_VERSION = [^;]+;/g, 'MARKETING_VERSION = ' + version + ';'));
  const catalog = join(app, 'Assets.xcassets');
  for (const [set, asset] of [['AppIcon.appiconset', 'app-icon.png'], ['Splash.imageset', 'splash.png']]) {
    const { images } = JSON.parse(readFileSync(join(catalog, set, 'Contents.json'), 'utf8'));
    for (const { filename } of images) {
      copyFileSync(join('scripts/native-assets', asset), join(catalog, set, filename));
    }
  }
}

function buildDebug(platform) {
  if (platform === 'android') {
    if (!process.env.ANDROID_HOME && !process.env.ANDROID_SDK_ROOT && !existsSync('android/local.properties')) {
      throw new Error('SDK Android 36 introuvable. Configure ANDROID_HOME ou android/local.properties.');
    }
    const windows = process.platform === 'win32';
    execFileSync(windows ? 'cmd.exe' : 'sh', windows
      ? ['/d', '/c', 'gradlew.bat', 'assembleDebug']
      : ['./gradlew', 'assembleDebug'], { cwd: 'android', stdio: 'inherit' });
  } else {
    if (process.platform !== 'darwin') throw new Error('La compilation iOS requiert macOS et Xcode.');
    execFileSync('xcodebuild', [
      '-project', 'ios/App/App.xcodeproj', '-scheme', 'App', '-configuration', 'Debug',
      '-destination', 'generic/platform=iOS Simulator', '-derivedDataPath', 'ios/build',
      'CODE_SIGNING_ALLOWED=NO', 'build',
    ], { stdio: 'inherit' });
  }
}
