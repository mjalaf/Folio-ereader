import ePub from 'epubjs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_READER_SETTINGS } from '../../hooks/useReaderSettings';
import { getBookSpineItems } from '../epubHelpers';
import { parseEpubMetadata } from '../epubParser';
import { searchInBook } from '../epubSearch';
import { buildIframeStyles, getHighlightStyle } from '../epubThemes';
import { createSampleEpubBuffer } from '../sampleEpub';
import type { TocItem } from '../../types/epub';

let originalCreateObjectURL: typeof URL.createObjectURL | undefined;
let originalRevokeObjectURL: typeof URL.revokeObjectURL | undefined;

beforeAll(() => {
  originalCreateObjectURL = URL.createObjectURL;
  originalRevokeObjectURL = URL.revokeObjectURL;

  if (typeof URL.createObjectURL !== 'function') {
    let counter = 0;
    URL.createObjectURL = () => `blob:folio-test-${++counter}`;
  }
  if (typeof URL.revokeObjectURL !== 'function') {
    URL.revokeObjectURL = () => {};
  }
});

afterAll(() => {
  if (originalCreateObjectURL) {
    URL.createObjectURL = originalCreateObjectURL;
  }
  if (originalRevokeObjectURL) {
    URL.revokeObjectURL = originalRevokeObjectURL;
  }
});

describe('Integración real con epubjs', () => {
  it('extrae metadatos completos del libro de muestra y rechaza bytes corruptos', async () => {
    const sample = await createSampleEpubBuffer();
    const meta = await parseEpubMetadata(sample.buffer, sample.name);

    expect(meta.title).toBe('Don Quijote de la Mancha (Selección)');
    expect(meta.author).toBe('Miguel de Cervantes Saavedra');
    expect(meta.language).toBe('es');
    expect(meta.fingerprint).toContain(sample.name);
    expect(meta.fingerprint).toContain('Don Quijote de la Mancha');

    const corruptBuffer = new Uint8Array([1, 2, 3, 4, 5]).buffer;
    await expect(
      parseEpubMetadata(corruptBuffer, 'corrupto.epub'),
    ).rejects.toThrow();
  });

  it('abre el EPUB, lee TOC/spine y busca coincidencias reales con CFI', async () => {
    const sample = await createSampleEpubBuffer();
    const book = ePub();

    try {
      await book.open(sample.buffer.slice(0), 'binary');
      await book.ready;

      const navigation = await book.loaded.navigation;
      const toc: TocItem[] = (navigation?.toc ?? []).map((item, idx) => ({
        id: item.id || `toc-${idx}`,
        href: item.href,
        label: item.label.trim(),
        subitems: [],
      }));

      expect(toc.length).toBe(4);
      expect(toc[3].label).toContain('Capítulo VIII');

      const spineItems = getBookSpineItems(book);
      expect(spineItems.length).toBe(4);

      const searchResponse = await searchInBook(book, 'molinos', toc);
      expect(searchResponse.truncated).toBe(false);
      expect(searchResponse.results.length).toBeGreaterThan(0);

      const firstMatch = searchResponse.results[0];
      expect(firstMatch.cfi).toMatch(/^epubcfi\(/);
      expect(firstMatch.excerpt.toLowerCase()).toContain('molinos');

      const ch8Match = searchResponse.results.find((r) =>
        r.chapterTitle.includes('Capítulo VIII'),
      );
      expect(ch8Match).toBeDefined();
    } finally {
      book.destroy();
    }
  });

  it('genera estilos de tema y resaltados coherentes para los 4 temas', () => {
    const lightStyles = buildIframeStyles({
      ...DEFAULT_READER_SETTINGS,
      theme: 'light',
      textAlign: 'justify',
    });
    const nightStyles = buildIframeStyles({
      ...DEFAULT_READER_SETTINGS,
      theme: 'night',
      fontFamily: 'inter',
    });

    expect(lightStyles.body.background).toContain('#ffffff');
    expect(lightStyles.body['text-align']).toContain('justify');
    expect(nightStyles.body.background).toContain('#000000');
    expect(nightStyles.body['font-family']).toContain('Inter');

    expect(getHighlightStyle('yellow', 'sepia')['mix-blend-mode']).toBe(
      'multiply',
    );
    expect(getHighlightStyle('blue', 'dark')['mix-blend-mode']).toBe('normal');
    expect(getHighlightStyle('pink', 'night')['fill-opacity']).toBe('0.28');
  });
});
