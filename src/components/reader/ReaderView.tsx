import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import ePub, { EpubCFI } from 'epubjs';
import type Book from 'epubjs/types/book';
import type Contents from 'epubjs/types/contents';
import type { NavItem } from 'epubjs/types/navigation';
import type Rendition from 'epubjs/types/rendition';
import type { Location } from 'epubjs/types/rendition';
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import {
  addBookmark,
  addHighlight,
  deleteBookmark,
  deleteHighlight,
  getBookWithFile,
  listBookmarks,
  listHighlights,
  markBookOpened,
  saveBookLocations,
  updateBookProgress,
  updateHighlight,
} from '../../db/repository';
import { useReadingTracker } from '../../hooks/useReadingTracker';
import { useTextToSpeech } from '../../hooks/useTextToSpeech';
import {
  applyBionicReading,
  removeBionicReading,
} from '../../lib/bionicReading';
import { resolveChapterTitleFromHref, searchInBook } from '../../lib/epubSearch';
import {
  buildIframeStyles,
  getHighlightStyle,
  IFRAME_GOOGLE_FONTS_URL,
  READER_THEMES,
} from '../../lib/epubThemes';
import {
  downloadNotesAnkiCsv,
  downloadNotesMarkdown,
  downloadNotesObsidian,
} from '../../lib/exportNotes';
import {
  restoreOriginalDocument,
  translateDocument,
} from '../../lib/pageTranslator';
import {
  countWordsInText,
  estimateMinutesRemaining,
  formatReadingEta,
} from '../../lib/stats';
import type {
  BookRecord,
  BookmarkRecord,
  FootnotePopoverState,
  HighlightColor,
  HighlightRecord,
  LightboxImageState,
  MarginSize,
  ReaderSettings,
  SearchResult,
  SelectionPopoverState,
  TocItem,
} from '../../types/epub';
import { getBookSpineItems } from '../../lib/epubHelpers';
import type { ContentsList } from '../../types/epubjs-augment';
import { AppearancePopover } from './AppearancePopover';
import { FocusRulerOverlay } from './FocusRulerOverlay';
import { FootnotePopover } from './FootnotePopover';
import { HighlightPopover } from './HighlightPopover';
import { ImageLightbox } from './ImageLightbox';
import { ReaderFooter } from './ReaderFooter';
import { ReaderHeader } from './ReaderHeader';
import { SearchDrawer } from './SearchDrawer';
import { SidebarDrawer, type NoteExportFormat, type SidebarTab } from './SidebarDrawer';
import { TranslatePopover } from './TranslatePopover';
import { TtsPlayerBar } from './TtsPlayerBar';

interface ReaderViewProps {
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

const MARGIN_WRAPPER_CLASS: Record<MarginSize, string> = {
  narrow: 'max-w-6xl px-2 sm:px-4',
  medium: 'max-w-4xl px-3 sm:px-10',
  wide: 'max-w-2xl px-4 sm:px-16',
};

function mapTocItems(navItems: NavItem[] | undefined): TocItem[] {
  if (!navItems || navItems.length === 0) return [];
  return navItems.map((item, idx) => ({
    id: item.id || `toc-${idx}-${item.href}`,
    href: item.href || '',
    label: item.label?.trim() || `Sección ${idx + 1}`,
    subitems: mapTocItems(item.subitems),
  }));
}

function normalizeHref(href?: string | null): string {
  if (!href) return '';
  return href.split('#')[0].replace(/^\.\//, '').replace(/^\/+/, '').toLowerCase();
}

function buildTocMap(items: TocItem[]): Map<string, string> {
  const map = new Map<string, string>();
  const walk = (nodes: TocItem[]) => {
    for (const node of nodes) {
      const norm = normalizeHref(node.href);
      if (norm && !map.has(norm)) {
        map.set(norm, node.label);
      }
      if (node.subitems.length > 0) walk(node.subitems);
    }
  };
  walk(items);
  return map;
}

function getRenditionContents(rendition: Rendition | null): Contents[] {
  if (!rendition) return [];
  const raw = rendition.getContents() as unknown as ContentsList | Contents | undefined;
  if (!raw) return [];
  return Array.isArray(raw) ? raw : [raw];
}

export function ReaderView({
  bookId,
  settings,
  isCloudOnly = false,
  isSavedOffline = false,
  isSavingOffline = false,
  onSaveOffline,
  onUpdateSettings,
  onResetSettings,
  onBackToLibrary,
}: ReaderViewProps) {
  const [bookMeta, setBookMeta] = useState<BookRecord | null>(null);
  const [bookInstance, setBookInstance] = useState<Book | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isBookLoading, setIsBookLoading] = useState(true);
  const [isRenditionReady, setIsRenditionReady] = useState(false);

  const [toc, setToc] = useState<TocItem[]>([]);
  const [hasLocations, setHasLocations] = useState(false);
  const [bookmarks, setBookmarks] = useState<BookmarkRecord[]>([]);
  const [highlights, setHighlights] = useState<HighlightRecord[]>([]);

  const [currentCfi, setCurrentCfi] = useState<string | null>(null);
  const [endCfi, setEndCfi] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [chapterTitle, setChapterTitle] = useState<string | null>(null);
  const [activeChapterHref, setActiveChapterHref] = useState<string | null>(null);
  const [currentSpineIndex, setCurrentSpineIndex] = useState(0);
  const [displayedPage, setDisplayedPage] = useState(1);
  const [displayedTotal, setDisplayedTotal] = useState(1);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);

