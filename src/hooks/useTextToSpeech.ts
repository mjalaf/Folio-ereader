import { useCallback, useEffect, useRef, useState } from 'react';
import {
  extractReadableSegments,
  findStartingSegmentIndex,
  selectBestVoice,
  splitIntoSentences,
} from '../lib/ttsEngine';
import type {
  ReadingFlow,
  SleepTimerMode,
  TtsSegment,
  TtsWordRange,
} from '../types/epub';

interface UseTextToSpeechOptions {
  getActiveContent: () => { doc: Document; win: Window } | null;
  getStageElement: () => HTMLElement | null;
  flow: ReadingFlow;
  bookLanguage?: string;
  rate: number;
  pitch?: number;
  preferredVoiceURI: string | null;
  onNeedNextPage: () => Promise<void> | void;
  onChapterFinished: () => Promise<boolean>;
}

interface TtsQueueItem {
  text: string;
  element: Element | null;
}

const TTS_HIGHLIGHT_CLASS = 'folio-tts-active';
const CSS_WORD_HIGHLIGHT_NAME = 'folio-tts-word';

interface CssHighlightHost {
  CSS?: { highlights?: Map<string, unknown> };
  Highlight?: new (...ranges: Range[]) => unknown;
}

export function isNaturalVoice(voice: SpeechSynthesisVoice): boolean {
  const name = voice.name.toLowerCase();
  return (
    name.includes('natural') ||
    name.includes('online') ||
    name.includes('neural') ||
    name.includes('google') ||
    name.includes('wavenet')
  );
}

function clearWordCssHighlight(win: Window | null | undefined) {
  if (!win) return;
  try {
    const host = win as unknown as CssHighlightHost;
    host.CSS?.highlights?.delete(CSS_WORD_HIGHLIGHT_NAME);
  } catch {
    // Ignorar si el iframe ya fue descargado
  }
}

function buildWordRangeInElement(
  doc: Document,
  element: Element,
  sentenceText: string,
  charIndex: number,
  wordLength: number,
): Range | null {
  const walker = doc.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  let node = walker.nextNode();
  while (node) {
    if (node.nodeType === Node.TEXT_NODE && node.textContent) {
      textNodes.push(node as Text);
    }
    node = walker.nextNode();
  }
  if (textNodes.length === 0) return null;

  // Mapeo de texto con espacios colapsados a (nodo, offset)
  let collapsed = '';
  const charMap: Array<{ node: Text; offset: number }> = [];
  let prevWasSpace = true;

  for (const tNode of textNodes) {
    const raw = tNode.textContent ?? '';
    for (let i = 0; i < raw.length; i += 1) {
      const ch = raw[i];
      if (/\s/.test(ch)) {
        if (!prevWasSpace) {
          collapsed += ' ';
          charMap.push({ node: tNode, offset: i });
          prevWasSpace = true;
        }
      } else {
        collapsed += ch;
        charMap.push({ node: tNode, offset: i });
        prevWasSpace = false;
      }
    }
  }

  const trimmedCollapsed = collapsed.trimEnd();
  const sentenceStart = trimmedCollapsed.indexOf(sentenceText);
  if (sentenceStart === -1) return null;

  const absStart = sentenceStart + charIndex;
  const absEnd = Math.min(trimmedCollapsed.length - 1, absStart + Math.max(1, wordLength) - 1);
  const startPos = charMap[absStart];
  const endPos = charMap[absEnd];
  if (!startPos || !endPos) return null;

  const range = doc.createRange();
  range.setStart(startPos.node, startPos.offset);
  range.setEnd(
    endPos.node,
    Math.min(endPos.node.textContent?.length ?? 0, endPos.offset + 1),
  );
  return range;
}

