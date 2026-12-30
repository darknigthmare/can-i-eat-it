import { getDocument, GlobalWorkerOptions, OPS, type PDFPageProxy } from 'pdfjs-dist';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { readMenuImage } from './ocr';

GlobalWorkerOptions.workerSrc = workerUrl;

const price = /(?:\d\s*(?:[€$£¥円]|euros?\b|eur\b)|[€$£¥]\s*\d)/i;

// Les libellés et les prix sont souvent imprimés en deux passes indépendantes.
// Reconstituer les lignes par position avant de lire les mots de gauche à droite.
function readRows(items: TextItem[]): string {
  const rows: TextItem[][] = [];
  for (const item of items.sort((a, b) => b.transform[5] - a.transform[5])) {
    const row = rows.at(-1);
    const first = row?.[0];
    if (!row || !first || Math.abs(first.transform[5] - item.transform[5]) > Math.max(2, first.height * 0.4)) {
      rows.push([item]);
    } else {
      row.push(item);
    }
  }
  return rows.map(row => {
    row.sort((a, b) => a.transform[4] - b.transform[4]);
    let line = '';
    for (const [index, item] of row.entries()) {
      if (index) {
        const previous = row[index - 1];
        const gap = item.transform[4] - previous.transform[4] - previous.width;
        if (gap > item.height * 2 && price.test(line) && price.test(item.str)) line += '\n';
        else if (gap > item.height * 0.1) line += ' ';
      }
      line += item.str;
    }
    return line.trim();
  }).join('\n');
}

// Un en-tête ou un numéro de page natif peut masquer un menu numérisé.
async function needsOcr(page: PDFPageProxy, text: string) {
  if (!text) return true;
  if (text.length > 180 || price.test(text)) return false;
  const { fnArray, argsArray } = await page.getOperatorList();
  return fnArray.some((op, i) => {
    if (op !== OPS.paintImageXObject && op !== OPS.paintInlineImageXObject) return false;
    const args = argsArray[i];
    const image = op === OPS.paintImageXObject ? { width: args[1], height: args[2] } : args[0];
    return image.width >= 300 && image.height >= 300;
  });
}

export async function readMenuPdf(file: File, progress: (text: string, value: number) => void): Promise<string> {
  const task = getDocument({ data: await file.arrayBuffer(), useWasm: false });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 10) throw new Error('Choisis un PDF de 10 pages maximum.');
    const pages: string[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const label = `Page ${n} sur ${pdf.numPages}`;
      progress(label, (n - 1) / pdf.numPages);
      const page = await pdf.getPage(n);
      try {
        const content = await page.getTextContent();
        let text = readRows(content.items.filter((item): item is TextItem => 'str' in item && !!item.str.trim()));
        if (await needsOcr(page, text)) {
          const { width, height } = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: Math.min(1800 / width, 2600 / height) });
          const canvas = document.createElement('canvas');
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          await page.render({ canvas, viewport }).promise;
          // Une page blanche intercalée ne doit pas annuler le reste du document.
          const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
          if (!pixels.some(channel => channel < 250)) continue;
          const blob = await new Promise<Blob>((resolve, reject) =>
            canvas.toBlob(data => data ? resolve(data) : reject(new Error('Page illisible.'))));
          text = await readMenuImage(new File([blob], 'page.png', { type: 'image/png' }),
            p => progress(label + ' · ' + p.status, (n - 1 + p.progress) / pdf.numPages));
        }
        pages.push(text);
      } finally {
        page.cleanup();
      }
    }
    return pages.join('\n\n').trim();
  } catch (error) {
    if (error instanceof Error && error.name === 'PasswordException') throw new Error('Ce PDF est protégé par un mot de passe.');
    if (error instanceof Error && error.message.startsWith('Choisis')) throw error;
    throw new Error('Impossible de lire ce PDF. Essaie une photo ou colle le texte.');
  } finally {
    await task.destroy();
  }
}