  const [chromeVisible, setChromeVisible] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('toc');
  const [searchOpen, setSearchOpen] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [translateOpen, setTranslateOpen] = useState(false);
  const [translateActive, setTranslateActive] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [translateProgress, setTranslateProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [translateError, setTranslateError] = useState<string | null>(null);
  const [translateSourceLang, setTranslateSourceLang] = useState('auto');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [selectionPopover, setSelectionPopover] =
    useState<SelectionPopoverState | null>(null);
  const [footnotePopover, setFootnotePopover] =
    useState<FootnotePopoverState | null>(null);
  const [lightboxImage, setLightboxImage] =
    useState<LightboxImageState | null>(null);
  const [chapterWords, setChapterWords] = useState(0);

  // Estado de búsqueda
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchTruncated, setSearchTruncated] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchProgress, setSearchProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);

  const readerRootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const renditionRef = useRef<Rendition | null>(null);
  const currentCfiRef = useRef<string | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const tocMapRef = useRef<Map<string, string>>(new Map());
  const highlightsRef = useRef<HighlightRecord[]>(highlights);
  highlightsRef.current = highlights;

  const appliedHighlightCfisRef = useRef<Set<string>>(new Set());
  const popoverStateRef = useRef<SelectionPopoverState | null>(selectionPopover);
  popoverStateRef.current = selectionPopover;

  const progressTimerRef = useRef<number | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const translateAbortRef = useRef<AbortController | null>(null);
  const translateActiveRef = useRef(translateActive);
  translateActiveRef.current = translateActive;
  const translateSourceLangRef = useRef(translateSourceLang);
  translateSourceLangRef.current = translateSourceLang;
  const pendingNavigationResolveRef = useRef<(() => void) | null>(null);

  const syncHighlightsOnRendition = useCallback(
    (rendition: Rendition, items: HighlightRecord[], forceReset = false) => {
      if (forceReset) {
        for (const cfi of appliedHighlightCfisRef.current) {
          try {
            rendition.annotations.remove(cfi, 'highlight');
          } catch {
            // Ignorar si la vista aún no existe
          }
        }
        appliedHighlightCfisRef.current.clear();
      } else {
        const nextSet = new Set(items.map((h) => h.cfiRange));
        for (const cfi of Array.from(appliedHighlightCfisRef.current)) {
          if (!nextSet.has(cfi)) {
            try {
              rendition.annotations.remove(cfi, 'highlight');
            } catch {
              // Ignorar
            }
            appliedHighlightCfisRef.current.delete(cfi);
          }
        }
      }

      const activeTheme = settingsRef.current.theme;
      for (const item of items) {
        if (!appliedHighlightCfisRef.current.has(item.cfiRange)) {
          try {
            rendition.annotations.highlight(
              item.cfiRange,
              { id: item.id },
              undefined,
              'folio-highlight',
              getHighlightStyle(item.color, activeTheme),
            );
            appliedHighlightCfisRef.current.add(item.cfiRange);
          } catch {
            // Ignorar CFI inválido en versiones editadas
          }
        }
      }
    },
    [],
  );

  // 1. Cargar libro desde IndexedDB e inicializar Book de epubjs
  useEffect(() => {
    let cancelled = false;
    let localBook: Book | null = null;

    setIsBookLoading(true);
    setLoadError(null);
    setBookInstance(null);
    setHasLocations(false);
    setToc([]);
    setSelectionPopover(null);
    setSearchResults([]);
    setSearchQuery('');
    setHasSearched(false);

    const init = async () => {
      try {
        const [data, initialBookmarks, initialHighlights] = await Promise.all([
          getBookWithFile(bookId),
          listBookmarks(bookId),
          listHighlights(bookId),
        ]);

        if (cancelled) return;

        if (!data) {
          setLoadError('No se encontró este libro en tu biblioteca local.');
          setIsBookLoading(false);
          return;
        }

        setBookMeta(data.book);
        setBookmarks(initialBookmarks);
        setHighlights(initialHighlights);
        currentCfiRef.current = data.book.lastCfi;
        setCurrentCfi(data.book.lastCfi);
        setProgress(data.book.progress);
        setChapterTitle(data.book.currentChapter);

        void markBookOpened(bookId);

        const book = ePub();
        localBook = book;

        await book.open(data.file.data.slice(0), 'binary');
        await book.ready;
        if (cancelled) {
          book.destroy();
          return;
        }

        const navigation = await book.loaded.navigation;
        if (cancelled) {
          book.destroy();
          return;
        }

        const mappedToc = mapTocItems(navigation?.toc);
        tocMapRef.current = buildTocMap(mappedToc);
        setToc(mappedToc);

        if (data.file.locationsJson) {
          try {
            book.locations.load(data.file.locationsJson);
            setHasLocations(true);
          } catch {
            // Si el JSON guardado es inválido, se regenera abajo
          }
        }

        setBookInstance(book);
        setIsBookLoading(false);

        if (!data.file.locationsJson) {
          book.locations
            .generate(1200)
            .then(async () => {
              if (cancelled) return;
              setHasLocations(true);
              try {
                const serialized = book.locations.save();
                await saveBookLocations(bookId, serialized);
              } catch {
                // Ignorar fallo al persistir cache de ubicaciones
              }
              const activeCfi = currentCfiRef.current;
              if (activeCfi && book.locations.length() > 0) {
                const pct = book.locations.percentageFromCfi(activeCfi);
                if (Number.isFinite(pct)) {
                  setProgress(Math.max(0, Math.min(1, pct)));
                }
              }
            })
            .catch(() => {
              // Ignorar si el libro se cerró antes de completar ubicaciones
            });
        }
      } catch {
        if (!cancelled) {
          setLoadError(
            'No se pudo abrir el archivo EPUB. Puede estar dañado o tener un formato incompatible.',
          );
          setIsBookLoading(false);
        }
      }
    };

    void init();

    return () => {
      cancelled = true;
      if (progressTimerRef.current !== null) {
        window.clearTimeout(progressTimerRef.current);
        progressTimerRef.current = null;
      }
      if (searchAbortRef.current) {
        searchAbortRef.current.abort();
      }
      if (translateAbortRef.current) {
        translateAbortRef.current.abort();
      }
      if (localBook) {
        try {
          localBook.destroy();
        } catch {
          // Ignorar
        }
      }
    };
  }, [bookId]);

  const goNextPage = useCallback(async () => {
    const rendition = renditionRef.current;
    if (!rendition) return;
    setSelectionPopover(null);
    await rendition.next();
  }, []);

  const runPageTranslation = useCallback(
    async (opts?: {
      sourceLang?: string;
      targetLang?: string;
      mode?: 'replace' | 'bilingual';
    }) => {
      const rendition = renditionRef.current;
      if (!rendition) return;
      const contentsList = getRenditionContents(rendition);
      if (contentsList.length === 0) return;

      translateAbortRef.current?.abort();
      const controller = new AbortController();
      translateAbortRef.current = controller;

      const anchorCfi = currentCfiRef.current ?? undefined;
      const src =
        opts?.sourceLang ??
        (translateSourceLangRef.current !== 'auto'
          ? translateSourceLangRef.current
          : bookMeta?.language);
      const tgt = opts?.targetLang ?? settingsRef.current.translateTargetLang;
      const mode = opts?.mode ?? settingsRef.current.pageTranslateMode;

      setTranslateActive(true);
      setIsTranslating(true);
      setTranslateError(null);
      setTranslateProgress({ done: 0, total: 0 });

      try {
        for (const content of contentsList) {
          if (!content.document || controller.signal.aborted) continue;
          await translateDocument(
            content.document,
            content.window ?? null,
            stageRef.current,
            settingsRef.current.flow,
            {
              sourceLang: src,
              targetLang: tgt,
              mode,
              bionicReading: settingsRef.current.bionicReading,
              signal: controller.signal,
              onProgress: (done, total) => {
                if (!controller.signal.aborted) {
                  setTranslateProgress({ done, total });
                }
              },
            },
          );
        }

        if (!controller.signal.aborted && stageRef.current && renditionRef.current) {
          const rect = stageRef.current.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            try {
              renditionRef.current.resize(
                Math.floor(rect.width),
                Math.floor(rect.height),
              );
              if (anchorCfi) {
                void renditionRef.current.display(anchorCfi);
              }
            } catch {
              // Ignorar si rendition fue destruida
            }
          }
          syncHighlightsOnRendition(
            renditionRef.current,
            highlightsRef.current,
            true,
          );
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setTranslateError(
            err instanceof Error
              ? err.message
              : 'No se pudo completar la traducción de la página.',
          );
          setTranslateActive(false);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsTranslating(false);
        }
      }
    },
    [bookMeta?.language, syncHighlightsOnRendition],
  );

  const handleRestoreOriginalTranslation = useCallback(() => {
    translateAbortRef.current?.abort();
    setTranslateActive(false);
    setIsTranslating(false);
    setTranslateProgress(null);
    setTranslateError(null);

    const rendition = renditionRef.current;
    if (!rendition) return;

    const anchorCfi = currentCfiRef.current ?? undefined;
    const contentsList = getRenditionContents(rendition);
    for (const content of contentsList) {
      if (!content.document) continue;
      restoreOriginalDocument(content.document);
      if (settingsRef.current.bionicReading) {
        applyBionicReading(content.document);
      }
    }

    if (stageRef.current) {
      const rect = stageRef.current.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        try {
          rendition.resize(
            Math.floor(rect.width),
            Math.floor(rect.height),
          );
          if (anchorCfi) {
            void rendition.display(anchorCfi);
          }
        } catch {
          // Ignorar
        }
      }
    }
    syncHighlightsOnRendition(rendition, highlightsRef.current, true);
  }, [syncHighlightsOnRendition]);

  const goPrevPage = useCallback(async () => {
    const rendition = renditionRef.current;
    if (!rendition) return;
    setSelectionPopover(null);
    await rendition.prev();
  }, []);

  const getActiveTtsContent = useCallback(() => {
    const contents = getRenditionContents(renditionRef.current);
    if (contents.length === 0) return null;
    const first = contents[0];
    if (!first?.document || !first?.window) return null;
    return { doc: first.document, win: first.window };
  }, []);

  const handleTtsChapterFinished = useCallback(async (): Promise<boolean> => {
    const rendition = renditionRef.current;
    const book = bookInstance;
    if (!rendition || !book) return false;

    const spineItems = getBookSpineItems(book);
    const nextIdx = currentSpineIndex + 1;
    if (nextIdx >= spineItems.length) {
      return false;
    }

    await new Promise<void>((resolve) => {
      pendingNavigationResolveRef.current = resolve;
      void rendition.display(spineItems[nextIdx].href).then(() => {
        window.setTimeout(() => {
          if (pendingNavigationResolveRef.current) {
            pendingNavigationResolveRef.current();
            pendingNavigationResolveRef.current = null;
          }
        }, 120);
      });
    });

    return true;
  }, [bookInstance, currentSpineIndex]);

  const tts = useTextToSpeech({
    getActiveContent: getActiveTtsContent,
    getStageElement: () => stageRef.current,
    flow: settings.flow,
    bookLanguage: bookMeta?.language,
    rate: settings.ttsRate,
    pitch: settings.ttsPitch,
    preferredVoiceURI: settings.ttsVoiceURI,
    onNeedNextPage: goNextPage,
    onChapterFinished: handleTtsChapterFinished,
  });

  useReadingTracker(bookId, tts.isPlaying);

  // 2. Crear / recrear Rendition al cambiar bookInstance, flow o spread
  useEffect(() => {
    if (!bookInstance || !stageRef.current) return;

    let cancelled = false;
    const stage = stageRef.current;
    stage.innerHTML = '';
    setIsRenditionReady(false);
    appliedHighlightCfisRef.current.clear();

    const flowOption =
      settings.flow === 'scrolled' ? 'scrolled-doc' : 'paginated';
    const spreadOption =
      settings.flow === 'scrolled' ? 'none' : settings.spread;

    const rendition = bookInstance.renderTo(stage, {
      width: '100%',
      height: '100%',
      manager: 'default',
      flow: flowOption,
      spread: spreadOption,
      minSpreadWidth: 1024,
      allowScriptedContent: false,
    });

    renditionRef.current = rendition;

    // Inyectar Google Fonts, Bionic Reading, notas al pie emergentes y lightbox de imágenes
    rendition.hooks.content.register((contents: Contents) => {
      const doc = contents.document;
      if (!doc) return;

      if (!doc.getElementById('folio-google-fonts')) {
        const link = doc.createElement('link');
        link.id = 'folio-google-fonts';
        link.rel = 'stylesheet';
        link.href = IFRAME_GOOGLE_FONTS_URL;
        doc.head?.appendChild(link);
      }

      const rawText = doc.body?.textContent ?? '';
      setChapterWords(countWordsInText(rawText));

      if (settingsRef.current.bionicReading) {
        applyBionicReading(doc);
      }

      doc.addEventListener(
        'click',
        (event: MouseEvent) => {
          const target = event.target as HTMLElement | null;
          if (!target) return;

          // 1. Detectar clic en nota al pie
          const anchor = target.closest('a[href]') as HTMLAnchorElement | null;
          if (anchor) {
            const href = anchor.getAttribute('href') ?? '';
            const epubType = anchor.getAttribute('epub:type') ?? '';
            const roleAttr = anchor.getAttribute('role') ?? '';
            const isFootnoteRef =
              epubType.includes('noteref') ||
              roleAttr === 'doc-noteref' ||
              /^#(fn|note|ftn|endnote)/i.test(href) ||
              /noteref|footnote/i.test(anchor.className);

            if (isFootnoteRef && href.includes('#')) {
              const fragmentId = href.split('#')[1];
              const noteEl = fragmentId ? doc.getElementById(fragmentId) : null;
              if (noteEl) {
                event.preventDefault();
                event.stopPropagation();
                const frameEl = contents.window?.frameElement;
                const frameRect = frameEl?.getBoundingClientRect();
                const anchorRect = anchor.getBoundingClientRect();
                const x = (frameRect?.left ?? 0) + anchorRect.left + anchorRect.width / 2;
                const y = (frameRect?.top ?? 0) + anchorRect.bottom;
                const text =
                  noteEl.textContent?.replace(/\s+/g, ' ').trim() ?? '';
                if (text) {
                  setFootnotePopover({
                    title: 'Nota al pie',
                    text,
                    href,
                    x,
                    y,
                  });
                  return;
                }
              }
            }
            return;
          }

          // 2. Detectar clic en imagen o ilustración SVG para abrir Lightbox
          const imgEl = target.closest('img') as HTMLImageElement | null;
          if (imgEl && imgEl.src) {
            const rect = imgEl.getBoundingClientRect();
            if (rect.width >= 48 || rect.height >= 48) {
              event.preventDefault();
              event.stopPropagation();
              const caption = imgEl
                .closest('figure')
                ?.querySelector('figcaption')
                ?.textContent?.trim();
              setLightboxImage({
                src: imgEl.currentSrc || imgEl.src,
                alt: imgEl.alt || 'Ilustración',
                caption,
              });
              return;
            }
          }

          const svgEl = target.closest('figure svg') as SVGElement | null;
          if (svgEl) {
            event.preventDefault();
            event.stopPropagation();
            const xml = new XMLSerializer().serializeToString(svgEl);
            const dataSrc = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
            const caption = svgEl
              .closest('figure')
              ?.querySelector('figcaption')
              ?.textContent?.trim();
            setLightboxImage({
              src: dataSrc,
              alt: svgEl.getAttribute('aria-label') || 'Ilustración',
              caption,
            });
            return;
          }

          if (target.closest('button, input, textarea, select')) {
            return;
          }
          const sel = contents.window?.getSelection();
          if (sel && sel.toString().trim().length > 0) {
            return;
          }
          if (popoverStateRef.current) {
            setSelectionPopover(null);
            return;
          }
          setFootnotePopover(null);
          setAppearanceOpen(false);
          setTranslateOpen(false);
          setChromeVisible((prev) => !prev);
        },
        true,
      );
    });

    rendition.themes.default(buildIframeStyles(settingsRef.current));
    rendition.themes.fontSize(`${settingsRef.current.fontSize}%`);

    const handleRelocated = (location: Location) => {
      if (cancelled || !location?.start) return;

      const startCfi = location.start.cfi;
      currentCfiRef.current = startCfi;
      setCurrentCfi(startCfi);
      setEndCfi(location.end?.cfi ?? startCfi);
      setAtStart(Boolean(location.atStart));
      setAtEnd(Boolean(location.atEnd));
      setCurrentSpineIndex(location.start.index ?? 0);
      setActiveChapterHref(location.start.href ?? null);

      const page = location.start.displayed?.page ?? 1;
      const total = location.start.displayed?.total ?? 1;
      setDisplayedPage(page);
      setDisplayedTotal(total);

      const resolvedChapter = resolveChapterTitleFromHref(
        location.start.href,
        tocMapRef.current,
        location.start.index ?? 0,
      );
      setChapterTitle(resolvedChapter);

      let pct = location.start.percentage;
      if (
        (typeof pct !== 'number' || Number.isNaN(pct)) &&
        bookInstance.locations.length() > 0
      ) {
        pct = bookInstance.locations.percentageFromCfi(startCfi);
      }
      const safePct =
        typeof pct === 'number' && Number.isFinite(pct)
          ? Math.max(0, Math.min(1, pct))
          : 0;
      setProgress(safePct);

      if (pendingNavigationResolveRef.current) {
        pendingNavigationResolveRef.current();
        pendingNavigationResolveRef.current = null;
      }

      if (progressTimerRef.current !== null) {
        window.clearTimeout(progressTimerRef.current);
      }
      progressTimerRef.current = window.setTimeout(() => {
        void updateBookProgress(bookId, {
          lastCfi: startCfi,
          progress: safePct,
          currentChapter: resolvedChapter,
        });
      }, 400);
    };

    const handleSelected = (cfiRange: string, contents: Contents) => {
      if (cancelled) return;
      try {
        const range = contents.range(cfiRange);
        const text = range?.toString().replace(/\s+/g, ' ').trim() ?? '';
        if (!text) return;

        const frameEl = contents.window?.frameElement;
        if (!frameEl) return;

        const iframeRect = frameEl.getBoundingClientRect();
        const rangeRect = range.getBoundingClientRect();

        const x = iframeRect.left + rangeRect.left + rangeRect.width / 2;
        const topSpace = iframeRect.top + rangeRect.top;
        const placement: 'top' | 'bottom' = topSpace > 120 ? 'top' : 'bottom';
        const y =
          placement === 'top'
            ? iframeRect.top + rangeRect.top
            : iframeRect.top + rangeRect.bottom;

        setChromeVisible(true);
        setAppearanceOpen(false);
        setSelectionPopover({
          mode: 'create',
          cfiRange,
          text,
          x,
          y,
          placement,
        });
      } catch {
        // Ignorar selecciones que no generen rango válido
      }
    };

    const handleMarkClicked = (
      cfiRange: string,
      _data: unknown,
      contents: Contents,
    ) => {
      if (cancelled) return;
      const existing = highlightsRef.current.find(
        (h) => h.cfiRange === cfiRange,
      );
      if (!existing) return;

      try {
        const range = contents.range(cfiRange);
        const frameEl = contents.window?.frameElement;
        if (!frameEl || !range) return;

        const iframeRect = frameEl.getBoundingClientRect();
        const rangeRect = range.getBoundingClientRect();
        const x = iframeRect.left + rangeRect.left + rangeRect.width / 2;
        const topSpace = iframeRect.top + rangeRect.top;
        const placement: 'top' | 'bottom' = topSpace > 160 ? 'top' : 'bottom';
        const y =
          placement === 'top'
            ? iframeRect.top + rangeRect.top
            : iframeRect.top + rangeRect.bottom;

        setSelectionPopover({
          mode: 'edit',
          highlight: existing,
          x,
          y,
          placement,
        });
      } catch {
        // Ignorar si no se pudo ubicar el rango
      }
    };

    const handleIframeKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setChromeVisible(true);
        setSearchOpen(true);
        return;
      }
      if (e.key === 'Escape') {
        setSelectionPopover(null);
        setAppearanceOpen(false);
        setTranslateOpen(false);
        setSearchOpen(false);
        setSidebarOpen(false);
        setChromeVisible(true);
        return;
      }
      if (settingsRef.current.flow === 'paginated') {
        if (e.key === 'ArrowRight' || e.key === 'PageDown') {
          e.preventDefault();
          void rendition.next();
        } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
          e.preventDefault();
          void rendition.prev();
        }
      }
    };

    rendition.on('relocated', handleRelocated);
    rendition.on('selected', handleSelected);
    rendition.on('markClicked', handleMarkClicked);
    rendition.on('keydown', handleIframeKeyDown);
    rendition.on('rendered', () => {
      if (
        !cancelled &&
        translateActiveRef.current &&
        settingsRef.current.pageTranslateAuto
      ) {
        void runPageTranslation();
      }
    });

    const target = currentCfiRef.current || undefined;
    void rendition.display(target).then(() => {
      if (cancelled) return;
      setIsRenditionReady(true);
      syncHighlightsOnRendition(rendition, highlightsRef.current, true);
    });

    return () => {
      cancelled = true;
      setIsRenditionReady(false);
      renditionRef.current = null;
      appliedHighlightCfisRef.current.clear();
      try {
        rendition.destroy();
      } catch {
        // Ignorar
      }
      stage.innerHTML = '';
    };
  }, [
    bookId,
    bookInstance,
    settings.flow,
    settings.spread,
    syncHighlightsOnRendition,
  ]);

  // 3. Aplicar tema, tipografía, tamaño, interlineado y alineación en caliente
  useEffect(() => {
    const rendition = renditionRef.current;
    if (!rendition || !isRenditionReady) return;

    rendition.themes.default(buildIframeStyles(settings));
    rendition.themes.fontSize(`${settings.fontSize}%`);
    syncHighlightsOnRendition(rendition, highlightsRef.current, true);
  }, [
    isRenditionReady,
    settings,
    syncHighlightsOnRendition,
  ]);

  // 3b. Activar o revertir Bionic Reading en caliente en los capítulos cargados
  useEffect(() => {
    const rendition = renditionRef.current;
    if (!rendition || !isRenditionReady) return;
    const contents = getRenditionContents(rendition);
    for (const c of contents) {
      if (!c.document) continue;
      if (settings.bionicReading) {
        applyBionicReading(c.document);
      } else {
        removeBionicReading(c.document);
      }
    }
  }, [isRenditionReady, settings.bionicReading]);

  // 4. ResizeObserver debounced al cambiar márgenes o ventana
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    let timer: number | null = null;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0 && renditionRef.current) {
          try {
            renditionRef.current.resize(Math.floor(width), Math.floor(height));
          } catch {
            // Ignorar si rendition está destruyéndose
          }
        }
      }, 120);
    });

    observer.observe(stage);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [settings.margin, isBookLoading]);

  // 5. Atajos de teclado globales en la ventana principal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setChromeVisible(true);
        setAppearanceOpen(false);
        setSearchOpen(true);
        return;
      }

      if (e.key === 'Escape') {
        if (selectionPopover) {
          setSelectionPopover(null);
          return;
        }
        if (translateOpen) {
          setTranslateOpen(false);
          return;
        }
        if (appearanceOpen) {
          setAppearanceOpen(false);
          return;
        }
        if (searchOpen) {
          setSearchOpen(false);
          return;
        }
        if (sidebarOpen) {
          setSidebarOpen(false);
          return;
        }
        setChromeVisible(true);
        return;
      }

      if (inInput) return;

      if (settings.flow === 'paginated') {
        if (e.key === 'ArrowRight' || e.key === 'PageDown') {
          e.preventDefault();
          void goNextPage();
        } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
          e.preventDefault();
          void goPrevPage();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    appearanceOpen,
    goNextPage,
    goPrevPage,
    searchOpen,
    selectionPopover,
    settings.flow,
    sidebarOpen,
    translateOpen,
  ]);

  // 6. Sincronizar estado de pantalla completa
  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () =>
      document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const toggleFullscreen = useCallback(() => {
    const el = readerRootRef.current ?? document.documentElement;
    if (!document.fullscreenElement) {
      void el.requestFullscreen?.().catch(() => {});
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  // Comprobar si la vista actual tiene marcador
  const activePageBookmarks = useMemo(() => {
    if (!currentCfi) return [];
    const cfiHelper = new EpubCFI();
    const end = endCfi ?? currentCfi;

    return bookmarks.filter((bm) => {
      if (bm.cfi === currentCfi) return true;
      try {
        return (
          cfiHelper.compare(bm.cfi, currentCfi) >= 0 &&
          cfiHelper.compare(bm.cfi, end) <= 0
        );
      } catch {
        return false;
      }
    });
  }, [bookmarks, currentCfi, endCfi]);

  const isCurrentBookmarked = activePageBookmarks.length > 0;

  const handleToggleBookmark = useCallback(async () => {
    if (!currentCfi) return;

    if (activePageBookmarks.length > 0) {
      await Promise.all(activePageBookmarks.map((bm) => deleteBookmark(bm.id)));
      setBookmarks((prev) =>
        prev.filter((bm) => !activePageBookmarks.some((a) => a.id === bm.id)),
      );
      return;
    }

    let excerpt = '';
    try {
      const contents = getRenditionContents(renditionRef.current);
      const first = contents[0];
      if (first) {
        const range = first.range(currentCfi);
        const containerText =
          range?.startContainer?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
        excerpt = containerText.slice(0, 140);
      }
    } catch {
      excerpt = '';
    }

    const created = await addBookmark({
      bookId,
      cfi: currentCfi,
      chapterTitle: chapterTitle ?? 'Sin título',
      excerpt,
      progress,
    });

    setBookmarks((prev) => [created, ...prev.filter((b) => b.id !== created.id)]);
  }, [activePageBookmarks, bookId, chapterTitle, currentCfi, progress]);

  const handleDeleteBookmark = useCallback(async (id: string) => {
    await deleteBookmark(id);
    setBookmarks((prev) => prev.filter((b) => b.id !== id));
  }, []);

  const clearIframeSelection = useCallback(() => {
    const contents = getRenditionContents(renditionRef.current);
    for (const content of contents) {
      content.window?.getSelection()?.removeAllRanges();
    }
  }, []);

  const handleCreateHighlight = useCallback(
    async (color: HighlightColor, note?: string) => {
      if (!selectionPopover || selectionPopover.mode !== 'create') return;

      const created = await addHighlight({
        bookId,
        cfiRange: selectionPopover.cfiRange,
        text: selectionPopover.text,
        note,
        color,
        chapterTitle: chapterTitle ?? 'Sin título',
      });

      const nextList = [
        created,
        ...highlightsRef.current.filter((h) => h.id !== created.id),
      ];
      setHighlights(nextList);

      if (renditionRef.current) {
        syncHighlightsOnRendition(renditionRef.current, nextList, true);
      }
      clearIframeSelection();
      setSelectionPopover(null);
    },
    [bookId, chapterTitle, clearIframeSelection, selectionPopover, syncHighlightsOnRendition],
  );

  const handleUpdateHighlight = useCallback(
    async (
      id: string,
      patch: { color?: HighlightColor; note?: string },
    ) => {
      const updated = await updateHighlight(id, patch);
      if (!updated) return;

      const nextList = highlightsRef.current.map((h) =>
        h.id === id ? updated : h,
      );
      setHighlights(nextList);

      if (patch.color && renditionRef.current) {
        syncHighlightsOnRendition(renditionRef.current, nextList, true);
      }
      setSelectionPopover(null);
    },
    [syncHighlightsOnRendition],
  );

  const handleUpdateHighlightNote = useCallback(
    async (id: string, note: string) => {
      const updated = await updateHighlight(id, { note });
      if (!updated) return;
      setHighlights((prev) => prev.map((h) => (h.id === id ? updated : h)));
    },
    [],
  );

  const handleDeleteHighlight = useCallback(
    async (id: string) => {
      await deleteHighlight(id);
      const nextList = highlightsRef.current.filter((h) => h.id !== id);
      setHighlights(nextList);
      if (renditionRef.current) {
        syncHighlightsOnRendition(renditionRef.current, nextList);
      }
      setSelectionPopover(null);
    },
    [syncHighlightsOnRendition],
  );

  const handleDisplayTarget = useCallback((target: string) => {
    setSelectionPopover(null);
    void renditionRef.current?.display(target);
  }, []);

  const handleSeekProgress = useCallback(
    (pct: number) => {
      if (!bookInstance || !hasLocations || !renditionRef.current) return;
      const cfi = bookInstance.locations.cfiFromPercentage(pct);
      if (cfi) {
        setSelectionPopover(null);
        void renditionRef.current.display(cfi);
      }
    },
    [bookInstance, hasLocations],
  );

  const handlePrevChapter = useCallback(() => {
    if (!bookInstance || !renditionRef.current) return;
    const spineItems = getBookSpineItems(bookInstance);
    if (currentSpineIndex > 0) {
      void renditionRef.current.display(spineItems[currentSpineIndex - 1].href);
    } else {
      void renditionRef.current.prev();
    }
  }, [bookInstance, currentSpineIndex]);

  const handleNextChapter = useCallback(() => {
    if (!bookInstance || !renditionRef.current) return;
    const spineItems = getBookSpineItems(bookInstance);
    if (currentSpineIndex < spineItems.length - 1) {
      void renditionRef.current.display(spineItems[currentSpineIndex + 1].href);
    } else {
      void renditionRef.current.next();
    }
  }, [bookInstance, currentSpineIndex]);

  const handleRunSearch = useCallback(
    async (query: string) => {
      if (!bookInstance || !query.trim()) {
        setSearchResults([]);
        setHasSearched(false);
        return;
      }

      if (searchAbortRef.current) {
        searchAbortRef.current.abort();
      }
      if (translateAbortRef.current) {
        translateAbortRef.current.abort();
      }
      const controller = new AbortController();
      searchAbortRef.current = controller;

      setIsSearching(true);
      setHasSearched(true);
      setSearchTruncated(false);
      setSearchProgress({
        current: 0,
        total: getBookSpineItems(bookInstance).length,
      });

      try {
        const res = await searchInBook(
          bookInstance,
          query,
          toc,
          (current, total) => setSearchProgress({ current, total }),
          controller.signal,
        );
        if (!controller.signal.aborted) {
          setSearchResults(res.results);
          setSearchTruncated(res.truncated);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearching(false);
          setSearchProgress(null);
        }
      }
    },
    [bookInstance, toc],
  );

  const handleBack = useCallback(() => {
    tts.stop();
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => {});
    }
    onBackToLibrary();
  }, [onBackToLibrary, tts]);

  const activeThemePalette = READER_THEMES[settings.theme];

  const etaText = useMemo(() => {
    if (chapterWords <= 0) return null;
    const chapterFractionRemaining =
      settings.flow === 'paginated' && displayedTotal > 0
        ? Math.max(0, 1 - (displayedPage - 1) / displayedTotal)
        : 1;
    const remChapterWords = Math.round(chapterWords * chapterFractionRemaining);
    const chMin = estimateMinutesRemaining(remChapterWords, settings.readingWpm);

    if (bookMeta?.wordCount && bookMeta.wordCount > 0) {
      const remBookWords = Math.round(bookMeta.wordCount * (1 - progress));
      const bkMin = estimateMinutesRemaining(remBookWords, settings.readingWpm);
      return `${formatReadingEta(chMin)} cap. · ${formatReadingEta(bkMin)} libro`;
    }

    const totalSections = bookInstance ? getBookSpineItems(bookInstance).length : 0;
    if (totalSections > 1) {
      const estTotalWords = Math.max(chapterWords * totalSections, chapterWords);
      const remBookWords = Math.round(estTotalWords * (1 - progress));
      const bkMin = estimateMinutesRemaining(remBookWords, settings.readingWpm);
      return `${formatReadingEta(chMin)} cap. · ${formatReadingEta(bkMin)} libro`;
    }
    return `${formatReadingEta(chMin)} cap.`;
  }, [
    bookInstance,
    bookMeta?.wordCount,
    chapterWords,
    displayedPage,
    displayedTotal,
    progress,
    settings.flow,
    settings.readingWpm,
  ]);

  const handleExportNotes = useCallback(
    (format: NoteExportFormat) => {
      if (!bookMeta) return;
      if (format === 'obsidian') {
        downloadNotesObsidian(bookMeta, highlights);
      } else if (format === 'anki') {
        downloadNotesAnkiCsv(bookMeta, highlights);
      } else {
        downloadNotesMarkdown(bookMeta, highlights);
      }
    },
    [bookMeta, highlights],
  );

  return (
    <div
      ref={readerRootRef}
      data-reader-theme={settings.theme}
      className="relative flex h-screen w-screen flex-col overflow-hidden transition-colors duration-200 select-none"
      style={{
        backgroundColor: activeThemePalette.bg,
        color: activeThemePalette.text,
      }}
    >
      <ReaderHeader
        bookTitle={bookMeta?.title ?? 'Cargando...'}
        chapterTitle={chapterTitle}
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
        isCurrentBookmarked={isCurrentBookmarked}
        isFullscreen={isFullscreen}
        isCloudOnly={isCloudOnly}
        isSavedOffline={isSavedOffline}
        isSavingOffline={isSavingOffline}
        onSaveOffline={onSaveOffline}
        onBack={handleBack}
        onToggleSidebar={() => {
          setSearchOpen(false);
          setAppearanceOpen(false);
          setTranslateOpen(false);
          setSidebarOpen((prev) => !prev);
        }}
        onToggleBookmark={() => void handleToggleBookmark()}
        onToggleSearch={() => {
          setSidebarOpen(false);
          setAppearanceOpen(false);
          setTranslateOpen(false);
          setSearchOpen((prev) => !prev);
        }}
        onToggleTranslate={() => {
          setSidebarOpen(false);
          setSearchOpen(false);
          setAppearanceOpen(false);
          setTranslateOpen((prev) => !prev);
        }}
        onToggleTts={() => {
          if (tts.isActive) {
            tts.stop();
          } else {
            tts.startFromCurrentView();
          }
        }}
        onToggleAppearance={() => {
          setSidebarOpen(false);
          setSearchOpen(false);
          setTranslateOpen(false);
          setAppearanceOpen((prev) => !prev);
        }}
        onToggleFullscreen={toggleFullscreen}
      />

      {/* Escenario principal del visor EPUB */}
      <main className="relative flex flex-1 items-stretch justify-center overflow-hidden pt-13 pb-14">
        {isBookLoading ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3">
            <Loader2
              className="h-7 w-7 animate-spin"
              style={{ color: 'var(--reader-accent)' }}
            />
            <p
              className="text-sm"
              style={{ color: 'var(--reader-text-muted)' }}
            >
              Preparando libro...
            </p>
          </div>
        ) : loadError ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
            <p className="max-w-md text-sm font-medium">{loadError}</p>
            <button
              type="button"
              onClick={handleBack}
              className="rounded-xl px-4 py-2 text-xs font-semibold text-white"
              style={{ backgroundColor: 'var(--reader-accent)' }}
            >
              Volver a la biblioteca
            </button>
          </div>
        ) : (
          <>
            {/* Flecha izquierda (paginado) */}
            {settings.flow === 'paginated' && (
              <button
                type="button"
                onClick={() => void goPrevPage()}
                disabled={atStart}
                aria-label="Página anterior"
                title="Página anterior (←)"
                className={`group absolute inset-y-14 left-0 z-20 hidden w-12 items-center justify-center transition-opacity sm:flex ${
                  atStart
                    ? 'pointer-events-none opacity-0'
                    : 'opacity-25 hover:opacity-90'
                }`}
              >
                <span
                  className="flex h-9 w-9 items-center justify-center rounded-full border shadow-sm backdrop-blur-sm transition-transform group-hover:scale-105"
                  style={{
                    backgroundColor: 'var(--reader-surface)',
                    borderColor: 'var(--reader-border)',
                  }}
                >
                  <ChevronLeft className="h-4.5 w-4.5" />
                </span>
              </button>
            )}

            {/* Contenedor con márgenes responsivos */}
            <div
              className={`mx-auto flex h-full w-full flex-1 overflow-hidden transition-[max-width,padding] duration-200 ${MARGIN_WRAPPER_CLASS[settings.margin]}`}
            >
              <div
                ref={stageRef}
                className="folio-epub-stage h-full w-full overflow-hidden"
              />
            </div>

            {/* Flecha derecha (paginado) */}
            {settings.flow === 'paginated' && (
              <button
                type="button"
                onClick={() => void goNextPage()}
                disabled={atEnd}
                aria-label="Página siguiente"
                title="Página siguiente (→)"
                className={`group absolute inset-y-14 right-0 z-20 hidden w-12 items-center justify-center transition-opacity sm:flex ${
                  atEnd
                    ? 'pointer-events-none opacity-0'
                    : 'opacity-25 hover:opacity-90'
                }`}
              >
                <span
                  className="flex h-9 w-9 items-center justify-center rounded-full border shadow-sm backdrop-blur-sm transition-transform group-hover:scale-105"
                  style={{
                    backgroundColor: 'var(--reader-surface)',
                    borderColor: 'var(--reader-border)',
                  }}
                >
                  <ChevronRight className="h-4.5 w-4.5" />
                </span>
              </button>
            )}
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
        onRateChange={(rate) => onUpdateSettings({ ttsRate: rate })}
        onPitchChange={(ttsPitch) => onUpdateSettings({ ttsPitch })}
        onVoiceChange={(uri) => onUpdateSettings({ ttsVoiceURI: uri })}
        onPreviewVoice={tts.previewVoice}
        onSleepTimerChange={tts.setSleepTimerMode}
        onStop={tts.stop}
      />

      <ReaderFooter
        chromeVisible={chromeVisible}
        progress={progress}
        hasLocations={hasLocations}
        flow={settings.flow}
        displayedPage={displayedPage}
        displayedTotal={displayedTotal}
        chapterTitle={chapterTitle}
        etaText={etaText}
        atStart={atStart}
        atEnd={atEnd}
        onSeekProgress={handleSeekProgress}
        onPrevChapter={handlePrevChapter}
        onNextChapter={handleNextChapter}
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
        progress={translateProgress}
        error={translateError}
        sourceLang={translateSourceLang}
        targetLang={settings.translateTargetLang}
        mode={settings.pageTranslateMode}
        autoTranslate={settings.pageTranslateAuto}
        onChangeSourceLang={(nextSrc) => {
          setTranslateSourceLang(nextSrc);
          if (translateActive) {
            void runPageTranslation({ sourceLang: nextSrc });
          }
        }}
        onChangeTargetLang={(translateTargetLang) => {
          onUpdateSettings({ translateTargetLang });
          if (translateActive) {
            void runPageTranslation({ targetLang: translateTargetLang });
          }
        }}
        onChangeMode={(pageTranslateMode) => {
          onUpdateSettings({ pageTranslateMode });
          if (translateActive) {
            void runPageTranslation({ mode: pageTranslateMode });
          }
        }}
        onChangeAutoTranslate={(pageTranslateAuto) =>
          onUpdateSettings({ pageTranslateAuto })
        }
        onTranslateNow={() => void runPageTranslation()}
        onRestoreOriginal={handleRestoreOriginalTranslation}
        onClose={() => setTranslateOpen(false)}
      />

      <SidebarDrawer
        open={sidebarOpen}
        activeTab={sidebarTab}
        toc={toc}
        activeChapterHref={activeChapterHref}
        bookmarks={bookmarks}
        highlights={highlights}
        onChangeTab={setSidebarTab}
        onClose={() => setSidebarOpen(false)}
        onSelectToc={handleDisplayTarget}
        onSelectBookmark={handleDisplayTarget}
        onDeleteBookmark={(id) => void handleDeleteBookmark(id)}
        onSelectHighlight={handleDisplayTarget}
        onUpdateHighlightNote={handleUpdateHighlightNote}
        onDeleteHighlight={(id) => void handleDeleteHighlight(id)}
        onExportNotes={handleExportNotes}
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
        onSelectResult={handleDisplayTarget}
        onClose={() => setSearchOpen(false)}
      />

      <HighlightPopover
        state={selectionPopover}
        ttsSupported={tts.isSupported}
        bookLanguage={bookMeta?.language}
        targetLang={settings.translateTargetLang}
        onChangeTargetLang={(translateTargetLang) =>
          onUpdateSettings({ translateTargetLang })
        }
        onCreateHighlight={(color, note) => void handleCreateHighlight(color, note)}
        onUpdateHighlight={(id, patch) => void handleUpdateHighlight(id, patch)}
        onDeleteHighlight={(id) => void handleDeleteHighlight(id)}
        onSpeakSelection={tts.speakSelection}
        onClose={() => {
          clearIframeSelection();
          setSelectionPopover(null);
        }}
      />

      <FootnotePopover
        footnote={footnotePopover}
        onJumpToHref={(href) => {
          const target =
            href.startsWith('#') && activeChapterHref
              ? `${activeChapterHref.split('#')[0]}${href}`
              : href;
          handleDisplayTarget(target);
        }}
        onClose={() => setFootnotePopover(null)}
      />

      <ImageLightbox
        image={lightboxImage}
        onClose={() => setLightboxImage(null)}
      />

      <FocusRulerOverlay enabled={settings.focusRuler} theme={settings.theme} />
    </div>
  );
}
