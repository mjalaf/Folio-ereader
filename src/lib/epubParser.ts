import ePub from 'epubjs';
import { resizeCoverBlobToDataUrl } from './imageUtils';

export interface ParsedEpubMetadata {
  fingerprint: string;
  title: string;
  author: string;
  publisher?: string;
  language?: string;
  description?: string;
  coverDataUrl: string | null;
}

function stripHtml(raw?: string): string | undefined {
  if (!raw) return undefined;
  const text = raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return text || undefined;
}

export async function parseEpubMetadata(
  buffer: ArrayBuffer,
  fileName: string,
): Promise<ParsedEpubMetadata> {
  const book = ePub();
  try {
    await book.open(buffer.slice(0), 'binary');
    await book.ready;
    const metadata = await book.loaded.metadata;

    const fallbackTitle =
      fileName.replace(/\.epub$/i, '').trim() || 'Libro sin título';
    const title = metadata.title?.trim() || fallbackTitle;
    const author = metadata.creator?.trim() || 'Autor desconocido';
    const publisher = metadata.publisher?.trim() || undefined;
    const language = metadata.language?.trim() || undefined;
    const description = stripHtml(metadata.description);

    let coverDataUrl: string | null = null;
    try {
      const ephemeralCoverUrl = await book.coverUrl();
      if (ephemeralCoverUrl) {
        const response = await fetch(ephemeralCoverUrl);
        if (response.ok) {
          const blob = await response.blob();
          coverDataUrl = await resizeCoverBlobToDataUrl(blob);
        }
      }
    } catch {
      coverDataUrl = null;
    }

    const fingerprint = `${fileName}::${buffer.byteLength}::${title}`;

    return {
      fingerprint,
      title,
      author,
      publisher,
      language,
      description,
      coverDataUrl,
    };
  } finally {
    try {
      book.destroy();
    } catch {
      // Ignorar errores al liberar instancia temporal de epubjs
    }
  }
}
