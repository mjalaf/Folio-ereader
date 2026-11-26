import type { PageTranslationMode, ReadingFlow } from '../types/epub';
import { applyBionicReading, removeBionicReading } from './bionicReading';
import { translateBatch } from './dictionary';

const TRANSLATABLE_SELECTOR =
  'h1, h2, h3, h4, h5, h6, p, li, blockquote, dt, dd, figcaption';
const SKIP_ANCESTOR_SELECTOR = 'script, style, code, pre, svg, textarea, noscript';
const TR_ACTIVE_ATTR = 'data-folio-tr-active';
const TR_INJECTED_ATTR = 'data-folio-tr-injected';

const originalNodesMap = new WeakMap<Element, Node[]>();

export function collectTranslatableBlocks(doc: Document): Element[] {
  const root = doc.body ?? doc.documentElement;
  if (!root) return [];

  const candidates = Array.from(root.querySelectorAll(TRANSLATABLE_SELECTOR));
  const view = doc.defaultView;

  return candidates.filter((el) => {
    if (el.hasAttribute(TR_INJECTED_ATTR)) return false;
    if (el.closest(SKIP_ANCESTOR_SELECTOR)) return false;
    if (el.querySelector(TRANSLATABLE_SELECTOR)) return false;

    if (view) {
      const style = view.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') {
        return false;
      }
    }

    const clean = el.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    return clean.length > 0;
  });
}

export function prioritizeVisibleBlocks(
  blocks: Element[],
  iframeWin: Window | null,
  stageElement: HTMLElement | null,
  flow: ReadingFlow,
): Element[] {
  if (!iframeWin?.frameElement || blocks.length === 0) {
    return blocks;
  }

  const iframeRect = iframeWin.frameElement.getBoundingClientRect();
  const stageRect = stageElement?.getBoundingClientRect() ?? {
    left: 0,
    top: 0,
    right: window.innerWidth,
    bottom: window.innerHeight,
  };

  const visible: Element[] = [];
  const rest: Element[] = [];

  for (const el of blocks) {
    const rect = el.getBoundingClientRect();
    let isVisible = false;
    if (rect.width > 0 || rect.height > 0) {
      if (flow === 'paginated') {
        const screenLeft = iframeRect.left + rect.left;
        const screenRight = iframeRect.left + rect.right;
        isVisible =
          screenRight > stageRect.left + 8 && screenLeft < stageRect.right - 8;
      } else {
        const screenTop = iframeRect.top + rect.top;
        const screenBottom = iframeRect.top + rect.bottom;
        isVisible =
          screenBottom > stageRect.top + 8 && screenTop < stageRect.bottom - 8;
      }
    }
    if (isVisible) visible.push(el);
    else rest.push(el);
  }

  return [...visible, ...rest];
}

export function restoreOriginalDocument(doc: Document): void {
  const root = doc.body ?? doc.documentElement;
  if (!root) return;

  const injected = Array.from(root.querySelectorAll(`[${TR_INJECTED_ATTR}="true"]`));
  for (const el of injected) {
    el.remove();
  }

  const modified = Array.from(root.querySelectorAll(`[${TR_ACTIVE_ATTR}="true"]`));
  for (const el of modified) {
    const saved = originalNodesMap.get(el);
    if (saved) {
      const clones = saved.map((node) => node.cloneNode(true));
      el.replaceChildren(...clones);
      el.normalize();
    }
    el.removeAttribute(TR_ACTIVE_ATTR);
  }
}

export interface TranslateDocumentOptions {
  sourceLang?: string;
  targetLang: string;
  mode: PageTranslationMode;
  bionicReading?: boolean;
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
}

export async function translateDocument(
  doc: Document,
  iframeWin: Window | null,
  stageElement: HTMLElement | null,
  flow: ReadingFlow,
  options: TranslateDocumentOptions,
): Promise<void> {
  restoreOriginalDocument(doc);

  if (options.bionicReading) {
    removeBionicReading(doc);
  }

  const ordered = prioritizeVisibleBlocks(
    collectTranslatableBlocks(doc),
    iframeWin,
    stageElement,
    flow,
  );

  const total = ordered.length;
  options.onProgress?.(0, total);
  if (total === 0) {
    if (options.bionicReading) applyBionicReading(doc);
    return;
  }

  const CHUNK_SIZE = 5;
  let done = 0;

  for (let i = 0; i < total; i += CHUNK_SIZE) {
    if (options.signal?.aborted) {
      return;
    }

    const chunk = ordered.slice(i, i + CHUNK_SIZE);
    const texts = chunk.map(
      (el) => el.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    );

    const translated = await translateBatch(
      texts,
      options.sourceLang,
      options.targetLang,
      options.signal,
    );

    if (options.signal?.aborted) {
      return;
    }

    for (let j = 0; j < chunk.length; j += 1) {
      const el = chunk[j];
      const nextText = translated[j]?.trim();
      if (!nextText) continue;

      if (!originalNodesMap.has(el)) {
        originalNodesMap.set(
          el,
          Array.from(el.childNodes).map((n) => n.cloneNode(true)),
        );
      }

      el.setAttribute(TR_ACTIVE_ATTR, 'true');

      if (options.mode === 'replace') {
        el.textContent = nextText;
      } else {
        const span = doc.createElement('span');
        span.className = 'folio-tr-block';
        span.setAttribute(TR_INJECTED_ATTR, 'true');
        span.textContent = nextText;
        el.appendChild(span);
      }
    }

    done += chunk.length;
    options.onProgress?.(done, total);
  }

  if (options.bionicReading) {
    applyBionicReading(doc);
  }
}
