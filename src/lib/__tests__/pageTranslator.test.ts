import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearTranslationCache, translateBatch } from '../dictionary';
import {
  collectTranslatableBlocks,
  restoreOriginalDocument,
  translateDocument,
} from '../pageTranslator';

function mockGoogleGtxResponse(translatedJoined: string) {
  return new Response(
    JSON.stringify([[[translatedJoined, 'original']], null, 'en']),
    {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    },
  );
}

describe('pageTranslator & translateBatch', () => {
  beforeEach(() => {
    clearTranslationCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('recoge bloques legibles omitiendo código y elementos vacíos', () => {
    const doc = document.implementation.createHTMLDocument('Test');
    doc.body.innerHTML = `
      <h1>Introduction</h1>
      <p>First paragraph with text.</p>
      <p>   </p>
      <pre><code>const a = 1;</code></pre>
      <blockquote><p>Quoted line.</p></blockquote>
    `;

    const blocks = collectTranslatableBlocks(doc);
    expect(blocks.map((b) => b.textContent?.trim())).toEqual([
      'Introduction',
      'First paragraph with text.',
      'Quoted line.',
    ]);
  });

  it('traduce en modo reemplazo y restaura exactamente el HTML original', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        mockGoogleGtxResponse('Introducción\nHola mundo con énfasis.'),
      );

    const doc = document.implementation.createHTMLDocument('Test');
    doc.body.innerHTML =
      '<h1>Introduction</h1><p>Hello <em>world</em> with <a href="#fn1">emphasis</a>.</p>';
    const originalHtml = doc.body.innerHTML;

    await translateDocument(doc, null, null, 'paginated', {
      sourceLang: 'en',
      targetLang: 'es',
      mode: 'replace',
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(doc.body.querySelector('h1')?.textContent).toBe('Introducción');
    expect(doc.body.querySelector('p')?.textContent).toBe(
      'Hola mundo con énfasis.',
    );

    restoreOriginalDocument(doc);
    expect(doc.body.innerHTML).toBe(originalHtml);
  });

  it('traduce en modo bilingüe conservando el texto original debajo y limpiando al restaurar', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      mockGoogleGtxResponse('Primera frase.'),
    );

    const doc = document.implementation.createHTMLDocument('Test');
    doc.body.innerHTML = '<p>First sentence.</p>';
    const originalHtml = doc.body.innerHTML;

    await translateDocument(doc, null, null, 'scrolled', {
      sourceLang: 'en',
      targetLang: 'es',
      mode: 'bilingual',
    });

    const p = doc.body.querySelector('p')!;
    const injected = p.querySelector('.folio-tr-block');
    expect(injected).not.toBeNull();
    expect(injected?.textContent).toBe('Primera frase.');
    expect(p.firstChild?.textContent).toBe('First sentence.');

    restoreOriginalDocument(doc);
    expect(doc.body.innerHTML).toBe(originalHtml);
  });

  it('usa caché en memoria y cae a MyMemory si Google GTX falla', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('Blocked', { status: 429 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            responseStatus: 200,
            responseData: { translatedText: 'Buenas tardes' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    const first = await translateBatch(['Good afternoon'], 'en', 'es');
    expect(first).toEqual(['Buenas tardes']);
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    // Segunda llamada debe resolverse desde caché sin fetch adicional
    const second = await translateBatch(['Good afternoon'], 'en', 'es');
    expect(second).toEqual(['Buenas tardes']);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});