function resolveWordLength(text: string, charIndex: number, providedLength?: number): number {
  if (typeof providedLength === 'number' && providedLength > 0) {
    return providedLength;
  }
  const rest = text.slice(charIndex);
  const match = rest.match(/^[\p{L}\p{N}'’-]+/u);
  if (match) return match[0].length;
  const spaceIdx = rest.search(/\s/);
  return spaceIdx === -1 ? rest.length : Math.max(1, spaceIdx);
}

export function useTextToSpeech({
  getActiveContent,
  getStageElement,
  flow,
  bookLanguage,
  rate,
  pitch = 1,
  preferredVoiceURI,
  onNeedNextPage,
  onChapterFinished,
}: UseTextToSpeechOptions) {
  const isSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window;

  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [isActive, setIsActive] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [totalSegments, setTotalSegments] = useState(0);
  const [currentText, setCurrentText] = useState('');
  const [currentWordRange, setCurrentWordRange] = useState<TtsWordRange | null>(null);
  const [sleepTimerMode, setSleepTimerModeState] = useState<SleepTimerMode>('off');
  const [sleepTimerRemainingSec, setSleepTimerRemainingSec] = useState<number | null>(null);

  const queueRef = useRef<TtsQueueItem[]>([]);
  const indexRef = useRef(0);
  const tokenRef = useRef(0);
  const activeElementRef = useRef<Element | null>(null);
  const activeWindowRef = useRef<Window | null>(null);
  const isChapterModeRef = useRef(false);

  const rateRef = useRef(rate);
  rateRef.current = rate;

  const pitchRef = useRef(pitch);
  pitchRef.current = pitch;

  const flowRef = useRef(flow);
  flowRef.current = flow;

  const preferredVoiceRef = useRef(preferredVoiceURI);
  preferredVoiceRef.current = preferredVoiceURI;

  const bookLangRef = useRef(bookLanguage);
  bookLangRef.current = bookLanguage;

  const sleepTimerModeRef = useRef<SleepTimerMode>(sleepTimerMode);
  sleepTimerModeRef.current = sleepTimerMode;

  const clearElementHighlight = useCallback(() => {
    clearWordCssHighlight(activeWindowRef.current);
    if (activeElementRef.current) {
      try {
        activeElementRef.current.classList.remove(TTS_HIGHLIGHT_CLASS);
      } catch {
        // Ignorar si el iframe del capítulo ya fue desmontado
      }
      activeElementRef.current = null;
    }
  }, []);

  const cancelSpeechOnly = useCallback(() => {
    tokenRef.current += 1;
    if (isSupported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignorar errores de síntesis en navegadores restrictivos
      }
    }
  }, [isSupported]);

  const stop = useCallback(() => {
    cancelSpeechOnly();
    clearElementHighlight();
    queueRef.current = [];
    indexRef.current = 0;
    isChapterModeRef.current = false;
    setIsActive(false);
    setIsPlaying(false);
    setIsPaused(false);
    setCurrentIndex(0);
    setTotalSegments(0);
    setCurrentText('');
    setCurrentWordRange(null);
    setSleepTimerModeState('off');
    setSleepTimerRemainingSec(null);
  }, [cancelSpeechOnly, clearElementHighlight]);

  const setSleepTimerMode = useCallback((mode: SleepTimerMode) => {
    setSleepTimerModeState(mode);
    if (mode === 'off' || mode === 'chapter') {
      setSleepTimerRemainingSec(null);
    } else {
      const mins = parseInt(mode.replace('m', ''), 10);
      setSleepTimerRemainingSec(Number.isFinite(mins) ? mins * 60 : null);
    }
  }, []);

  // Temporizador de apagado (cuenta regresiva)
  useEffect(() => {
    if (!isActive || !isPlaying || sleepTimerRemainingSec === null) return;
    if (sleepTimerRemainingSec <= 0) {
      stop();
      return;
    }
    const id = window.setInterval(() => {
      setSleepTimerRemainingSec((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          window.setTimeout(() => stop(), 0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [isActive, isPlaying, sleepTimerRemainingSec, stop]);

  useEffect(() => {
    if (!isSupported) return;

    const loadVoices = () => {
      const available = window.speechSynthesis.getVoices();
      if (available.length > 0) {
        setVoices(available);
      }
    };

    loadVoices();
    window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', loadVoices);
    };
  }, [isSupported]);

  useEffect(() => {
    return () => {
      stop();
    };
  }, [stop]);

  const syncElementIntoView = useCallback(
    async (element: Element | null) => {
      clearElementHighlight();
      if (!element) return;

      try {
        element.classList.add(TTS_HIGHLIGHT_CLASS);
        activeElementRef.current = element;
      } catch {
        return;
      }

      const content = getActiveContent();
      if (!content) return;
      activeWindowRef.current = content.win;

      if (flowRef.current === 'scrolled') {
        try {
          element.scrollIntoView({ block: 'center', behavior: 'smooth' });
        } catch {
          // Ignorar
        }
        return;
      }

      const frameEl = content.win.frameElement;
      const stageEl = getStageElement();
      if (!frameEl || !stageEl) return;

      const iframeRect = frameEl.getBoundingClientRect();
      const stageRect = stageEl.getBoundingClientRect();
      const elRect = element.getBoundingClientRect();
      const screenLeft = iframeRect.left + elRect.left;

      if (screenLeft >= stageRect.right - 20) {
        await onNeedNextPage();
        await new Promise((resolve) => window.setTimeout(resolve, 260));
      }
    },
    [clearElementHighlight, getActiveContent, getStageElement, onNeedNextPage],
  );

  const speakAtIndex = useCallback(
    async (idx: number) => {
      if (!isSupported) return;

      const queue = queueRef.current;
      if (idx < 0) idx = 0;

      if (idx >= queue.length) {
        if (sleepTimerModeRef.current === 'chapter') {
          stop();
          return;
        }
        if (isChapterModeRef.current) {
          const moved = await onChapterFinished();
          if (moved) {
            await new Promise((resolve) => window.setTimeout(resolve, 350));
            const nextContent = getActiveContent();
            if (nextContent) {
              const segments: TtsSegment[] = extractReadableSegments(
                nextContent.doc,
              );
              if (segments.length > 0) {
                queueRef.current = segments.map((s) => ({
                  text: s.text,
                  element: s.element,
                }));
                setTotalSegments(segments.length);
                indexRef.current = 0;
                void speakAtIndex(0);
                return;
              }
            }
          }
        }
        stop();
        return;
      }

      const item = queue[idx];
      indexRef.current = idx;
      setCurrentIndex(idx);
      setCurrentText(item.text);
      setCurrentWordRange(null);
      setIsActive(true);
      setIsPlaying(true);
      setIsPaused(false);

      await syncElementIntoView(item.element);

      cancelSpeechOnly();
      const myToken = tokenRef.current;

      const utterance = new SpeechSynthesisUtterance(item.text);
      utterance.rate = rateRef.current;
      utterance.pitch = pitchRef.current;

      const availableVoices =
        voices.length > 0 ? voices : window.speechSynthesis.getVoices();
      const chosenVoice = selectBestVoice(
        availableVoices,
        preferredVoiceRef.current,
        bookLangRef.current,
      );
      if (chosenVoice) {
        utterance.voice = chosenVoice;
        utterance.lang = chosenVoice.lang;
      } else if (bookLangRef.current) {
        utterance.lang = bookLangRef.current;
      }

      utterance.onboundary = (event) => {
        if (tokenRef.current !== myToken) return;
        if (event.name && event.name !== 'word') return;
        if (typeof event.charIndex !== 'number') return;

        const len = resolveWordLength(
          item.text,
          event.charIndex,
          event.charLength,
        );
        setCurrentWordRange({
          start: event.charIndex,
          end: event.charIndex + len,
        });

        if (item.element) {
          const active = getActiveContent();
          if (active) {
            const host = active.win as unknown as CssHighlightHost;
            if (host.CSS?.highlights && typeof host.Highlight === 'function') {
              const range = buildWordRangeInElement(
                active.doc,
                item.element,
                item.text,
                event.charIndex,
                len,
              );
              if (range) {
                try {
                  host.CSS.highlights.set(
                    CSS_WORD_HIGHLIGHT_NAME,
                    new host.Highlight(range),
                  );
                } catch {
                  // Ignorar si el rango ya no pertenece al documento activo
                }
              }
            }
          }
        }
      };

      utterance.onend = () => {
        if (tokenRef.current !== myToken) return;
        setCurrentWordRange(null);
        clearWordCssHighlight(activeWindowRef.current);
        void speakAtIndex(idx + 1);
      };

      utterance.onerror = (event) => {
        if (tokenRef.current !== myToken) return;
        if (event.error === 'canceled' || event.error === 'interrupted') {
          return;
        }
        setCurrentWordRange(null);
        void speakAtIndex(idx + 1);
      };

      window.speechSynthesis.speak(utterance);
    },
    [
      cancelSpeechOnly,
      getActiveContent,
      isSupported,
      onChapterFinished,
      stop,
      syncElementIntoView,
      voices,
    ],
  );

  const startFromCurrentView = useCallback(() => {
    if (!isSupported) return;
    const active = getActiveContent();
    if (!active) return;

    const segments = extractReadableSegments(active.doc);
    if (segments.length === 0) return;

    const startIdx = findStartingSegmentIndex(
      segments,
      active.win,
      getStageElement(),
      flowRef.current,
    );

    isChapterModeRef.current = true;
    queueRef.current = segments.map((s) => ({
      text: s.text,
      element: s.element,
    }));
    setTotalSegments(segments.length);
    void speakAtIndex(startIdx);
  }, [getActiveContent, getStageElement, isSupported, speakAtIndex]);

  const startFromCustomSegments = useCallback(
    (rawTexts: string[]) => {
      if (!isSupported) return;
      const sentences = rawTexts.flatMap((t) => splitIntoSentences(t));
      if (sentences.length === 0) return;

      clearElementHighlight();
      isChapterModeRef.current = true;
      queueRef.current = sentences.map((text) => ({ text, element: null }));
      setTotalSegments(sentences.length);
      void speakAtIndex(0);
    },
    [clearElementHighlight, isSupported, speakAtIndex],
  );

  const speakSelection = useCallback(
    (rawText: string) => {
      if (!isSupported) return;
      const sentences = splitIntoSentences(rawText);
      if (sentences.length === 0) return;

      clearElementHighlight();
      isChapterModeRef.current = false;
      queueRef.current = sentences.map((text) => ({ text, element: null }));
      setTotalSegments(sentences.length);
      void speakAtIndex(0);
    },
    [clearElementHighlight, isSupported, speakAtIndex],
  );

  const togglePlayPause = useCallback(() => {
    if (!isSupported) return;
    if (!isActive) {
      startFromCurrentView();
      return;
    }

    if (isPlaying) {
      cancelSpeechOnly();
      setIsPlaying(false);
      setIsPaused(true);
    } else {
      void speakAtIndex(indexRef.current);
    }
  }, [
    cancelSpeechOnly,
    isActive,
    isPlaying,
    isSupported,
    speakAtIndex,
    startFromCurrentView,
  ]);

  const nextSentence = useCallback(() => {
    if (!isActive) return;
    void speakAtIndex(indexRef.current + 1);
  }, [isActive, speakAtIndex]);

  const prevSentence = useCallback(() => {
    if (!isActive) return;
    void speakAtIndex(Math.max(0, indexRef.current - 1));
  }, [isActive, speakAtIndex]);

  const previewVoice = useCallback(
    (voiceURI: string | null) => {
      if (!isSupported) return;
      if (isActive && isPlaying) {
        preferredVoiceRef.current = voiceURI;
        void speakAtIndex(indexRef.current);
        return;
      }
      cancelSpeechOnly();
      const utterance = new SpeechSynthesisUtterance(
        'Hola, así suena esta voz en Folio.',
      );
      utterance.rate = rateRef.current;
      utterance.pitch = pitchRef.current;
      const availableVoices =
        voices.length > 0 ? voices : window.speechSynthesis.getVoices();
      const chosen = selectBestVoice(
        availableVoices,
        voiceURI,
        bookLangRef.current,
      );
      if (chosen) {
        utterance.voice = chosen;
        utterance.lang = chosen.lang;
      }
      window.speechSynthesis.speak(utterance);
    },
    [cancelSpeechOnly, isActive, isPlaying, isSupported, speakAtIndex, voices],
  );

  useEffect(() => {
    if (isActive && isPlaying) {
      void speakAtIndex(indexRef.current);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rate, pitch, preferredVoiceURI]);

  return {
    isSupported,
    voices,
    isActive,
    isPlaying,
    isPaused,
    currentIndex,
    totalSegments,
    currentText,
    currentWordRange,
    sleepTimerMode,
    sleepTimerRemainingSec,
    setSleepTimerMode,
    startFromCurrentView,
    startFromCustomSegments,
    speakSelection,
    togglePlayPause,
    stop,
    nextSentence,
    prevSentence,
    previewVoice,
  };
}
