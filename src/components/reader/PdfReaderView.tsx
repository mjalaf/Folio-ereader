import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  addBookmark,
  deleteBookmark,
  getBookWithFile,
  listBookmarks,
  markBookOpened,
  updateBookProgress,
} from '../../db/repository';
import { useReadingTracker } from '../../hooks/useReadingTracker';
import { useTextToSpeech } from '../../hooks/useTextToSpeech';
import { translateBatch } from '../../lib/dictionary';
import { READER_THEMES } from '../../lib/epubThemes';
import { openPdfDocument } from '../../lib/pdfParser';
import { splitIntoSentences } from '../../lib/ttsEngine';
import type {
  BookRecord,
  BookmarkRecord,
  ReaderSettings,
  SearchResult,
  TocItem,
} from '../../types/epub';
import { AppearancePopover } from './AppearancePopover';
import { FocusRulerOverlay } from './FocusRulerOverlay';
import { ReaderFooter } from './ReaderFooter';
import { ReaderHeader } from './ReaderHeader';
import { SearchDrawer } from './SearchDrawer';
import { SidebarDrawer, type SidebarTab } from './SidebarDrawer';
import { TranslatePopover } from './TranslatePopover';
import { TtsPlayerBar } from './TtsPlayerBar';

interface PdfReaderViewProps {
  bookId: string;
  settings: ReaderSettings;
  isCloudOnly?: boolean;
  isSavedOffline?: boolean;
  isSavingOffline?: boolean;
  onSaveOffline?: () => void;
  onUpdateSettings: (patch: Partial<ReaderSettings>) => void;
  onResetSettings: () => void;
  onBackToLibrary: () => void;
}

function parsePdfPageFromCfi(cfi: string | null, total: number): number {
  if (!cfi) return 1;
  const match = cfi.match(/^pdf:page:(\d+)$/);
  if (!match) return 1;
  const n = Number(match[1]);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(Math.max(1, total), n));
}

async function resolveOutlineItems(
  pdf: PDFDocumentProxy,
  nodes: Awaited<ReturnType<PDFDocumentProxy['getOutline']>> | null,
  prefix = 'pdf-toc',
): Promise<TocItem[]> {
  if (!nodes || nodes.length === 0) return [];
  const items: TocItem[] = [];

  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i];
    let pageNum = 1;
    try {
      let dest = node.dest;
      if (typeof dest === 'string') {
        dest = await pdf.getDestination(dest);
      }
      if (Array.isArray(dest) && dest[0]) {
        const idx = await pdf.getPageIndex(dest[0] as never);
        pageNum = idx + 1;
      }
    } catch {
      pageNum = 1;
    }

    items.push({
      id: `${prefix}-${i}`,
      href: `pdf:page:${pageNum}`,
      label: node.title?.trim() || `Sección ${i + 1}`,
      subitems: node.items?.length
        ? await resolveOutlineItems(pdf, node.items, `${prefix}-${i}`)
        : [],
    });
  }

  return items;
}

