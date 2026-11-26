import type Book from 'epubjs/types/book';
import { getBookSpineItems } from './epubHelpers';
import type { SearchResult, TocItem } from '../types/epub';

const MAX_SEARCH_RESULTS = 200;

function normalizeHref(href?: string): string {
  if (!href) return '';
  return href.split('#')[0].replace(/^\.\//, '').replace(/^\/+/, '').toLowerCase();
}

function buildTocTitleMap(tocItems: TocItem[]): Map<string, string> {
  const map = new Map<string, string>();
  const walk = (items: TocItem[]) => {
    for (const item of items) {
      const normalized = normalizeHref(item.href);
      if (normalized && !map.has(normalized)) {
        map.set(normalized, item.label);
      }
      if (item.subitems?.length) {
        walk(item.subitems);
      }
    }
  };
  walk(tocItems);
  return map;
}

export function resolveChapterTitleFromHref(
  href: string | undefined,
  tocMap: Map<string, string>,
  fallbackIndex: number,
): string {
  const norm = normalizeHref(href);
  if (!norm) return `Sección ${fallbackIndex + 1}`;
  const exact = tocMap.get(norm);
  if (exact) return exact;

  for (const [tocHref, label] of tocMap.entries()) {
    if (norm.endsWith(tocHref) || tocHref.endsWith(norm)) {
      return label;
    }
  }
  return `Sección ${fallbackIndex + 1}`;
}

export interface SearchBookResponse {
  results: SearchResult[];
  truncated: boolean;
}

export async function searchInBook(
  book: Book,
  query: string,
  tocItems: TocItem[],
  onProgress?: (current: number, total: number) => void,
  signal?: AbortSignal,
): Promise<SearchBookResponse> {
  const trimmed = query.trim();
  if (!trimmed) {
    return { results: [], truncated: false };
  }

  const spineItems = getBookSpineItems(book);
  const total = spineItems.length;
  const tocMap = buildTocTitleMap(tocItems);
  const results: SearchResult[] = [];
  let truncated = false;

  for (let i = 0; i < total; i += 1) {
    if (signal?.aborted) {
      break;
    }

    const section = spineItems[i];
    onProgress?.(i + 1, total);

    const wasLoaded = Boolean(section.document);
    try {
      if (!wasLoaded) {
        await section.load(book.load.bind(book) as (url: string) => Promise<unknown>);
      }

      if (signal?.aborted) {
        break;
      }

      const matches = section.find(trimmed) ?? [];
      const chapterTitle = resolveChapterTitleFromHref(
        section.href || section.canonical,
        tocMap,
        i,
      );

      for (let m = 0; m < matches.length; m += 1) {
        if (results.length >= MAX_SEARCH_RESULTS) {
          truncated = true;
          break;
        }
        const match = matches[m];
        results.push({
          id: `${section.index}-${m}-${match.cfi}`,
          cfi: match.cfi,
          excerpt: match.excerpt.replace(/\s+/g, ' ').trim(),
          chapterTitle,
        });
      }
    } catch {
      // Continuar si una sección concreta del EPUB está dañada o vacía
    } finally {
      if (!wasLoaded) {
        try {
          section.unload();
        } catch {
          // Ignorar error al descargar sección temporal
        }
      }
    }

    if (truncated) {
      break;
    }
  }

  return { results, truncated };
}
