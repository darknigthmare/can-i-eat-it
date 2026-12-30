import { createHash } from 'node:crypto';
import { createReadStream, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const resolvePackage = createRequire(import.meta.url).resolve;
// This LSTM build embeds WebAssembly and also works on devices without SIMD.
const ocrAssets = new Map([
  ['worker.min.js', resolvePackage('tesseract.js/dist/worker.min.js')],
  ['tesseract-core-lstm.wasm.js', resolvePackage('tesseract.js-core/tesseract-core-lstm.wasm.js')],
  ['fra.traineddata.gz', resolvePackage('@tesseract.js-data/fra/4.0.0_best_int/fra.traineddata.gz')],
  ['eng.traineddata.gz', resolvePackage('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz')],
]);

function offlineAssets(): Plugin {
  return {
    name: 'local-ocr-and-offline-cache',
    configResolved(config) {
      // Vite embeds client variables in JS. Fail before writing anything private.
      const key = config.env.VITE_SUPABASE_PUBLISHABLE_KEY;
      if (key && !/^sb_publishable_[a-zA-Z0-9_-]{16,}$/.test(key.trim())) {
        throw new Error('VITE_SUPABASE_PUBLISHABLE_KEY attend uniquement une clé publique sb_publishable_.');
      }
    },
    configureServer(server) {
      server.middlewares.use('/ocr', (request, response, next) => {
        const path = request.url?.split('?')[0].slice(1) ?? '';
        const file = ocrAssets.get(path);
        if (!file) return next();
        response.setHeader('Content-Type', path.endsWith('.js') ? 'text/javascript' : 'application/gzip');
        createReadStream(file).on('error', next).pipe(response);
      });
    },
    generateBundle() {
      for (const [fileName, source] of ocrAssets) {
        this.emitFile({ type: 'asset', fileName: 'ocr/' + fileName, source: readFileSync(source) });
      }
    },
    writeBundle({ dir }) {
      if (!dir) return;
      // Include Vite's hashed chunks and public artwork. Never cache arbitrary requests.
      const assets = readdirSync(dir, { recursive: true, encoding: 'utf8' })
        .map(file => file.replaceAll('\\', '/'))
        .filter(file => file === 'index.html' || file === 'manifest.webmanifest'
          || /^(assets|ocr)\/.*\.(?:m?js|css|wasm|traineddata\.gz)$/.test(file)
          || /\.(?:woff2?|ttf|svg|png|jpe?g|avif|webp)$/.test(file))
        .sort();
      const workerPath = join(dir, 'sw.js');
      const worker = readFileSync(workerPath, 'utf8');
      const hash = createHash('sha256').update(worker);
      for (const file of assets) hash.update(file).update(readFileSync(join(dir, file)));
      const cache = { version: hash.digest('hex').slice(0, 16), paths: assets.map(file => '/' + file) };
      writeFileSync(workerPath, 'self.precache = ' + JSON.stringify(cache) + ';\n' + worker);
    },
  };
}

export default defineConfig({
  plugins: [offlineAssets()],
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    target: 'es2022',
    sourcemap: true,
  },
});