export function PdfReaderView({
  bookId,
  settings,
  isCloudOnly = false,
  isSavedOffline = false,
  isSavingOffline = false,
  onSaveOffline,
  onUpdateSettings,
  onResetSettings,
  onBackToLibrary,
}: PdfReaderViewProps) {
  const [bookMeta, setBookMeta] = useState<BookRecord | null>(null);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [zoomScale, setZoomScale] = useState(1.25);
  const [toc, setToc] = useState<TocItem[]>([]);
  const [bookmarks, setBookmarks] = useState<BookmarkRecord[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('toc');
  const [searchOpen, setSearchOpen] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [translateOpen, setTranslateOpen] = useState(false);
  const [translateActive, setTranslateActive] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [translateError, setTranslateError] = useState<string | null>(null);
  const [translateSourceLang, setTranslateSourceLang] = useState('auto');
  const [translatedLines, setTranslatedLines] = useState<string[]>([]);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchTruncated, setSearchTruncated] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchProgress, setSearchProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);

  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const translateAbortRef = useRef<AbortController | null>(null);

  const extractPdfPageText = useCallback(
    async (pageNum: number): Promise<string> => {
      if (!pdfDoc) return '';
      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();
      return textContent.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
    },
    [pdfDoc],
  );

  const handleTtsPageFinished = useCallback(async () => {
    if (!pdfDoc || currentPage >= numPages) return false;
    const nextPage = currentPage + 1;
    setCurrentPage(nextPage);
    return true;
  }, [currentPage, numPages, pdfDoc]);

  const tts = useTextToSpeech({
    getActiveContent: () => null,
    getStageElement: () => containerRef.current,
    flow: 'paginated',
    bookLanguage: bookMeta?.language,
    rate: settings.ttsRate,
    pitch: settings.ttsPitch,
    preferredVoiceURI: settings.ttsVoiceURI,
    onNeedNextPage: () => {},
    onChapterFinished: handleTtsPageFinished,
  });

  useReadingTracker(bookId, tts.isPlaying);

  // Cargar PDF desde IndexedDB
  useEffect(() => {
    let cancelled = false;
    let activePdf: PDFDocumentProxy | null = null;

    setIsLoading(true);
    setLoadError(null);
    setPdfDoc(null);

    const init = async () => {
      try {
        const [data, initialBookmarks] = await Promise.all([
          getBookWithFile(bookId),
          listBookmarks(bookId),
        ]);
        if (cancelled) return;
        if (!data) {
          setLoadError('No se encontró este documento PDF en tu biblioteca.');
          setIsLoading(false);
          return;
        }

        const pdf = await openPdfDocument(data.file.data);
        if (cancelled) {
          await pdf.loadingTask.destroy().catch(() => {});
          return;
        }
        activePdf = pdf;

        const outline = await pdf.getOutline().catch(() => null);
        const mappedToc = await resolveOutlineItems(pdf, outline);
        if (cancelled) return;

        setBookMeta(data.book);
        setBookmarks(initialBookmarks);
        setPdfDoc(pdf);
        setNumPages(pdf.numPages);
        setToc(mappedToc);
        setCurrentPage(parsePdfPageFromCfi(data.book.lastCfi, pdf.numPages));
        setIsLoading(false);
        void markBookOpened(bookId);
      } catch {
        if (!cancelled) {
          setLoadError('No se pudo abrir el archivo PDF.');
          setIsLoading(false);
        }
      }
    };

    void init();

    return () => {
      cancelled = true;
      searchAbortRef.current?.abort();
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // Ignorar
        }
      }
      if (activePdf) {
        void activePdf.loadingTask.destroy().catch(() => {});
      }
    };
  }, [bookId]);

  // Renderizar página actual en canvas HiDPI
  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;
    let cancelled = false;

    const renderPage = async () => {
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // Ignorar
        }
      }

      const page = await pdfDoc.getPage(currentPage);
      if (cancelled || !canvasRef.current) return;

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const viewport = page.getViewport({ scale: zoomScale });
      const canvas = canvasRef.current;
      canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
      canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const renderViewport = page.getViewport({ scale: zoomScale * dpr });
      const task = page.render({ canvas, viewport: renderViewport });
      renderTaskRef.current = task;

      try {
        await task.promise;
      } catch (err) {
        if (
          err &&
          typeof err === 'object' &&
          'name' in err &&
          err.name === 'RenderingCancelledException'
        ) {
          return;
        }
      }
    };

    void renderPage();
    return () => {
      cancelled = true;
    };
  }, [currentPage, pdfDoc, zoomScale]);

  // Guardar progreso
  useEffect(() => {
    if (numPages <= 0) return;
    const progress = numPages <= 1 ? 1 : (currentPage - 1) / (numPages - 1);
    const timer = window.setTimeout(() => {
      void updateBookProgress(bookId, {
        lastCfi: `pdf:page:${currentPage}`,
        progress,
        currentChapter: `Página ${currentPage} de ${numPages}`,
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [bookId, currentPage, numPages]);

  // Atajos de teclado
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setSearchOpen(true);
        return;
      }
      if (e.key === 'Escape') {
        setAppearanceOpen(false);
        setTranslateOpen(false);
        setSearchOpen(false);
        setSidebarOpen(false);
        setChromeVisible(true);
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        setCurrentPage((p) => Math.min(numPages, p + 1));
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        setCurrentPage((p) => Math.max(1, p - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [numPages]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const currentCfi = `pdf:page:${currentPage}`;
  const activeBookmarks = useMemo(
    () => bookmarks.filter((b) => b.cfi === currentCfi),
    [bookmarks, currentCfi],
  );

  const handleToggleBookmark = async () => {
    if (activeBookmarks.length > 0) {
      await Promise.all(activeBookmarks.map((b) => deleteBookmark(b.id)));
      setBookmarks((prev) => prev.filter((b) => b.cfi !== currentCfi));
      return;
    }
    const text = await extractPdfPageText(currentPage).catch(() => '');
    const created = await addBookmark({
      bookId,
      cfi: currentCfi,
      chapterTitle: `Página ${currentPage}`,
      excerpt: text.slice(0, 140),
      progress: numPages <= 1 ? 1 : (currentPage - 1) / (numPages - 1),
    });
    setBookmarks((prev) => [created, ...prev]);
  };

  const handleRunSearch = async (query: string) => {
    if (!pdfDoc || !query.trim()) {
      setSearchResults([]);
      setHasSearched(false);
      return;
    }
    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    setIsSearching(true);
    setHasSearched(true);
    setSearchTruncated(false);
    setSearchProgress({ current: 0, total: numPages });

    const needle = query.trim().toLowerCase();
    const results: SearchResult[] = [];
    let truncated = false;

    try {
      for (let p = 1; p <= numPages; p += 1) {
        if (controller.signal.aborted) break;
        setSearchProgress({ current: p, total: numPages });
        const text = await extractPdfPageText(p);
        const lower = text.toLowerCase();
        const idx = lower.indexOf(needle);
        if (idx !== -1) {
          const start = Math.max(0, idx - 45);
          const end = Math.min(text.length, idx + needle.length + 75);
          results.push({
            id: `pdf-${p}-${idx}`,
            cfi: `pdf:page:${p}`,
            excerpt: `${start > 0 ? '...' : ''}${text.slice(start, end)}${end < text.length ? '...' : ''}`,
            chapterTitle: `Página ${p}`,
          });
          if (results.length >= 150) {
            truncated = true;
            break;
          }
        }
      }
      if (!controller.signal.aborted) {
        setSearchResults(results);
        setSearchTruncated(truncated);
      }
    } finally {
      if (!controller.signal.aborted) {
        setIsSearching(false);
        setSearchProgress(null);
      }
    }
  };

  const handleStartPdfTts = async () => {
    if (tts.isActive) {
      tts.stop();
      return;
    }
    const text = await extractPdfPageText(currentPage);
    if (text) {
      tts.startFromCustomSegments([text]);
    }
  };

  const runPdfPageTranslation = useCallback(
    async (opts?: { sourceLang?: string; targetLang?: string }) => {
      if (!pdfDoc) return;
      translateAbortRef.current?.abort();
      const controller = new AbortController();
      translateAbortRef.current = controller;

      setTranslateActive(true);
      setIsTranslating(true);
      setTranslateError(null);

      try {
        const rawText = await extractPdfPageText(currentPage);
        if (controller.signal.aborted) return;
        const segments = splitIntoSentences(rawText);
        if (segments.length === 0) {
          setTranslatedLines(['(Esta página no contiene texto seleccionable para traducir.)']);
          return;
        }
        const src =
          opts?.sourceLang ??
          (translateSourceLang !== 'auto'
            ? translateSourceLang
            : bookMeta?.language);
        const tgt = opts?.targetLang ?? settings.translateTargetLang;
        const result = await translateBatch(
          segments,
          src,
          tgt,
          controller.signal,
        );
        if (!controller.signal.aborted) {
          setTranslatedLines(result.filter(Boolean));
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setTranslateError(
            err instanceof Error
              ? err.message
              : 'No se pudo traducir la página del PDF.',
          );
          setTranslateActive(false);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsTranslating(false);
        }
      }
    },
    [
      bookMeta?.language,
      currentPage,
      extractPdfPageText,
      pdfDoc,
      settings.translateTargetLang,
      translateSourceLang,
    ],
  );

  useEffect(() => {
    if (translateActive && settings.pageTranslateAuto && pdfDoc) {
      void runPdfPageTranslation();
    }
    return () => {
      translateAbortRef.current?.abort();
    };
  }, [currentPage, pdfDoc, runPdfPageTranslation, settings.pageTranslateAuto, translateActive]);

  const themePalette = READER_THEMES[settings.theme];
  const canvasFilter =
    settings.theme === 'sepia'
      ? 'sepia(0.32) contrast(0.96) brightness(0.97)'
      : settings.theme === 'dark' || settings.theme === 'night'
        ? 'invert(0.88) hue-rotate(180deg)'
        : 'none';

  const progress = numPages <= 1 ? 1 : (currentPage - 1) / (numPages - 1);

  return (
    <div
      ref={rootRef}
      data-reader-theme={settings.theme}
      className="relative flex h-screen w-screen flex-col overflow-hidden select-none"
      style={{
        backgroundColor: themePalette.bg,
        color: themePalette.text,
      }}
    >
      <ReaderHeader
        bookTitle={bookMeta?.title ?? 'Cargando PDF...'}
        chapterTitle={
          numPages > 0 ? `Página ${currentPage} de ${numPages}` : null
        }
        chromeVisible={chromeVisible}
        sidebarOpen={sidebarOpen}
        searchOpen={searchOpen}
        appearanceOpen={appearanceOpen}
        translateOpen={translateOpen}
        translateActive={translateActive}
        isTranslating={isTranslating}
        translateLangCode={settings.translateTargetLang}
        ttsActive={tts.isActive}
        ttsSupported={tts.isSupported}
        isCurrentBookmarked={activeBookmarks.length > 0}
        isFullscreen={isFullscreen}
        isCloudOnly={isCloudOnly}
        isSavedOffline={isSavedOffline}
        isSavingOffline={isSavingOffline}
        onSaveOffline={onSaveOffline}
        onBack={() => {
          tts.stop();
          if (document.fullscreenElement) {
            void document.exitFullscreen?.().catch(() => {});
          }
          onBackToLibrary();
        }}
        onToggleSidebar={() => {
          setSearchOpen(false);
          setAppearanceOpen(false);
          setTranslateOpen(false);
          setSidebarOpen((p) => !p);
        }}
        onToggleBookmark={() => void handleToggleBookmark()}
        onToggleSearch={() => {
          setSidebarOpen(false);
          setAppearanceOpen(false);
          setTranslateOpen(false);
          setSearchOpen((p) => !p);
        }}
        onToggleTranslate={() => {
          setSidebarOpen(false);
          setSearchOpen(false);
          setAppearanceOpen(false);
          setTranslateOpen((p) => !p);
        }}
        onToggleTts={() => void handleStartPdfTts()}
        onToggleAppearance={() => {
          setSidebarOpen(false);
          setSearchOpen(false);
          setTranslateOpen(false);
          setAppearanceOpen((p) => !p);
        }}
        onToggleFullscreen={() => {
          const el = rootRef.current ?? document.documentElement;
          if (!document.fullscreenElement) {
            void el.requestFullscreen?.().catch(() => {});
          } else {
            void document.exitFullscreen?.().catch(() => {});
          }
        }}
      />

      {/* Controles de zoom flotantes */}
      {!isLoading && !loadError && chromeVisible && (
        <div
          className="fixed top-16 right-4 z-20 flex items-center gap-1 rounded-full border px-2 py-1 shadow-md backdrop-blur-md"
          style={{
            backgroundColor: 'var(--reader-surface)',
            borderColor: 'var(--reader-border)',
          }}
        >
          <button
            type="button"
            onClick={() =>
              setZoomScale((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))
            }
            title="Alejar PDF"
            className="rounded-full p-1 hover:bg-black/5 dark:hover:bg-white/10"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-11 text-center text-[11px] font-semibold tabular-nums">
            {Math.round(zoomScale * 100)}%
          </span>
          <button
            type="button"
            onClick={() =>
              setZoomScale((z) => Math.min(2.5, +(z + 0.15).toFixed(2)))
            }
            title="Acercar PDF"
            className="rounded-full p-1 hover:bg-black/5 dark:hover:bg-white/10"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Escenario PDF */}
      <main
        ref={containerRef}
        onClick={() => {
          setAppearanceOpen(false);
          setTranslateOpen(false);
          setChromeVisible((p) => !p);
        }}
        className="folio-scroll relative flex flex-1 items-start justify-center overflow-auto pt-16 pb-16"
      >
        {isLoading ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 self-center">
            <Loader2
              className="h-7 w-7 animate-spin"
              style={{ color: 'var(--reader-accent)' }}
            />
            <p className="text-xs opacity-75">Cargando PDF...</p>
          </div>
        ) : loadError ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 self-center text-center">
            <p className="text-sm">{loadError}</p>
            <button
              type="button"
              onClick={onBackToLibrary}
              className="rounded-xl px-4 py-2 text-xs font-semibold text-white"
              style={{ backgroundColor: 'var(--reader-accent)' }}
            >
              Volver a biblioteca
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setCurrentPage((p) => Math.max(1, p - 1));
              }}
              disabled={currentPage <= 1}
              aria-label="Página anterior"
              className="fixed top-1/2 left-2 z-20 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border opacity-35 shadow-sm backdrop-blur-sm hover:opacity-100 disabled:opacity-0 sm:flex"
              style={{
                backgroundColor: 'var(--reader-surface)',
                borderColor: 'var(--reader-border)',
              }}
            >
              <ChevronLeft className="h-4.5 w-4.5" />
            </button>

            <div className="mx-auto px-4 py-2">
              <canvas
                ref={canvasRef}
                className="rounded shadow-lg"
                style={{ filter: canvasFilter }}
              />
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setCurrentPage((p) => Math.min(numPages, p + 1));
              }}
              disabled={currentPage >= numPages}
              aria-label="Página siguiente"
              className="fixed top-1/2 right-2 z-20 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border opacity-35 shadow-sm backdrop-blur-sm hover:opacity-100 disabled:opacity-0 sm:flex"
              style={{
                backgroundColor: 'var(--reader-surface)',
                borderColor: 'var(--reader-border)',
              }}
            >
              <ChevronRight className="h-4.5 w-4.5" />
            </button>
          </>
        )}
      </main>

      <TtsPlayerBar
        visible={tts.isActive}
        isPlaying={tts.isPlaying}
        currentText={tts.currentText}
        currentWordRange={tts.currentWordRange}
        currentIndex={tts.currentIndex}
        totalSegments={tts.totalSegments}
        rate={settings.ttsRate}
        pitch={settings.ttsPitch}
        voices={tts.voices}
        selectedVoiceURI={settings.ttsVoiceURI}
        sleepTimerMode={tts.sleepTimerMode}
        sleepTimerRemainingSec={tts.sleepTimerRemainingSec}
        onTogglePlayPause={tts.togglePlayPause}
        onPrev={tts.prevSentence}
        onNext={tts.nextSentence}
        onRateChange={(ttsRate) => onUpdateSettings({ ttsRate })}
        onPitchChange={(ttsPitch) => onUpdateSettings({ ttsPitch })}
        onVoiceChange={(ttsVoiceURI) => onUpdateSettings({ ttsVoiceURI })}
        onPreviewVoice={tts.previewVoice}
        onSleepTimerChange={tts.setSleepTimerMode}
        onStop={tts.stop}
      />

      <ReaderFooter
        chromeVisible={chromeVisible}
        progress={progress}
        hasLocations={numPages > 0}
        flow="paginated"
        displayedPage={currentPage}
        displayedTotal={numPages}
        chapterTitle={`Página ${currentPage}`}
        atStart={currentPage <= 1}
        atEnd={currentPage >= numPages}
        onSeekProgress={(pct) => {
          const target = Math.max(
            1,
            Math.min(numPages, Math.round(pct * (numPages - 1)) + 1),
          );
          setCurrentPage(target);
        }}
        onPrevChapter={() => setCurrentPage((p) => Math.max(1, p - 1))}
        onNextChapter={() => setCurrentPage((p) => Math.min(numPages, p + 1))}
      />

      <AppearancePopover
        open={appearanceOpen}
        settings={settings}
        onUpdate={onUpdateSettings}
        onReset={onResetSettings}
        onClose={() => setAppearanceOpen(false)}
      />

      <TranslatePopover
        open={translateOpen}
        isActive={translateActive}
        isTranslating={isTranslating}
        progress={null}
        error={translateError}
        sourceLang={translateSourceLang}
        targetLang={settings.translateTargetLang}
        mode={settings.pageTranslateMode}
        autoTranslate={settings.pageTranslateAuto}
        showModeOption={false}
        onChangeSourceLang={(nextSrc) => {
          setTranslateSourceLang(nextSrc);
          if (translateActive) {
            void runPdfPageTranslation({ sourceLang: nextSrc });
          }
        }}
        onChangeTargetLang={(translateTargetLang) => {
          onUpdateSettings({ translateTargetLang });
          if (translateActive) {
            void runPdfPageTranslation({ targetLang: translateTargetLang });
          }
        }}
        onChangeMode={(pageTranslateMode) =>
          onUpdateSettings({ pageTranslateMode })
        }
        onChangeAutoTranslate={(pageTranslateAuto) =>
          onUpdateSettings({ pageTranslateAuto })
        }
        onTranslateNow={() => void runPdfPageTranslation()}
        onRestoreOriginal={() => {
          translateAbortRef.current?.abort();
          setTranslateActive(false);
          setIsTranslating(false);
          setTranslatedLines([]);
          setTranslateError(null);
        }}
        onClose={() => setTranslateOpen(false)}
      />

      {translateActive && translatedLines.length > 0 && (
        <aside
          aria-label="Traducción de la página PDF"
          className="folio-pop-in folio-scroll fixed right-4 bottom-18 z-25 max-h-64 w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl border p-4 shadow-2xl backdrop-blur-xl"
          style={{
            backgroundColor: 'var(--reader-surface-elevated)',
            borderColor: 'var(--reader-border)',
            color: 'var(--reader-text)',
          }}
        >
          <div className="mb-2 flex items-center justify-between text-xs font-semibold">
            <span>Traducción · Página {currentPage}</span>
            <button
              type="button"
              onClick={() => {
                setTranslateActive(false);
                setTranslatedLines([]);
              }}
              className="text-[11px] font-medium hover:underline"
              style={{ color: 'var(--reader-accent)' }}
            >
              Cerrar
            </button>
          </div>
          <div className="space-y-2 text-xs leading-relaxed">
            {translatedLines.map((line, i) => (
              <p key={i}>{line}</p>
            ))}
          </div>
        </aside>
      )}

      <SidebarDrawer
        open={sidebarOpen}
        activeTab={sidebarTab}
        toc={toc}
        activeChapterHref={currentCfi}
        bookmarks={bookmarks}
        highlights={[]}
        onChangeTab={setSidebarTab}
        onClose={() => setSidebarOpen(false)}
        onSelectToc={(href) => setCurrentPage(parsePdfPageFromCfi(href, numPages))}
        onSelectBookmark={(cfi) =>
          setCurrentPage(parsePdfPageFromCfi(cfi, numPages))
        }
        onDeleteBookmark={(id) =>
          void deleteBookmark(id).then(() =>
            setBookmarks((prev) => prev.filter((b) => b.id !== id)),
          )
        }
        onSelectHighlight={() => {}}
        onUpdateHighlightNote={async () => {}}
        onDeleteHighlight={() => {}}
        onExportNotes={() => {}}
      />

      <SearchDrawer
        open={searchOpen}
        query={searchQuery}
        results={searchResults}
        isSearching={isSearching}
        truncated={searchTruncated}
        hasSearched={hasSearched}
        progress={searchProgress}
        onQueryChange={setSearchQuery}
        onSearch={(q) => void handleRunSearch(q)}
        onSelectResult={(cfi) =>
          setCurrentPage(parsePdfPageFromCfi(cfi, numPages))
        }
        onClose={() => setSearchOpen(false)}
      />

      <FocusRulerOverlay enabled={settings.focusRuler} theme={settings.theme} />
    </div>
  );
}
