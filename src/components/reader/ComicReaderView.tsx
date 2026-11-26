import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowLeftRight,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Columns2,
  Loader2,
  Maximize2,
  Minimize2,
  ScrollText,
  Square,
  Trash2,
  X,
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
import { loadCbzEntries, type CbzPageEntry } from '../../lib/cbzParser';
import { READER_THEMES } from '../../lib/epubThemes';
import { formatRelativeDate } from '../../lib/formatters';
import { useI18n } from '../../lib/i18n';
import type {
  BookRecord,
  BookmarkRecord,
  LightboxImageState,
  ReaderSettings,
} from '../../types/epub';
import { ImageLightbox } from './ImageLightbox';

type ComicLayoutMode = 'single' | 'double' | 'webtoon';
type ComicDirection = 'ltr' | 'rtl';

interface ComicReaderViewProps {
  bookId: string;
  settings: ReaderSettings;
  isCloudOnly?: boolean;
  isSavedOffline?: boolean;
  isSavingOffline?: boolean;
  onSaveOffline?: () => void;
  onUpdateSettings: (patch: Partial<ReaderSettings>) => void;
  onBackToLibrary: () => void;
}

function parsePageFromCfi(cfi: string | null, total: number): number {
  if (!cfi) return 0;
  const match = cfi.match(/^cbz:page:(\d+)$/);
  if (!match) return 0;
  const idx = Number(match[1]);
  if (!Number.isFinite(idx)) return 0;
  return Math.max(0, Math.min(Math.max(0, total - 1), idx));
}

