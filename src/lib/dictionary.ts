export interface DictionaryEntry {
  word: string;
  language: string;
  meanings: Array<{
    partOfSpeech: string;
    definitions: string[];
  }>;
  source: string;
}

export interface TranslationResult {
  translatedText: string;
  detectedLang?: string;
  source: string;
}

const MAX_CACHE_SIZE = 3000;
const translationCache = new Map<string, string>();

export function clearTranslationCache(): void {
  translationCache.clear();
}

function setCachedTranslation(key: string, value: string): void {
  if (translationCache.size >= MAX_CACHE_SIZE) {
    const oldest = translationCache.keys().next().value;
    if (oldest !== undefined) translationCache.delete(oldest);
  }
  translationCache.set(key, value);
}

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractLookupTerm(rawText: string): string {
  const cleaned = rawText
    .trim()
    .split(/\s+/)[0]
    ?.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  return cleaned ?? '';
}

interface WiktionaryDefItem {
  definition?: string;
}

interface WiktionaryLangSection {
  partOfSpeech?: string;
  definitions?: WiktionaryDefItem[];
}

export async function lookupDefinition(
  rawWord: string,
  bookLanguage?: string,
  signal?: AbortSignal,
): Promise<DictionaryEntry> {
  const term = extractLookupTerm(rawWord);
  if (!term) {
    throw new Error('Selecciona una palabra válida para buscar su definición.');
  }

  const langCode = (bookLanguage?.split(/[-_]/)[0] || 'es').toLowerCase();
  const normalized = term.toLowerCase();

  try {
    const wikiUrl = `https://${encodeURIComponent(langCode)}.wiktionary.org/api/rest_v1/page/definition/${encodeURIComponent(normalized)}`;
    const res = await fetch(wikiUrl, {
      signal,
      headers: { Accept: 'application/json' },
    });

    if (res.ok) {
      const json = (await res.json()) as Record<string, WiktionaryLangSection[]>;
      const sections = json[langCode] ?? json.es ?? json.en ?? Object.values(json)[0];
      if (Array.isArray(sections) && sections.length > 0) {
        const meanings = sections
          .map((sec) => ({
            partOfSpeech: sec.partOfSpeech?.trim() || 'Definición',
            definitions: (sec.definitions ?? [])
              .map((d) => stripHtmlTags(d.definition ?? ''))
              .filter(Boolean)
              .slice(0, 3),
          }))
          .filter((m) => m.definitions.length > 0)
          .slice(0, 3);

        if (meanings.length > 0) {
          return {
            word: term,
            language: langCode,
            meanings,
            source: 'Wiktionary',
          };
        }
      }
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
  }

  try {
    const dictUrl = `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(normalized)}`;
    const res = await fetch(dictUrl, { signal });
    if (res.ok) {
      const entries = (await res.json()) as Array<{
        word?: string;
        meanings?: Array<{
          partOfSpeech?: string;
          definitions?: Array<{ definition?: string }>;
        }>;
      }>;
      const first = entries?.[0];
      if (first?.meanings?.length) {
        const meanings = first.meanings
          .map((m) => ({
            partOfSpeech: m.partOfSpeech || 'Definición',
            definitions: (m.definitions ?? [])
              .map((d) => d.definition?.trim() ?? '')
              .filter(Boolean)
              .slice(0, 3),
          }))
          .filter((m) => m.definitions.length > 0)
          .slice(0, 3);

        if (meanings.length > 0) {
          return {
            word: first.word || term,
            language: 'en',
            meanings,
            source: 'DictionaryAPI',
          };
        }
      }
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
  }

  throw new Error(
    `No se encontró definición para "${term}". Verifica tu conexión o prueba otra palabra.`,
  );
}

export const TRANSLATION_LANGUAGES = [
  { code: 'es', label: 'Español' },
  { code: 'en', label: 'Inglés' },
  { code: 'fr', label: 'Francés' },
  { code: 'pt', label: 'Portugués' },
  { code: 'de', label: 'Alemán' },
  { code: 'it', label: 'Italiano' },
];

interface BrowserTranslatorApi {
  availability?: (opts: {
    sourceLanguage: string;
    targetLanguage: string;
  }) => Promise<string>;
  create?: (opts: {
    sourceLanguage: string;
    targetLanguage: string;
    signal?: AbortSignal;
  }) => Promise<{
    translate: (input: string) => Promise<string>;
    destroy?: () => void;
  }>;
}

function normalizeSourceLang(sourceLang?: string): string {
  const cleaned = sourceLang?.trim().toLowerCase().split(/[-_]/)[0];
  return cleaned || 'auto';
}

async function tryNativeBrowserTranslator(
  text: string,
  src: string,
  tgt: string,
  signal?: AbortSignal,
): Promise<TranslationResult | null> {
  if (src === 'auto' || src === tgt) return null;
  const api = (globalThis as unknown as { Translator?: BrowserTranslatorApi })
    .Translator;
  if (!api?.availability || !api?.create) return null;

  try {
    const status = await api.availability({
      sourceLanguage: src,
      targetLanguage: tgt,
    });
    if (status !== 'available') return null;

    const translator = await api.create({
      sourceLanguage: src,
      targetLanguage: tgt,
      signal,
    });
    try {
      const translatedText = await translator.translate(text);
      if (translatedText?.trim()) {
        return {
          translatedText: translatedText.trim(),
          detectedLang: src,
          source: 'Traductor local',
        };
      }
    } finally {
      translator.destroy?.();
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
  }
  return null;
}

async function translateViaGoogleGtx(
  text: string,
  src: string,
  tgt: string,
  signal?: AbortSignal,
): Promise<TranslationResult> {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(src)}&tl=${encodeURIComponent(tgt)}&dt=t&q=${encodeURIComponent(text)}`;
  const res = await fetch(url, { signal });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const data = (await res.json()) as unknown[];
  const segments = Array.isArray(data?.[0]) ? (data[0] as unknown[]) : [];
  const translated = segments
    .map((seg) =>
      Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : '',
    )
    .join('')
    .trim();

  if (!translated) {
    throw new Error('Respuesta vacía');
  }

  return {
    translatedText: translated,
    detectedLang: typeof data?.[2] === 'string' ? data[2] : src,
    source: 'Google Translate',
  };
}

async function translateViaMyMemory(
  text: string,
  src: string,
  tgt: string,
  signal?: AbortSignal,
): Promise<TranslationResult> {
  const clipped = text.slice(0, 480);
  const srcResolved =
    src && src !== 'auto' && src !== tgt ? src : tgt === 'en' ? 'es' : 'en';

  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(clipped)}&langpair=${encodeURIComponent(`${srcResolved}|${tgt}`)}`;
  const res = await fetch(url, { signal });
  if (!res.ok) {
    throw new Error('No se pudo conectar con el servicio de traducción.');
  }

  const payload = (await res.json()) as {
    responseStatus?: number;
    responseData?: { translatedText?: string };
  };

  const translated = payload?.responseData?.translatedText?.trim();
  if (!translated || payload.responseStatus === 403) {
    throw new Error('No se obtuvo traducción disponible para este fragmento.');
  }

  return {
    translatedText: translated,
    detectedLang: srcResolved,
    source: 'MyMemory',
  };
}

async function translateRawSingle(
  text: string,
  src: string,
  tgt: string,
  signal?: AbortSignal,
  allowNative = true,
): Promise<TranslationResult> {
  if (allowNative) {
    const nativeRes = await tryNativeBrowserTranslator(text, src, tgt, signal);
    if (nativeRes) return nativeRes;
  }

  try {
    return await translateViaGoogleGtx(text, src, tgt, signal);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
  }

  return await translateViaMyMemory(text, src, tgt, signal);
}

export async function translateText(
  text: string,
  sourceLang: string | undefined,
  targetLang: string,
  signal?: AbortSignal,
): Promise<TranslationResult> {
  const trimmed = text.replace(/\s+/g, ' ').trim();
  if (!trimmed) {
    throw new Error('No hay texto seleccionado para traducir.');
  }

  const src = normalizeSourceLang(sourceLang);
  const tgt = targetLang.toLowerCase();
  const cacheKey = `${src}|${tgt}::${trimmed}`;
  const cached = translationCache.get(cacheKey);
  if (cached) {
    return {
      translatedText: cached,
      detectedLang: src,
      source: 'Caché',
    };
  }

  const result = await translateRawSingle(trimmed, src, tgt, signal, true);
  setCachedTranslation(cacheKey, result.translatedText);
  return result;
}

export async function translateBatch(
  texts: string[],
  sourceLang: string | undefined,
  targetLang: string,
  signal?: AbortSignal,
): Promise<string[]> {
  if (texts.length === 0) return [];

  const src = normalizeSourceLang(sourceLang);
  const tgt = targetLang.toLowerCase();
  const normalized = texts.map((t) => t.replace(/\s+/g, ' ').trim());
  const output: string[] = new Array(normalized.length).fill('');
  const pending: Array<{ index: number; text: string; key: string }> = [];

  for (let i = 0; i < normalized.length; i += 1) {
    const item = normalized[i];
    if (!item) {
      output[i] = '';
      continue;
    }
    const key = `${src}|${tgt}::${item}`;
    const cached = translationCache.get(key);
    if (cached !== undefined) {
      output[i] = cached;
    } else {
      pending.push({ index: i, text: item, key });
    }
  }

  if (pending.length === 0) return output;

  const MAX_BATCH_CHARS = 1400;
  let cursor = 0;

  while (cursor < pending.length) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const batch: typeof pending = [];
    let charCount = 0;

    while (cursor < pending.length) {
      const next = pending[cursor];
      const added = next.text.length + (batch.length > 0 ? 1 : 0);
      if (batch.length > 0 && charCount + added > MAX_BATCH_CHARS) {
        break;
      }
      batch.push(next);
      charCount += added;
      cursor += 1;
    }

    if (batch.length === 1) {
      const only = batch[0];
      const res = await translateRawSingle(only.text, src, tgt, signal, true);
      output[only.index] = res.translatedText;
      setCachedTranslation(only.key, res.translatedText);
      continue;
    }

    const joined = batch.map((b) => b.text).join('\n');
    const batchResult = await translateRawSingle(joined, src, tgt, signal, false);
    const lines = batchResult.translatedText
      .split(/\r?\n/)
      .map((l) => l.trim());

    if (lines.length === batch.length && lines.every(Boolean)) {
      for (let j = 0; j < batch.length; j += 1) {
        output[batch[j].index] = lines[j];
        setCachedTranslation(batch[j].key, lines[j]);
      }
    } else {
      for (const item of batch) {
        if (signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        const res = await translateRawSingle(item.text, src, tgt, signal, true);
        output[item.index] = res.translatedText;
        setCachedTranslation(item.key, res.translatedText);
      }
    }
  }

  return output;
}
