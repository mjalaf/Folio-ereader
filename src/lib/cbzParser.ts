import JSZip from 'jszip';
import { resizeCoverBlobToDataUrl } from './imageUtils';

export interface ParsedCbzMetadata {
  fingerprint: string;
  title: string;
  author: string;
  pageCount: number;
  coverDataUrl: string | null;
}

export interface CbzPageEntry {
  index: number;
  name: string;
  loadBlob: () => Promise<Blob>;
}

const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

export function naturalSortCompare(a: string, b: string): number {
  return collator.compare(a, b);
}

export function isSupportedComicImage(path: string): boolean {
  if (!path || path.endsWith('/')) return false;
  if (path.startsWith('__MACOSX/') || path.includes('/__MACOSX/')) return false;
  const baseName = path.split('/').pop() ?? path;
  if (baseName.startsWith('._')) return false;
  return /\.(jpe?g|png|webp|gif|avif)$/i.test(baseName);
}

function getMimeTypeForImage(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase();
  switch (ext) {
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    case 'gif':
      return 'image/gif';
    case 'avif':
      return 'image/avif';
    default:
      return 'image/jpeg';
  }
}

export async function parseCbzMetadata(
  buffer: ArrayBuffer,
  fileName: string,
): Promise<ParsedCbzMetadata> {
  const zip = await JSZip.loadAsync(buffer);
  const imagePaths = Object.keys(zip.files)
    .filter((name) => !zip.files[name].dir && isSupportedComicImage(name))
    .sort(naturalSortCompare);

  if (imagePaths.length === 0) {
    throw new Error(`El archivo "${fileName}" no contiene imágenes compatibles.`);
  }

  let coverDataUrl: string | null = null;
  try {
    const firstEntry = zip.file(imagePaths[0]);
    if (firstEntry) {
      const arrayBuf = await firstEntry.async('arraybuffer');
      const blob = new Blob([arrayBuf], {
        type: getMimeTypeForImage(imagePaths[0]),
      });
      coverDataUrl = await resizeCoverBlobToDataUrl(blob);
    }
  } catch {
    coverDataUrl = null;
  }

  const title = fileName.replace(/\.(cbz|zip)$/i, '').trim() || 'Cómic sin título';
  return {
    fingerprint: `cbz::${fileName}::${buffer.byteLength}::${title}`,
    title,
    author: 'Cómic CBZ',
    pageCount: imagePaths.length,
    coverDataUrl,
  };
}

export async function loadCbzEntries(
  buffer: ArrayBuffer,
): Promise<CbzPageEntry[]> {
  const zip = await JSZip.loadAsync(buffer);
  const imagePaths = Object.keys(zip.files)
    .filter((name) => !zip.files[name].dir && isSupportedComicImage(name))
    .sort(naturalSortCompare);

  return imagePaths.map((name, index) => ({
    index,
    name,
    loadBlob: async () => {
      const entry = zip.file(name);
      if (!entry) throw new Error(`No se encontró la página ${name}`);
      const bytes = await entry.async('arraybuffer');
      return new Blob([bytes], { type: getMimeTypeForImage(name) });
    },
  }));
}
