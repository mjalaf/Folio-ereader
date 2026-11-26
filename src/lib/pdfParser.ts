import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface ParsedPdfMetadata {
  fingerprint: string;
  title: string;
  author: string;
  language?: string;
  pageCount: number;
  coverDataUrl: string | null;
}

export async function openPdfDocument(
  buffer: ArrayBuffer,
): Promise<pdfjsLib.PDFDocumentProxy> {
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer.slice(0)),
  });
  return await loadingTask.promise;
}

export async function parsePdfMetadata(
  buffer: ArrayBuffer,
  fileName: string,
): Promise<ParsedPdfMetadata> {
  const doc = await openPdfDocument(buffer);
  try {
    const meta = await doc.getMetadata().catch(() => null);
    const info = (meta?.info ?? {}) as Record<string, unknown>;

    const fallbackTitle =
      fileName.replace(/\.pdf$/i, '').trim() || 'Documento PDF';
    const rawTitle = typeof info.Title === 'string' ? info.Title.trim() : '';
    const rawAuthor = typeof info.Author === 'string' ? info.Author.trim() : '';
    const rawLang =
      typeof info.Language === 'string' ? info.Language.trim() : undefined;

    const title = rawTitle || fallbackTitle;
    const author = rawAuthor || 'Autor desconocido';

    let coverDataUrl: string | null = null;
    try {
      const firstPage = await doc.getPage(1);
      const baseViewport = firstPage.getViewport({ scale: 1 });
      const scale = Math.min(1.5, 360 / Math.max(1, baseViewport.width));
      const viewport = firstPage.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        await firstPage.render({
          canvas,
          viewport,
        }).promise;
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        if (dataUrl.startsWith('data:image/')) {
          coverDataUrl = dataUrl;
        }
      }
      firstPage.cleanup();
    } catch {
      coverDataUrl = null;
    }

    return {
      fingerprint: `pdf::${fileName}::${buffer.byteLength}::${title}`,
      title,
      author,
      language: rawLang || undefined,
      pageCount: doc.numPages,
      coverDataUrl,
    };
  } finally {
    await doc.loadingTask.destroy().catch(() => {});
  }
}
