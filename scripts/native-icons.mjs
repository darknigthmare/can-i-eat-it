// Refresh the packaged artwork only when public/icon.svg changes.
// The desktop and iOS files are kept in Git so ordinary builds need no ImageMagick.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

process.chdir(resolve(import.meta.dirname, '..'));
const require = createRequire(import.meta.url);
mkdirSync('src-tauri/target', { recursive: true });
mkdirSync('src-tauri/icons', { recursive: true });
mkdirSync('scripts/native-assets', { recursive: true });
const staging = mkdtempSync('src-tauri/target/icons-');
try {
  execFileSync(process.execPath, [
    require.resolve('@tauri-apps/cli/tauri.js'), 'icon', 'public/icon.svg', '-o', staging, '--ios-color', '#faf9f5',
  ]);
  for (const name of ['32x32.png', '128x128.png', '128x128@2x.png', 'icon.png', 'icon.ico', 'icon.icns']) {
    copyFileSync(join(staging, name), join('src-tauri/icons', name));
  }
  for (const [file, logo, size] of [['app-icon', 830, 1024], ['splash', 445, 2732]]) {
    execFileSync('magick', [
      join(staging, 'ios/AppIcon-512@2x.png'), '-background', '#faf9f5', '-alpha', 'remove', '-alpha', 'off',
      '-resize', String(logo), '-gravity', 'center', '-extent', size + 'x' + size,
      '-strip', 'PNG24:scripts/native-assets/' + file + '.png',
    ]);
  }
} finally {
  rmSync(staging, { recursive: true, force: true });
}
