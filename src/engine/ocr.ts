import { createWorker, type Worker } from 'tesseract.js';
import type { OcrAdvancedReport } from '../types';
import { autoCorrectOcrMenuText, buildOcrAdvancedReport } from './advancedOcr';
import { parseMenuText } from './menuParser';

export interface OcrProgress {
  status: string;
  progress: number;
}

export interface AdvancedOcrResult {
  text: string;
  report: OcrAdvancedReport;
}

const stages: Record<string, [string, number, number]> = {
  'loading tesseract core': ['Chargement du lecteur', 0.05, 0.1],
  'initializing tesseract': ['Démarrage du lecteur', 0.1, 0.15],
  'loading language traineddata': ['Chargement du français et de l’anglais', 0.15, 0.25],
  'initializing api': ['Préparation de la lecture', 0.25, 0.3],
  'recognizing text': ['Lecture du menu', 0.3, 0.99],
};

export async function readMenuImage(file: File, onProgress?: (progress: OcrProgress) => void): Promise<string> {
  onProgress?.({ status: 'Préparation de la photo', progress: 0 });
  const prepared = await preprocessImageForOcr(file);
  const unavailable = new Error('Lecture indisponible. Recharge l’application en ligne ou saisis le texte du menu.');
  // Tesseract reports some language/initialization errors via errorHandler only.
  let fail!: (reason: Error) => void;
  const failure = new Promise<never>((_, reject) => { fail = reject; });
  let timeout = window.setTimeout(() => fail(unavailable), 45000);
  let worker: Worker | undefined;
  let progress = 0;
  try {
    const loading = createWorker('fra+eng', 1, {
      workerPath: '/ocr/worker.min.js',
      workerBlobURL: false,
      corePath: '/ocr/tesseract-core-lstm.wasm.js',
      langPath: '/ocr',
      cacheMethod: 'none', // The service worker already stores the versioned models.
      errorHandler: () => fail(unavailable),
      logger(message) {
        const stage = stages[message.status];
        if (!stage || !Number.isFinite(message.progress)) return;
        const [status, start, end] = stage;
        progress = Math.max(progress, Math.min(end, start + message.progress * (end - start)));
        onProgress?.({ status, progress });
      },
    });
    try {
      worker = await Promise.race([loading, failure]);
    } catch {
      void loading.then(lateWorker => lateWorker.terminate()).catch(() => undefined);
      throw unavailable;
    }
    clearTimeout(timeout);
    timeout = window.setTimeout(() => fail(new Error('Lecture trop longue. Essaie une photo cadrée sur une partie du menu.')), 120000);
    await Promise.race([worker.setParameters({ preserve_interword_spaces: '1' }), failure]);
    const result = await Promise.race([worker.recognize(prepared), failure]);
    const text = autoCorrectOcrMenuText(result.data.text);
    if (!text) throw new Error('Aucun texte détecté. Rapproche-toi du menu ou essaie une photo plus nette.');
    onProgress?.({ status: 'Lecture terminée', progress: 1 });
    return text;
  } finally {
    clearTimeout(timeout);
    await worker?.terminate();
  }
}

export async function readMenuImageAdvanced(file: File, onProgress?: (progress: OcrProgress) => void): Promise<AdvancedOcrResult> {
  const text = await readMenuImage(file, onProgress);
  const items = parseMenuText(text);
  return { text, report: buildOcrAdvancedReport(text, items, file.name) };
}

export async function fileToImagePreview(file: File): Promise<string> {
  // Avoid embedding a full-resolution camera file on every UI render.
  const canvas = await drawImage(file, 1000, 1000);
  return canvas.toDataURL('image/jpeg', 0.85);
}

export async function dataUrlToFile(dataUrl: string, fileName = 'menu-camera.jpg'): Promise<File> {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  return new File([blob], fileName, { type: blob.type || 'image/jpeg' });
}

async function drawImage(file: File, maxWidth: number, maxHeight: number): Promise<HTMLCanvasElement> {
  const image = await loadImage(file);
  const scale = Math.min(1, maxWidth / image.naturalWidth, maxHeight / image.naturalHeight);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Photo trop grande. Essaie une image plus petite.');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

async function preprocessImageForOcr(file: File): Promise<HTMLCanvasElement> {
  const canvas = await drawImage(file, 1800, 2800);
  const context = canvas.getContext('2d')!;
  const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
  const data = imageData.data;
  for (let i = 0; i < data.length; i += 4) {
    const gray = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
    const contrasted = Math.max(0, Math.min(255, (gray - 128) * 1.35 + 128));
    data[i] = contrasted;
    data[i + 1] = contrasted;
    data[i + 2] = contrasted;
  }
  context.putImageData(imageData, 0, 0);
  return canvas;
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Photo illisible. Essaie une image JPEG, PNG ou WebP.'));
    };
    image.src = url;
  });
}