export function ComicReaderView({
  bookId,
  settings,
  isCloudOnly = false,
  isSavedOffline = false,
  isSavingOffline = false,
  onSaveOffline,
  onBackToLibrary,
}: ComicReaderViewProps) {
  const { t } = useI18n();
  const [bookMeta, setBookMeta] = useState<BookRecord | null>(null);
  const [pages, setPages] = useState<CbzPageEntry[]>([]);
  const [pageUrls, setPageUrls] = useState<Record<number, string>>({});
  const [currentPage, setCurrentPage] = useState(0);
  const [layoutMode, setLayoutMode] = useState<ComicLayoutMode>('single');
  const [direction, setDirection] = useState<ComicDirection>('ltr');
  const [bookmarks, setBookmarks] = useState<BookmarkRecord[]>([]);
  const [bookmarksOpen, setBookmarksOpen] = useState(false);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<LightboxImageState | null>(null);

  const rootRef = useRef<HTMLDivElement>(null);
  const urlCacheRef = useRef<Map<number, string>>(new Map());
  const loadingSetRef = useRef<Set<number>>(new Set());

  useReadingTracker(bookId, false);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError(null);

    const init = async () => {
      try {
        const [data, initialBookmarks] = await Promise.all([
          getBookWithFile(bookId),
          listBookmarks(bookId),
        ]);
        if (cancelled) return;
        if (!data) {
          setError('No se encontró este cómic en tu biblioteca local.');
          setIsLoading(false);
          return;
        }

        const entries = await loadCbzEntries(data.file.data);
        if (cancelled) return;

        setBookMeta(data.book);
        setBookmarks(initialBookmarks);
        setPages(entries);
        setCurrentPage(parsePageFromCfi(data.book.lastCfi, entries.length));
        setIsLoading(false);
        void markBookOpened(bookId);
      } catch {
        if (!cancelled) {
          setError('No se pudo abrir el archivo CBZ.');
          setIsLoading(false);
        }
      }
    };

    void init();

    return () => {
      cancelled = true;
      for (const url of urlCacheRef.current.values()) {
        URL.revokeObjectURL(url);
      }
      urlCacheRef.current.clear();
      loadingSetRef.current.clear();
    };
  }, [bookId]);

  // Carga perezosa de páginas cercanas
  useEffect(() => {
    if (pages.length === 0) return;

    const indicesToLoad =
      layoutMode === 'webtoon'
        ? pages.map((p) => p.index)
        : [currentPage - 1, currentPage, currentPage + 1, currentPage + 2].filter(
            (i) => i >= 0 && i < pages.length,
          );

    for (const idx of indicesToLoad) {
      if (urlCacheRef.current.has(idx) || loadingSetRef.current.has(idx)) continue;
      loadingSetRef.current.add(idx);
      void pages[idx]
        .loadBlob()
        .then((blob) => {
          const url = URL.createObjectURL(blob);
          urlCacheRef.current.set(idx, url);
          setPageUrls((prev) => ({ ...prev, [idx]: url }));
        })
        .catch(() => {})
        .finally(() => {
          loadingSetRef.current.delete(idx);
        });
    }
  }, [currentPage, layoutMode, pages]);

  // Guardar progreso al cambiar página
  useEffect(() => {
    if (pages.length === 0) return;
    const progress =
      pages.length <= 1 ? 1 : currentPage / (pages.length - 1);
    const timer = window.setTimeout(() => {
      void updateBookProgress(bookId, {
        lastCfi: `cbz:page:${currentPage}`,
        progress,
        currentChapter: `Página ${currentPage + 1} de ${pages.length}`,
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [bookId, currentPage, pages.length]);

  const step = layoutMode === 'double' ? 2 : 1;

  const goForward = useCallback(() => {
    setCurrentPage((p) => Math.min(pages.length - 1, p + step));
  }, [pages.length, step]);

  const goBackward = useCallback(() => {
    setCurrentPage((p) => Math.max(0, p - step));
  }, [step]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (lightbox) return;
      if (e.key === 'Escape') {
        setBookmarksOpen(false);
        setChromeVisible(true);
        return;
      }
      if (layoutMode === 'webtoon') return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        if (direction === 'rtl') goBackward();
        else goForward();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        if (direction === 'rtl') goForward();
        else goBackward();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [direction, goBackward, goForward, layoutMode, lightbox]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const currentCfi = `cbz:page:${currentPage}`;
  const activeBookmark = useMemo(
    () => bookmarks.find((b) => b.cfi === currentCfi),
    [bookmarks, currentCfi],
  );

  const toggleBookmark = async () => {
    if (activeBookmark) {
      await deleteBookmark(activeBookmark.id);
      setBookmarks((prev) => prev.filter((b) => b.id !== activeBookmark.id));
      return;
    }
    const created = await addBookmark({
      bookId,
      cfi: currentCfi,
      chapterTitle: `Página ${currentPage + 1}`,
      excerpt: pages[currentPage]?.name ?? '',
      progress: pages.length <= 1 ? 1 : currentPage / (pages.length - 1),
    });
    setBookmarks((prev) => [created, ...prev]);
  };

  const themePalette = READER_THEMES[settings.theme];
  const visiblePageIndices = useMemo(() => {
    if (layoutMode === 'double' && currentPage + 1 < pages.length) {
      return direction === 'rtl'
        ? [currentPage + 1, currentPage]
        : [currentPage, currentPage + 1];
    }
    return [currentPage];
  }, [currentPage, direction, layoutMode, pages.length]);

  const progressPct =
    pages.length <= 1
      ? 100
      : Math.round((currentPage / (pages.length - 1)) * 100);

  return (
    <div
      ref={rootRef}
      data-reader-theme={settings.theme}
      className="relative flex h-screen w-screen flex-col overflow-hidden select-none"
      style={{
        backgroundColor:
          settings.theme === 'light' ? '#18181b' : themePalette.bg,
        color: '#f4f4f5',
      }}
    >
      {/* Cabecera */}
      <header
        className={`fixed inset-x-0 top-0 z-30 border-b backdrop-blur-md transition-all duration-200 ${
          chromeVisible
            ? 'translate-y-0 opacity-100'
            : 'pointer-events-none -translate-y-full opacity-0'
        }`}
        style={{
          backgroundColor: 'var(--reader-surface)',
          borderColor: 'var(--reader-border)',
          color: 'var(--reader-text)',
        }}
      >
        <div className="mx-auto flex h-13 max-w-7xl items-center justify-between gap-2 px-3 sm:px-6">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                if (document.fullscreenElement) {
                  void document.exitFullscreen?.().catch(() => {});
                }
                onBackToLibrary();
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Biblioteca</span>
            </button>

            <button
              type="button"
              onClick={() => setBookmarksOpen((p) => !p)}
              title="Marcadores del cómic"
              className="flex h-9 items-center gap-1 rounded-xl px-2 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10"
            >
              <Bookmark className="h-4 w-4" />
              <span className="hidden sm:inline">
                Marcadores ({bookmarks.length})
              </span>
            </button>
          </div>

          <div className="min-w-0 flex-1 text-center">
            <p className="inline-flex max-w-full items-center justify-center gap-1.5 truncate text-xs font-semibold sm:text-sm">
              {isCloudOnly && (
                <span
                  title={t('cloud.readingFromCloudHint')}
                  className="inline-flex shrink-0 items-center"
                >
                  <Cloud className="h-3.5 w-3.5 text-sky-500" />
                </span>
              )}
              <span className="truncate">{bookMeta?.title ?? 'Cargando...'}</span>
            </p>
            {pages.length > 0 && (
              <p
                className="text-[11px]"
                style={{ color: 'var(--reader-text-muted)' }}
              >
                Página {currentPage + 1} de {pages.length}
              </p>
            )}
          </div>

          <div className="flex items-center gap-1">
            {isCloudOnly && onSaveOffline && (
              <button
                type="button"
                disabled={isSavingOffline || isSavedOffline}
                onClick={onSaveOffline}
                title={
                  isSavedOffline
                    ? t('cloud.savedOffline')
                    : t('cloud.downloadOnly')
                }
                aria-label={
                  isSavedOffline
                    ? t('cloud.savedOffline')
                    : t('cloud.saveOffline')
                }
                className="inline-flex h-9 items-center gap-1 rounded-xl px-2 text-xs font-medium hover:bg-black/5 disabled:opacity-75 dark:hover:bg-white/10"
              >
                {isSavingOffline ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span className="hidden md:inline">
                      {t('cloud.savingOffline')}
                    </span>
                  </>
                ) : isSavedOffline ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-500" />
                    <span className="hidden md:inline text-emerald-600 dark:text-emerald-400">
                      {t('cloud.savedOffline')}
                    </span>
                  </>
                ) : (
                  <>
                    <ArrowDownToLine className="h-4 w-4 text-sky-500" />
                    <span className="hidden md:inline">
                      {t('cloud.saveOffline')}
                    </span>
                  </>
                )}
              </button>
            )}
            <div
              className="hidden items-center gap-0.5 rounded-xl p-0.5 sm:flex"
              style={{ backgroundColor: 'var(--reader-pill)' }}
            >
              {(
                [
                  { id: 'single', label: '1 pág.', icon: Square },
                  { id: 'double', label: '2 págs.', icon: Columns2 },
                  { id: 'webtoon', label: 'Vertical', icon: ScrollText },
                ] as const
              ).map((m) => {
                const Icon = m.icon;
                const active = layoutMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setLayoutMode(m.id)}
                    title={m.label}
                    className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium ${
                      active ? 'shadow-xs' : 'opacity-65 hover:opacity-100'
                    }`}
                    style={{
                      backgroundColor: active
                        ? 'var(--reader-surface-elevated)'
                        : 'transparent',
                    }}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span className="hidden md:inline">{m.label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() =>
                setDirection((d) => (d === 'ltr' ? 'rtl' : 'ltr'))
              }
              title={
                direction === 'rtl'
                  ? 'Lectura Manga (Derecha a Izquierda)'
                  : 'Lectura Occidental (Izquierda a Derecha)'
              }
              className="inline-flex h-9 items-center gap-1 rounded-xl px-2 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {direction === 'rtl' ? 'Manga' : 'Normal'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void toggleBookmark()}
              title="Alternar marcador"
              className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                activeBookmark
                  ? 'text-amber-500'
                  : 'hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              <Bookmark
                className="h-4.5 w-4.5"
                fill={activeBookmark ? 'currentColor' : 'none'}
              />
            </button>

            <button
              type="button"
              onClick={() => {
                const el = rootRef.current ?? document.documentElement;
                if (!document.fullscreenElement) {
                  void el.requestFullscreen?.().catch(() => {});
                } else {
                  void document.exitFullscreen?.().catch(() => {});
                }
              }}
              className="hidden h-9 w-9 items-center justify-center rounded-xl hover:bg-black/5 sm:flex dark:hover:bg-white/10"
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Visor */}
      <main
        onClick={() => setChromeVisible((p) => !p)}
        className="folio-scroll relative flex flex-1 items-center justify-center overflow-y-auto pt-13 pb-14"
      >
        {isLoading ? (
          <div className="flex flex-col items-center gap-3">
            <Loader2 className="h-7 w-7 animate-spin text-amber-500" />
            <p className="text-xs opacity-75">Abriendo cómic...</p>
          </div>
        ) : error ? (
          <div className="flex flex-col items-center gap-3 text-center">
            <p className="text-sm">{error}</p>
            <button
              type="button"
              onClick={onBackToLibrary}
              className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white"
            >
              Volver a biblioteca
            </button>
          </div>
        ) : layoutMode === 'webtoon' ? (
          <div className="mx-auto flex w-full max-w-3xl flex-col items-center gap-1 py-4">
            {pages.map((p) => (
              <div key={p.index} className="w-full text-center">
                {pageUrls[p.index] ? (
                  <img
                    src={pageUrls[p.index]}
                    alt={`Página ${p.index + 1}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setLightbox({
                        src: pageUrls[p.index],
                        alt: `Página ${p.index + 1}`,
                      });
                    }}
                    className="mx-auto w-full cursor-zoom-in object-contain"
                  />
                ) : (
                  <div className="flex h-64 items-center justify-center bg-black/20 text-xs opacity-60">
                    Cargando página {p.index + 1}...
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="relative flex h-full w-full items-center justify-center px-4 sm:px-14">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (direction === 'rtl') goForward();
                else goBackward();
              }}
              aria-label="Página izquierda"
              className="absolute inset-y-4 left-1 z-10 hidden w-12 items-center justify-center rounded-xl opacity-35 hover:opacity-100 sm:flex"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white">
                <ChevronLeft className="h-5 w-5" />
              </span>
            </button>

            <div className="flex h-full max-h-full w-full items-center justify-center gap-2 py-2">
              {visiblePageIndices.map((idx) =>
                pageUrls[idx] ? (
                  <img
                    key={idx}
                    src={pageUrls[idx]}
                    alt={`Página ${idx + 1}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setLightbox({
                        src: pageUrls[idx],
                        alt: `Página ${idx + 1}`,
                      });
                    }}
                    className={`max-h-[calc(100vh-8rem)] cursor-zoom-in rounded object-contain shadow-2xl ${
                      layoutMode === 'double' ? 'max-w-[48%]' : 'max-w-full'
                    }`}
                  />
                ) : (
                  <div
                    key={idx}
                    className="flex h-64 w-48 items-center justify-center rounded bg-black/25 text-xs"
                  >
                    <Loader2 className="h-5 w-5 animate-spin text-amber-500" />
                  </div>
                ),
              )}
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (direction === 'rtl') goBackward();
                else goForward();
              }}
              aria-label="Página derecha"
              className="absolute inset-y-4 right-1 z-10 hidden w-12 items-center justify-center rounded-xl opacity-35 hover:opacity-100 sm:flex"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white">
                <ChevronRight className="h-5 w-5" />
              </span>
            </button>
          </div>
        )}
      </main>

      {/* Pie */}
      <footer
        className={`fixed inset-x-0 bottom-0 z-30 border-t backdrop-blur-md transition-all duration-200 ${
          chromeVisible
            ? 'translate-y-0 opacity-100'
            : 'pointer-events-none translate-y-full opacity-0'
        }`}
        style={{
          backgroundColor: 'var(--reader-surface)',
          borderColor: 'var(--reader-border)',
          color: 'var(--reader-text)',
        }}
      >
        <div className="mx-auto flex max-w-4xl items-center gap-3 px-4 py-2.5">
          <button
            type="button"
            onClick={goBackward}
            disabled={currentPage <= 0}
            className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/10"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <div className="flex flex-1 flex-col gap-1">
            <input
              type="range"
              min={0}
              max={Math.max(0, pages.length - 1)}
              value={currentPage}
              onChange={(e) => setCurrentPage(Number(e.target.value))}
              className="folio-range w-full"
            />
            <div
              className="flex justify-between text-[11px]"
              style={{ color: 'var(--reader-text-muted)' }}
            >
              <span>
                Página {currentPage + 1} de {pages.length}
              </span>
              <span className="tabular-nums">{progressPct}%</span>
            </div>
          </div>

          <button
            type="button"
            onClick={goForward}
            disabled={currentPage >= pages.length - 1}
            className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/10"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </footer>

      {/* Cajón de marcadores */}
      {bookmarksOpen && (
        <div className="fixed inset-0 z-40 flex">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setBookmarksOpen(false)}
          />
          <aside
            className="relative z-10 flex h-full w-80 flex-col border-r p-4 shadow-2xl"
            style={{
              backgroundColor: 'var(--reader-surface-elevated)',
              borderColor: 'var(--reader-border)',
              color: 'var(--reader-text)',
            }}
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase">Marcadores</h2>
              <button
                type="button"
                onClick={() => setBookmarksOpen(false)}
                className="rounded-lg p-1 hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="folio-scroll flex-1 space-y-2 overflow-y-auto">
              {bookmarks.length === 0 ? (
                <p className="py-10 text-center text-xs opacity-60">
                  Sin marcadores guardados.
                </p>
              ) : (
                bookmarks.map((bm) => (
                  <div
                    key={bm.id}
                    className="flex items-center justify-between rounded-xl border p-2.5 text-xs"
                    style={{ borderColor: 'var(--reader-border)' }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setCurrentPage(parsePageFromCfi(bm.cfi, pages.length));
                        setBookmarksOpen(false);
                      }}
                      className="text-left"
                    >
                      <p className="font-semibold">{bm.chapterTitle}</p>
                      <p className="text-[10px] opacity-65">
                        {formatRelativeDate(bm.createdAt)}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void deleteBookmark(bm.id).then(() =>
                          setBookmarks((p) => p.filter((x) => x.id !== bm.id)),
                        )
                      }
                      className="p-1 text-red-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </aside>
        </div>
      )}

      <ImageLightbox image={lightbox} onClose={() => setLightbox(null)} />
    </div>
  );
}
