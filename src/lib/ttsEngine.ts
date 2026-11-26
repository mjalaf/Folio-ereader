import type { ReadingFlow, TtsSegment } from '../types/epub';

const MAX_CHUNK_CHARS = 220;

const ABBREVIATIONS = new Set([
  'sr.',
  'sra.',
  'srta.',
  'dr.',
  'dra.',
  'd.',
  'dña.',
  'etc.',
  'pág.',
  'págs.',
  'núm.',
  'cap.',
  'vol.',
  'art.',
  'aprox.',
  'ej.',
  'p.',
  'pp.',
  'vs.',
  'mr.',
  'mrs.',
  'ms.',
  'prof.',
  'st.',
  'u.s.',
]);

function splitLongChunk(text: string, maxChars: number): string[] {
  if (text.length <= maxChars) return [text];

  const chunks: string[] = [];
  let remaining = text.trim();

  while (remaining.length > maxChars) {
    const slice = remaining.slice(0, maxChars);
    let splitAt = -1;

    for (const sep of ['; ', ': ', ' — ', ', ', ' ']) {
      const idx = slice.lastIndexOf(sep);
      if (idx > maxChars * 0.35) {
        splitAt = idx + sep.length;
        break;
      }
    }

    if (splitAt <= 0) {
      splitAt = maxChars;
    }

    const piece = remaining.slice(0, splitAt).trim();
    if (piece) chunks.push(piece);
    remaining = remaining.slice(splitAt).trim();
  }

  if (remaining) {
    chunks.push(remaining);
  }
  return chunks;
}

export function splitIntoSentences(rawText: string): string[] {
  const normalized = rawText.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];

  const sentences: string[] = [];
  let start = 0;

  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i];
    const isTerminal = ch === '.' || ch === '!' || ch === '?' || ch === '…';
    if (!isTerminal) continue;

    // Incluir signos de cierre contiguos como comillas o paréntesis
    let endIdx = i + 1;
    while (
      endIdx < normalized.length &&
      /["'”’»)\]]/.test(normalized[endIdx])
    ) {
      endIdx += 1;
    }

    const atEnd = endIdx >= normalized.length;
    const followedBySpace =
      endIdx < normalized.length && /\s/.test(normalized[endIdx]);

    if (!atEnd && !followedBySpace) {
      continue;
    }

    if (ch === '.') {
      const candidate = normalized.slice(start, i + 1);
      const lastToken = candidate.split(/\s+/).pop()?.toLowerCase() ?? '';
      if (ABBREVIATIONS.has(lastToken)) {
        continue;
      }
      // Evitar cortar en iniciales tipo "J. K." o números "1.2"
      if (/^[a-zA-ZÁÉÍÓÚÑ]\.$/.test(lastToken)) {
        continue;
      }
    }

    const sentence = normalized.slice(start, endIdx).trim();
    if (sentence) {
      sentences.push(...splitLongChunk(sentence, MAX_CHUNK_CHARS));
    }
    start = endIdx;
    while (start < normalized.length && /\s/.test(normalized[start])) {
      start += 1;
    }
    i = start - 1;
  }

  if (start < normalized.length) {
    const tail = normalized.slice(start).trim();
    if (tail) {
      sentences.push(...splitLongChunk(tail, MAX_CHUNK_CHARS));
    }
  }

  return sentences;
}

const READABLE_SELECTOR = 'h1, h2, h3, h4, h5, h6, p, li, blockquote, dt, dd, figcaption';

export function extractReadableSegments(doc: Document): TtsSegment[] {
  const root = doc.body ?? doc.documentElement;
  if (!root) return [];

  const candidates = Array.from(root.querySelectorAll(READABLE_SELECTOR));
  const leafBlocks = candidates.filter((el) => {
    const nested = el.querySelector(READABLE_SELECTOR);
    return !nested;
  });

  const segments: TtsSegment[] = [];
  const view = doc.defaultView;

  leafBlocks.forEach((element, blockIndex) => {
    if (view) {
      const style = view.getComputedStyle(element);
      if (style.display === 'none' || style.visibility === 'hidden') {
        return;
      }
    }

    const text = element.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    if (!text) return;

    const sentences = splitIntoSentences(text);
    sentences.forEach((sentence, sIdx) => {
      segments.push({
        id: `b${blockIndex}-s${sIdx}`,
        text: sentence,
        element,
        blockIndex,
      });
    });
  });

  return segments;
}

export function findStartingSegmentIndex(
  segments: TtsSegment[],
  iframeWindow: Window,
  stageElement: HTMLElement | null,
  flow: ReadingFlow,
): number {
  if (segments.length === 0) return 0;

  const frameEl = iframeWindow.frameElement;
  if (!frameEl) return 0;

  const iframeRect = frameEl.getBoundingClientRect();
  const stageRect = stageElement?.getBoundingClientRect() ?? {
    left: 0,
    top: 0,
    right: window.innerWidth,
    bottom: window.innerHeight,
  };

  for (let i = 0; i < segments.length; i += 1) {
    const el = segments[i].element;
    if (!el) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue;

    if (flow === 'paginated') {
      const screenLeft = iframeRect.left + rect.left;
      const screenRight = iframeRect.left + rect.right;
      if (screenRight > stageRect.left + 8 && screenLeft < stageRect.right - 8) {
        return i;
      }
    } else {
      const screenTop = iframeRect.top + rect.top;
      const screenBottom = iframeRect.top + rect.bottom;
      if (screenBottom > stageRect.top + 8 && screenTop < stageRect.bottom - 8) {
        return i;
      }
    }
  }

  return 0;
}

export function selectBestVoice(
  voices: SpeechSynthesisVoice[],
  preferredURI: string | null,
  bookLang?: string,
): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null;

  if (preferredURI) {
    const saved = voices.find((v) => v.voiceURI === preferredURI);
    if (saved) return saved;
  }

  const normalizedLang = bookLang?.toLowerCase().split(/[-_]/)[0];
  if (normalizedLang) {
    const exactLocal = voices.find(
      (v) => v.lang.toLowerCase().startsWith(normalizedLang) && v.localService,
    );
    if (exactLocal) return exactLocal;

    const exactAny = voices.find((v) =>
      v.lang.toLowerCase().startsWith(normalizedLang),
    );
    if (exactAny) return exactAny;
  }

  const spanishVoice =
    voices.find((v) => v.lang.toLowerCase().startsWith('es') && v.localService) ??
    voices.find((v) => v.lang.toLowerCase().startsWith('es'));
  if (spanishVoice) return spanishVoice;

  return voices.find((v) => v.default) ?? voices[0];
}
