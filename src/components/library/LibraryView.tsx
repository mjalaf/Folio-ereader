import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import {
  Archive,
  BarChart3,
  BookOpen,
  BookPlus,
  Cloud,
  Download,
  FolderPlus,
  Globe,
  HardDrive,
  Heart,
  Loader2,
  Moon,
  Search,
  Sparkles,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import { useCloudLibrary } from '../../hooks/useCloudLibrary';
import type { LibraryNotice } from '../../hooks/useLibrary';
import type { CloudBookSession } from '../../lib/cloudReader';
import { formatFolderPath, getDescendantFolderIds } from '../../lib/folderTree';
import { formatFileSize, formatRelativeDate } from '../../lib/formatters';
import { UI_LANGUAGES, useI18n } from '../../lib/i18n';
import { deriveBookStatus } from '../../lib/stats';
import type {
  BookRecord,
  CollectionRecord,
  DriveFileItem,
  LibrarySortBy,
  ReaderTheme,
  ReadingSessionRecord,
  ReadingStatus,
  UiLanguage,
} from '../../types/epub';
import { AssignFolderModal } from './AssignFolderModal';
import { BackupModal } from './BackupModal';
import { BookCard } from './BookCard';
import { BookCoverFallback } from './BookCoverFallback';
import { BookMetadataModal } from './BookMetadataModal';
import { CloudLibrarySection } from './CloudLibrarySection';
import { FolderExplorer } from './FolderExplorer';
import { GoogleDriveModal } from './GoogleDriveModal';
import { StatsModal } from './StatsModal';

type HomeTab = 'local' | 'cloud';

const HOME_TAB_STORAGE_KEY = 'folio:home-tab:v1';

function loadInitialHomeTab(): HomeTab {
  if (typeof window === 'undefined') return 'local';
  try {
    const saved = window.sessionStorage.getItem(HOME_TAB_STORAGE_KEY);
    if (saved === 'local' || saved === 'cloud') return saved;
  } catch {
    // Ignorar error de sessionStorage
  }
  return 'local';
}

function hasSavedHomeTab(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const saved = window.sessionStorage.getItem(HOME_TAB_STORAGE_KEY);
    return saved === 'local' || saved === 'cloud';
  } catch {
    return false;
  }
}

type LibraryFilter =
  | { type: 'all' }
  | { type: 'favorites' }
  | { type: 'unfiled' }
  | { type: 'status'; status: ReadingStatus }
  | { type: 'collection'; collectionId: string };

interface LibraryViewProps {
  books: BookRecord[];
  collections: CollectionRecord[];
  sessions: ReadingSessionRecord[];
  isLoading: boolean;
  isImporting: boolean;
  notice: LibraryNotice | null;
  theme: ReaderTheme;
  dailyGoalMinutes: number;
  readingWpm: number;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
  onUpdateGoal: (minutes: number) => void;
  onUpdateWpm: (wpm: number) => void;
  onShowNotice: (notice: LibraryNotice) => void;
  onClearNotice: () => void;
  onToggleLibraryTheme: () => void;
  onImportFiles: (
    files: FileList | File[],
    targetFolderId?: string | null,
  ) => Promise<void>;
  onLoadSampleBook: () => Promise<BookRecord | null>;
  onOpenBook: (bookId: string) => void;
  onOpenCloudBook: (session: CloudBookSession) => void;
  onToggleFavorite: (bookId: string) => Promise<void>;
  onSetBookStatus: (bookId: string, status: ReadingStatus | null) => Promise<void>;
  onSaveBookMetadata: (
    bookId: string,
    patch: Partial<
      Pick<
        BookRecord,
        | 'title'
        | 'author'
        | 'publisher'
        | 'language'
        | 'description'
        | 'coverDataUrl'
        | 'statusOverride'
        | 'collectionIds'
      >
    >,
  ) => Promise<void>;
  onDeleteBook: (bookId: string) => Promise<void>;
  onCreateCollection: (
    name: string,
    parentId?: string | null,
  ) => Promise<CollectionRecord | null>;
  onRenameCollection: (id: string, name: string) => Promise<void>;
  onMoveCollection: (id: string, newParentId: string | null) => Promise<void>;
  onDeleteCollection: (id: string) => Promise<void>;
  onMoveBookToFolder: (bookId: string, folderId: string | null) => Promise<void>;
  onRefreshLibrary: () => Promise<void>;
}

export function LibraryView({
  books,
  collections,
  sessions,
  isLoading,
  isImporting,
  notice,
  theme,
  dailyGoalMinutes,
  readingWpm,
  canInstallPwa,
  onInstallPwa,
  onUpdateGoal,
  onUpdateWpm,
  onShowNotice,
  onClearNotice,
  onToggleLibraryTheme,
  onImportFiles,
  onLoadSampleBook,
  onOpenBook,
  onOpenCloudBook,
  onToggleFavorite,
  onSetBookStatus,
  onSaveBookMetadata,
  onDeleteBook,
  onCreateCollection,
  onRenameCollection,
  onMoveCollection,
  onDeleteCollection,
  onMoveBookToFolder,
  onRefreshLibrary,
}: LibraryViewProps) {
  const { lang, setLang, t } = useI18n();
  const [homeTab, setHomeTab] = useState<HomeTab>(loadInitialHomeTab);
  const hasUserPickedTabRef = useRef(hasSavedHomeTab());

  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<LibrarySortBy>('recent');
  const [activeFilter, setActiveFilter] = useState<LibraryFilter>({ type: 'all' });
  const [includeSubfolders, setIncludeSubfolders] = useState(true);
  const [isDragging, setIsDragging] = useState(false);

  const [bookToDelete, setBookToDelete] = useState<BookRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [editingBook, setEditingBook] = useState<BookRecord | null>(null);
  const [assigningBook, setAssigningBook] = useState<BookRecord | null>(null);
  const [statsOpen, setStatsOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [driveOpen, setDriveOpen] = useState(false);

  const cloud = useCloudLibrary({
    onRefreshLibrary,
    onNotice: onShowNotice,
  });

  // Si la biblioteca local está vacía pero hay libros/carpetas en la nube conectados, abrir la pestaña Nube automáticamente
  useEffect(() => {
    if (
      !hasUserPickedTabRef.current &&
      !isLoading &&
      books.length === 0 &&
      collections.length === 0 &&
      cloud.mode !== null &&
      (cloud.cloudFiles.length > 0 ||
        cloud.cloudFolders.length > 0 ||
        cloud.availableRootFolders.length > 0)
    ) {
      setHomeTab('cloud');
    }
  }, [
    isLoading,
    books.length,
    collections.length,
    cloud.mode,
    cloud.cloudFiles.length,
    cloud.cloudFolders.length,
    cloud.availableRootFolders.length,
  ]);

  const handleSelectHomeTab = (tab: HomeTab) => {
    hasUserPickedTabRef.current = true;
    setHomeTab(tab);
    try {
      window.sessionStorage.setItem(HOME_TAB_STORAGE_KEY, tab);
    } catch {
      // Ignorar error de sessionStorage
    }
  };

  const handleReadFromCloud = async (file: DriveFileItem) => {
    const session = await cloud.openCloudFile(file);
    if (session) {
      onOpenCloudBook(session);
    }
  };

  const [emptyFolderOpen, setEmptyFolderOpen] = useState(false);
  const [emptyFolderInput, setEmptyFolderInput] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragCounterRef = useRef(0);

  const isDarkLibrary = theme === 'dark' || theme === 'night';
  const libraryThemeAttr: ReaderTheme = isDarkLibrary ? 'dark' : 'light';
  const hasDriveFolder = Boolean(cloud.folderId);
  const showHomeTabs =
    cloud.mode !== null ||
    cloud.folderId !== null ||
    books.length > 0 ||
    collections.length > 0;

  const rawActiveFolderId =
    activeFilter.type === 'collection' ? activeFilter.collectionId : null;
  const activeFolderId = useMemo(() => {
    if (!rawActiveFolderId) return null;
    return collections.some((c) => c.id === rawActiveFolderId)
      ? rawActiveFolderId
      : null;
  }, [collections, rawActiveFolderId]);

  useEffect(() => {
    if (rawActiveFolderId && !activeFolderId) {
      setActiveFilter({ type: 'all' });
    }
  }, [rawActiveFolderId, activeFolderId]);

  const collectionPathMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const col of collections) {
      map.set(col.id, formatFolderPath(collections, col.id) || col.name);
    }
    return map;
  }, [collections]);

  useEffect(() => {
    if (!bookToDelete) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isDeleting) {
        setBookToDelete(null);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [bookToDelete, isDeleting]);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void onImportFiles(e.target.files, activeFolderId);
      e.target.value = '';
    }
  };

  const handleDragEnter = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current += 1;
    if (e.dataTransfer?.types?.includes('Files')) {
      setIsDragging(true);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current = 0;
    setIsDragging(false);
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      void onImportFiles(e.dataTransfer.files, activeFolderId);
    }
  };

  const handleDropFilesOnFolder = (files: FileList, folderId: string | null) => {
    dragCounterRef.current = 0;
    setIsDragging(false);
    void onImportFiles(files, folderId);
  };

  const continueBook = useMemo(() => {
    const readBooks = books.filter((b) => b.lastReadAt !== null);
    if (readBooks.length === 0) return null;
    return [...readBooks].sort(
      (a, b) => (b.lastReadAt ?? 0) - (a.lastReadAt ?? 0),
    )[0];
  }, [books]);

  const filteredAndSortedBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const allowedCollectionIds =
      activeFilter.type === 'collection' && activeFolderId
        ? new Set(
            includeSubfolders
              ? getDescendantFolderIds(collections, activeFolderId)
              : [activeFolderId],
          )
        : null;

    const filtered = books.filter((b) => {
      if (
        q &&
        !b.title.toLowerCase().includes(q) &&
        !b.author.toLowerCase().includes(q)
      ) {
        return false;
      }

      if (activeFilter.type === 'favorites') {
        return Boolean(b.isFavorite);
      }
      if (activeFilter.type === 'unfiled') {
        return !b.collectionIds || b.collectionIds.length === 0;
      }
      if (activeFilter.type === 'status') {
        return deriveBookStatus(b) === activeFilter.status;
      }
      if (activeFilter.type === 'collection' && allowedCollectionIds) {
        return Boolean(
          b.collectionIds?.some((id) => allowedCollectionIds.has(id)),
        );
      }
      return true;
    });

    const copy = [...filtered];
    copy.sort((a, b) => {
      switch (sortBy) {
        case 'title':
          return a.title.localeCompare(b.title, lang);
        case 'author':
          return a.author.localeCompare(b.author, lang);
        case 'progress':
          return b.progress - a.progress;
        case 'recent':
        default:
          return (b.lastReadAt ?? b.addedAt) - (a.lastReadAt ?? a.addedAt);
      }
    });
    return copy;
  }, [
    books,
    collections,
    searchQuery,
    sortBy,
    activeFilter,
    activeFolderId,
    includeSubfolders,
    lang,
  ]);

  const hasSampleBook = useMemo(() => books.some((b) => b.isSample), [books]);

  const confirmDelete = async () => {
    if (!bookToDelete) return;
    setIsDeleting(true);
    try {
      await onDeleteBook(bookToDelete.id);
      setBookToDelete(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleEmptyFolderSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!emptyFolderInput.trim()) return;
    const created = await onCreateCollection(emptyFolderInput, null);
    setEmptyFolderInput('');
    setEmptyFolderOpen(false);
    if (created) {
      setActiveFilter({ type: 'collection', collectionId: created.id });
    }
  };

  return (
    <div
      data-reader-theme={libraryThemeAttr}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative min-h-screen transition-colors duration-200"
      style={{
        backgroundColor: isDarkLibrary ? '#141416' : '#f7f6f3',
        color: 'var(--reader-text)',
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".epub,.pdf,.cbz,.txt,.md,.markdown,application/epub+zip,application/pdf"
        multiple
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Encabezado */}
      <header
        className="sticky top-0 z-30 border-b backdrop-blur-md"
        style={{
          backgroundColor: isDarkLibrary
            ? 'rgba(20, 20, 22, 0.85)'
            : 'rgba(247, 246, 243, 0.88)',
          borderColor: 'var(--reader-border)',
        }}
      >
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2.5 px-4 py-3 sm:px-8">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-9 w-9 items-center justify-center rounded-xl shadow-sm"
              style={{
                backgroundColor: isDarkLibrary ? '#27272a' : '#1c1917',
                color: '#fafaf9',
              }}
            >
              <BookOpen className="h-4.5 w-4.5" />
            </div>
            <div>
              <h1 className="text-lg leading-none font-semibold tracking-tight">
                Folio
              </h1>
              <p
                className="mt-0.5 text-[11px]"
                style={{ color: 'var(--reader-text-muted)' }}
              >
                {t('app.tagline')}
              </p>
            </div>
          </div>

          <div className="flex flex-1 items-center justify-end gap-1.5 sm:gap-2">
            {(books.length > 0 || homeTab === 'cloud') && (
              <div className="relative hidden max-w-xs flex-1 lg:block">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2"
                  style={{ color: 'var(--reader-text-muted)' }}
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('library.searchPlaceholder')}
                  aria-label={t('library.searchLabel')}
                  className="w-full rounded-xl border py-1.5 pr-3 pl-8 text-xs transition-colors focus:ring-2 focus:ring-amber-500/40 focus:outline-none"
                  style={{
                    backgroundColor: 'var(--reader-surface-elevated)',
                    borderColor: 'var(--reader-border)',
                    color: 'var(--reader-text)',
                  }}
                />
              </div>
            )}

            {books.length > 1 && homeTab === 'local' && (
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as LibrarySortBy)}
                aria-label={t('library.sortLabel')}
                className="hidden rounded-xl border px-2.5 py-1.5 text-xs font-medium focus:ring-2 focus:ring-amber-500/40 focus:outline-none sm:block"
                style={{
                  backgroundColor: 'var(--reader-surface-elevated)',
                  borderColor: 'var(--reader-border)',
                  color: 'var(--reader-text)',
                }}
              >
                <option value="recent">{t('library.sort.recent')}</option>
                <option value="title">{t('library.sort.title')}</option>
                <option value="author">{t('library.sort.author')}</option>
                <option value="progress">{t('library.sort.progress')}</option>
              </select>
            )}

            {/* Selector de idioma de la interfaz */}
            <div
              className="flex h-8.5 items-center gap-1 rounded-xl border px-2 text-xs"
              style={{
                backgroundColor: 'var(--reader-surface-elevated)',
                borderColor: 'var(--reader-border)',
              }}
              title={t('app.selectLanguage')}
            >
              <Globe
                className="h-3.5 w-3.5 shrink-0"
                style={{ color: 'var(--reader-text-muted)' }}
              />
              <select
                value={lang}
                onChange={(e) => setLang(e.target.value as UiLanguage)}
                aria-label={t('app.selectLanguage')}
                className="cursor-pointer bg-transparent text-xs font-semibold focus:outline-none"
                style={{ color: 'var(--reader-text)' }}
              >
                {UI_LANGUAGES.map((item) => (
                  <option
                    key={item.code}
                    value={item.code}
                    style={{
                      backgroundColor: 'var(--reader-surface-elevated)',
                      color: 'var(--reader-text)',
                    }}
                  >
                    {item.short}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => setDriveOpen(true)}
              title={t('library.driveButton')}
              aria-label={t('library.driveButton')}
              className="relative flex h-8.5 w-8.5 items-center justify-center rounded-xl border transition-colors hover:opacity-80"
              style={{
                backgroundColor: 'var(--reader-surface-elevated)',
                borderColor: 'var(--reader-border)',
              }}
            >
              <Cloud className="h-4 w-4" />
              {hasDriveFolder && (
                <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-emerald-500" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setStatsOpen(true)}
              title={t('library.statsButton')}
              aria-label={t('library.statsButton')}
              className="flex h-8.5 w-8.5 items-center justify-center rounded-xl border transition-colors hover:opacity-80"
              style={{
                backgroundColor: 'var(--reader-surface-elevated)',
                borderColor: 'var(--reader-border)',
              }}
            >
              <BarChart3 className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setBackupOpen(true)}
              title={t('library.backupButton')}
              aria-label={t('library.backupButton')}
              className="flex h-8.5 w-8.5 items-center justify-center rounded-xl border transition-colors hover:opacity-80"
              style={{
                backgroundColor: 'var(--reader-surface-elevated)',
                borderColor: 'var(--reader-border)',
              }}
            >
              <Archive className="h-4 w-4" />
            </button>

            {canInstallPwa && (
              <button
                type="button"
                onClick={onInstallPwa}
                title={t('library.installTitle')}
                className="hidden items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors hover:opacity-85 md:inline-flex"
                style={{
                  backgroundColor: 'var(--reader-surface-elevated)',
                  borderColor: 'var(--reader-border)',
                }}
              >
                <Download className="h-3.5 w-3.5 text-amber-500" />
                {t('library.installButton')}
              </button>
            )}

            <button
              type="button"
              onClick={onToggleLibraryTheme}
              title={
                isDarkLibrary ? t('library.themeLight') : t('library.themeDark')
              }
              aria-label={
                isDarkLibrary ? t('library.themeLight') : t('library.themeDark')
              }
              className="flex h-8.5 w-8.5 items-center justify-center rounded-xl border transition-colors hover:opacity-80"
              style={{
                backgroundColor: 'var(--reader-surface-elevated)',
                borderColor: 'var(--reader-border)',
              }}
            >
              {isDarkLibrary ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4 text-stone-600" />
              )}
            </button>

            {!hasSampleBook && books.length > 0 && (
              <button
                type="button"
                disabled={isImporting}
                onClick={() => void onLoadSampleBook()}
                className="hidden items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors hover:opacity-85 disabled:opacity-50 md:inline-flex"
                style={{
                  backgroundColor: 'var(--reader-surface-elevated)',
                  borderColor: 'var(--reader-border)',
                }}
              >
                <Sparkles className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                {t('library.sampleShort')}
              </button>
            )}

            <button
              type="button"
              disabled={isImporting}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition-all hover:opacity-92 disabled:opacity-60"
              style={{ backgroundColor: 'var(--reader-accent)' }}
            >
              {isImporting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <BookPlus className="h-3.5 w-3.5" />
              )}
              <span>
                {isImporting ? t('library.importing') : t('library.importBook')}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Contenido principal */}
      <main className="mx-auto max-w-7xl px-4 py-7 sm:px-8">
        {notice && (
          <div
            role="status"
            className={`folio-pop-in mb-6 flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs font-medium shadow-sm ${
              notice.type === 'error'
                ? 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200'
            }`}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              onClick={onClearNotice}
              aria-label={t('common.close')}
              className="rounded p-0.5 opacity-70 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Buscador móvil */}
        {(books.length > 0 || homeTab === 'cloud') && (
          <div className="relative mb-5 lg:hidden">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2"
              style={{ color: 'var(--reader-text-muted)' }}
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('library.searchPlaceholder')}
              aria-label={t('library.searchLabel')}
              className="w-full rounded-xl border py-2 pr-3 pl-8 text-xs focus:ring-2 focus:ring-amber-500/40 focus:outline-none"
              style={{
                backgroundColor: 'var(--reader-surface-elevated)',
                borderColor: 'var(--reader-border)',
                color: 'var(--reader-text)',
              }}
            />
          </div>
        )}

        {/* Selector principal en Home: Libros locales | En la nube */}
        {showHomeTabs && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div
              className="inline-flex rounded-2xl border p-1 shadow-xs"
              style={{
                backgroundColor: 'var(--reader-surface-elevated)',
                borderColor: 'var(--reader-border)',
              }}
            >
              <button
                type="button"
                onClick={() => handleSelectHomeTab('local')}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-1.5 text-xs font-semibold transition-all ${
                  homeTab === 'local'
                    ? 'text-white shadow-sm'
                    : 'opacity-75 hover:opacity-100'
                }`}
                style={
                  homeTab === 'local'
                    ? { backgroundColor: 'var(--reader-accent)' }
                    : undefined
                }
              >
                <HardDrive className="h-3.5 w-3.5" />
                <span>{t('home.tabLocal')}</span>
                <span className="rounded-full bg-black/15 px-1.5 py-0.5 text-[10px] tabular-nums dark:bg-white/15">
                  {books.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleSelectHomeTab('cloud')}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-1.5 text-xs font-semibold transition-all ${
                  homeTab === 'cloud'
                    ? 'text-white shadow-sm'
                    : 'opacity-75 hover:opacity-100'
                }`}
                style={
                  homeTab === 'cloud'
                    ? { backgroundColor: 'var(--reader-accent)' }
                    : undefined
                }
              >
                <Cloud className="h-3.5 w-3.5" />
                <span>{t('home.tabCloud')}</span>
                {hasDriveFolder && (
                  <span className="rounded-full bg-black/15 px-1.5 py-0.5 text-[10px] tabular-nums dark:bg-white/15">
                    {cloud.isLoadingCloud && cloud.cloudFiles.length === 0
                      ? '...'
                      : cloud.cloudFiles.length}
                  </span>
                )}
              </button>
            </div>

            {cloud.folderName && (
              <span
                className="hidden items-center gap-1.5 text-xs sm:inline-flex"
                style={{ color: 'var(--reader-text-muted)' }}
              >
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                Google Drive: <strong>{cloud.folderName}</strong>
              </span>
            )}
          </div>
        )}

        {homeTab === 'cloud' ? (
          <CloudLibrarySection
            books={books}
            mode={cloud.mode}
            folderId={cloud.folderId}
            folderName={cloud.folderName}
            availableRootFolders={cloud.availableRootFolders}
            cloudFiles={cloud.cloudFiles}
            cloudFolders={cloud.cloudFolders}
            isLoadingCloud={cloud.isLoadingCloud}
            cloudError={cloud.cloudError}
            downloadingIds={cloud.downloadingIds}
            openingIds={cloud.openingIds}
            bulkProgress={cloud.bulkProgress}
            searchQuery={searchQuery}
            onSelectCloudFolder={cloud.selectCloudFolder}
            onRefreshCloud={cloud.refreshCloud}
            onReadFromCloud={handleReadFromCloud}
            onDownloadOnly={async (file) => {
              await cloud.downloadCloudFile(file);
            }}
            onDownloadBatch={cloud.downloadCloudFilesBatch}
            onCancelBulk={cloud.cancelBulkDownload}
            onOpenLocalBook={onOpenBook}
            onOpenDriveSettings={() => setDriveOpen(true)}
          />
        ) : isLoading ? (
          <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3">
            <Loader2
              className="h-7 w-7 animate-spin"
              style={{ color: 'var(--reader-accent)' }}
            />
            <p
              className="text-sm"
              style={{ color: 'var(--reader-text-muted)' }}
            >
              {t('app.loadingLibrary')}
            </p>
          </div>
        ) : books.length === 0 && collections.length === 0 ? (
          <section
            className="mx-auto mt-6 flex max-w-2xl flex-col items-center rounded-3xl border border-dashed px-6 py-14 text-center shadow-sm sm:px-12"
            style={{
              backgroundColor: 'var(--reader-surface-elevated)',
              borderColor: 'var(--reader-border)',
            }}
          >
            <div
              className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl"
              style={{
                backgroundColor: isDarkLibrary
                  ? 'rgba(245, 158, 11, 0.14)'
                  : 'rgba(180, 83, 9, 0.08)',
                color: 'var(--reader-accent)',
              }}
            >
              <Upload className="h-7 w-7" />
            </div>
            <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">
              {t('library.emptyTitle')}
            </h2>
            <p
              className="mt-2.5 max-w-md text-sm leading-relaxed"
              style={{ color: 'var(--reader-text-muted)' }}
            >
              {t('library.emptyBody')}
            </p>

            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                disabled={isImporting}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:opacity-92 disabled:opacity-60"
                style={{ backgroundColor: 'var(--reader-accent)' }}
              >
                <BookPlus className="h-4 w-4" />
                {t('library.importBook')}
              </button>

              <button
                type="button"
                disabled={isImporting}
                onClick={() => void onLoadSampleBook()}
                className="inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium transition-colors hover:opacity-85 disabled:opacity-50"
                style={{
                  backgroundColor: 'var(--reader-pill)',
                  borderColor: 'var(--reader-border)',
                }}
              >
                <Sparkles className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                {t('library.sampleLong')}
              </button>

              <button
                type="button"
                onClick={() => setEmptyFolderOpen((prev) => !prev)}
                className="inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium transition-colors hover:opacity-85"
                style={{
                  backgroundColor: 'var(--reader-pill)',
                  borderColor: 'var(--reader-border)',
                }}
              >
                <FolderPlus className="h-4 w-4 text-amber-500" />
                {t('library.createFoldersBtn')}
              </button>

              {cloud.mode !== null && (
                <button
                  type="button"
                  onClick={() => handleSelectHomeTab('cloud')}
                  className="inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium transition-colors hover:opacity-85"
                  style={{
                    backgroundColor: 'var(--reader-pill)',
                    borderColor: 'var(--reader-border)',
                  }}
                >
                  <Cloud className="h-4 w-4 text-amber-500" />
                  {t('library.viewCloudBtn')}
                </button>
              )}
            </div>

            {emptyFolderOpen && (
              <form
                onSubmit={(e) => void handleEmptyFolderSubmit(e)}
                className="mt-5 flex w-full max-w-md items-center gap-2"
              >
                <input
                  type="text"
                  autoFocus
                  value={emptyFolderInput}
                  onChange={(e) => setEmptyFolderInput(e.target.value)}
                  placeholder={t('library.createFoldersPlaceholder')}
                  className="min-w-0 flex-1 rounded-xl border px-3 py-2 text-xs focus:ring-2 focus:ring-amber-500/40 focus:outline-none"
                  style={{
                    backgroundColor: 'var(--reader-pill)',
                    borderColor: 'var(--reader-border)',
                    color: 'var(--reader-text)',
                  }}
                />
                <button
                  type="submit"
                  disabled={!emptyFolderInput.trim()}
                  className="rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                  style={{ backgroundColor: 'var(--reader-accent)' }}
                >
                  {t('common.create')}
                </button>
              </form>
            )}
          </section>
        ) : (
          <>
            {/* Banner Continuar leyendo */}
            {continueBook &&
              !searchQuery.trim() &&
              activeFilter.type === 'all' && (
                <section
                  className="mb-8 flex flex-col items-start justify-between gap-5 rounded-2xl border p-4 shadow-sm sm:flex-row sm:items-center sm:p-5"
                  style={{
                    backgroundColor: 'var(--reader-surface-elevated)',
                    borderColor: 'var(--reader-border)',
                  }}
                >
                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => onOpenBook(continueBook.id)}
                      className="h-24 w-16 shrink-0 overflow-hidden rounded-md border shadow-sm transition-transform hover:scale-[1.02]"
                      style={{ borderColor: 'var(--reader-border)' }}
                    >
                      {continueBook.coverDataUrl ? (
                        <img
                          src={continueBook.coverDataUrl}
                          alt={continueBook.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <BookCoverFallback
                          title={continueBook.title}
                          author={continueBook.author}
                        />
                      )}
                    </button>

                    <div className="min-w-0">
                      <span
                        className="text-[11px] font-semibold tracking-wider uppercase"
                        style={{ color: 'var(--reader-accent)' }}
                      >
                        {t('library.continueReading')}
                      </span>
                      <h2 className="mt-0.5 line-clamp-1 text-base font-semibold tracking-tight sm:text-lg">
                        {continueBook.title}
                      </h2>
                      <p
                        className="line-clamp-1 text-xs"
                        style={{ color: 'var(--reader-text-muted)' }}
                      >
                        {continueBook.author}
                        {continueBook.currentChapter
                          ? ` · ${continueBook.currentChapter}`
                          : ''}
                      </p>

                      <div className="mt-2.5 flex items-center gap-3">
                        <div
                          className="h-1.5 w-36 overflow-hidden rounded-full sm:w-48"
                          style={{ backgroundColor: 'var(--reader-pill)' }}
                        >
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${Math.round(continueBook.progress * 100)}%`,
                              backgroundColor: 'var(--reader-accent)',
                            }}
                          />
                        </div>
                        <span
                          className="text-xs font-medium"
                          style={{ color: 'var(--reader-text-muted)' }}
                        >
                          {Math.round(continueBook.progress * 100)}% ·{' '}
                          {formatRelativeDate(continueBook.lastReadAt, lang)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenBook(continueBook.id)}
                    className="w-full shrink-0 rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-sm transition-opacity hover:opacity-92 sm:w-auto"
                    style={{ backgroundColor: 'var(--reader-accent)' }}
                  >
                    {t('library.continueAction')}
                  </button>
                </section>
              )}

            {/* Barra de estados */}
            <div className="mb-4 flex flex-wrap items-center gap-1.5">
              {(
                [
                  {
                    key: 'all',
                    label: t('filter.all'),
                    filter: { type: 'all' as const },
                  },
                  {
                    key: 'favorites',
                    label: t('filter.favorites'),
                    filter: { type: 'favorites' as const },
                    icon: Heart,
                  },
                  {
                    key: 'reading',
                    label: t('filter.reading'),
                    filter: {
                      type: 'status' as const,
                      status: 'reading' as const,
                    },
                  },
                  {
                    key: 'unread',
                    label: t('filter.unread'),
                    filter: {
                      type: 'status' as const,
                      status: 'unread' as const,
                    },
                  },
                  {
                    key: 'finished',
                    label: t('filter.finished'),
                    filter: {
                      type: 'status' as const,
                      status: 'finished' as const,
                    },
                  },
                  ...(collections.length > 0
                    ? [
                        {
                          key: 'unfiled',
                          label: t('filter.unfiled'),
                          filter: { type: 'unfiled' as const },
                        },
                      ]
                    : []),
                ]
              ).map((pill) => {
                const isActive =
                  activeFilter.type === pill.filter.type &&
                  (pill.filter.type !== 'status' ||
                    (activeFilter.type === 'status' &&
                      activeFilter.status === pill.filter.status));
                const Icon = pill.icon;
                return (
                  <button
                    key={pill.key}
                    type="button"
                    onClick={() => setActiveFilter(pill.filter)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-all ${
                      isActive ? 'text-white shadow-xs' : 'opacity-80 hover:opacity-100'
                    }`}
                    style={{
                      backgroundColor: isActive
                        ? 'var(--reader-accent)'
                        : 'var(--reader-surface-elevated)',
                      borderColor: isActive
                        ? 'var(--reader-accent)'
                        : 'var(--reader-border)',
                    }}
                  >
                    {Icon && <Icon className="h-3 w-3" />}
                    {pill.label}
                  </button>
                );
              })}
            </div>

            {/* Explorador jerárquico de carpetas y subcarpetas */}
            <FolderExplorer
              collections={collections}
              books={books}
              activeFolderId={activeFolderId}
              includeSubfolders={includeSubfolders}
              onSelectFolder={(folderId) =>
                setActiveFilter(
                  folderId
                    ? { type: 'collection', collectionId: folderId }
                    : { type: 'all' },
                )
              }
              onToggleIncludeSubfolders={setIncludeSubfolders}
              onCreateFolder={onCreateCollection}
              onRenameFolder={onRenameCollection}
              onMoveFolder={onMoveCollection}
              onDeleteFolder={onDeleteCollection}
              onDropBookOnFolder={(bookId, folderId) =>
                void onMoveBookToFolder(bookId, folderId)
              }
              onDropFilesOnFolder={handleDropFilesOnFolder}
            />

            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-sm font-semibold tracking-tight">
                {searchQuery.trim()
                  ? t('library.resultsCount', {
                      count: filteredAndSortedBooks.length,
                    })
                  : activeFolderId
                    ? `${collectionPathMap.get(activeFolderId) ?? t('folders.root')} (${filteredAndSortedBooks.length})`
                    : t('library.showingCount', {
                        shown: filteredAndSortedBooks.length,
                        total: books.length,
                      })}
              </h2>
              <span
                className="hidden text-xs sm:inline"
                style={{ color: 'var(--reader-text-muted)' }}
              >
                {t('library.dragHint')}
              </span>
            </div>

            {filteredAndSortedBooks.length === 0 ? (
              <div
                className="rounded-2xl border py-12 text-center"
                style={{
                  backgroundColor: 'var(--reader-surface-elevated)',
                  borderColor: 'var(--reader-border)',
                }}
              >
                <p className="text-sm font-medium">
                  {books.length === 0
                    ? t('library.noBooksYet')
                    : activeFolderId
                      ? t('library.noBooksFolder')
                      : t('library.noBooksFilter')}
                </p>
                <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
                  {activeFolderId && (
                    <button
                      type="button"
                      disabled={isImporting}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold text-white"
                      style={{ backgroundColor: 'var(--reader-accent)' }}
                    >
                      <BookPlus className="h-3.5 w-3.5" />
                      {t('library.importHere')}
                    </button>
                  )}
                  {activeFilter.type !== 'all' || searchQuery.trim() ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setActiveFilter({ type: 'all' });
                      }}
                      className="text-xs font-semibold hover:underline"
                      style={{ color: 'var(--reader-accent)' }}
                    >
                      {t('library.showAllBooks')}
                    </button>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                {filteredAndSortedBooks.map((book) => {
                  const folderPaths = (book.collectionIds ?? [])
                    .map((id) => {
                      const label = collectionPathMap.get(id);
                      return label ? { id, label } : null;
                    })
                    .filter((item): item is { id: string; label: string } =>
                      Boolean(item),
                    );

                  return (
                    <BookCard
                      key={book.id}
                      book={book}
                      folderPaths={folderPaths}
                      onOpen={onOpenBook}
                      onToggleFavorite={(id) => void onToggleFavorite(id)}
                      onEditMetadata={setEditingBook}
                      onAssignFolders={setAssigningBook}
                      onSelectFolder={(folderId) =>
                        setActiveFilter({
                          type: 'collection',
                          collectionId: folderId,
                        })
                      }
                      onSetStatus={(id, st) => void onSetBookStatus(id, st)}
                      onRequestDelete={setBookToDelete}
                    />
                  );
                })}
              </div>
            )}
          </>
        )}
      </main>

      {/* Overlay de Drag & Drop */}
      {isDragging && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-6 backdrop-blur-sm">
          <div
            className="flex max-w-md flex-col items-center rounded-3xl border-2 border-dashed px-10 py-12 text-center shadow-2xl"
            style={{
              backgroundColor: 'var(--reader-surface-elevated)',
              borderColor: 'var(--reader-accent)',
              color: 'var(--reader-text)',
            }}
          >
            <Upload
              className="mb-3 h-10 w-10"
              style={{ color: 'var(--reader-accent)' }}
            />
            <p className="text-base font-semibold">
              {t('library.dropTitle')}
            </p>
            <p
              className="mt-1 text-xs"
              style={{ color: 'var(--reader-text-muted)' }}
            >
              {activeFolderId
                ? t('library.dropIntoFolder', {
                    folder:
                      collectionPathMap.get(activeFolderId) ??
                      t('folders.root'),
                  })
                : t('library.dropFormats')}
            </p>
          </div>
        </div>
      )}

      <BookMetadataModal
        book={editingBook}
        collections={collections}
        onCreateCollection={onCreateCollection}
        onSave={onSaveBookMetadata}
        onClose={() => setEditingBook(null)}
      />

      <AssignFolderModal
        book={assigningBook}
        collections={collections}
        onCreateCollection={onCreateCollection}
        onSave={(bookId, collectionIds) =>
          onSaveBookMetadata(bookId, { collectionIds })
        }
        onClose={() => setAssigningBook(null)}
      />

      <StatsModal
        open={statsOpen}
        books={books}
        sessions={sessions}
        dailyGoalMinutes={dailyGoalMinutes}
        readingWpm={readingWpm}
        onUpdateGoal={onUpdateGoal}
        onUpdateWpm={onUpdateWpm}
        onClose={() => setStatsOpen(false)}
      />

      <BackupModal
        open={backupOpen}
        onRestored={onRefreshLibrary}
        onClose={() => setBackupOpen(false)}
      />

      <GoogleDriveModal
        open={driveOpen}
        books={books}
        collections={collections}
        onRefreshLibrary={onRefreshLibrary}
        onConfigChanged={() => {
          void cloud.refreshCloud();
        }}
        onClose={() => {
          setDriveOpen(false);
          void cloud.refreshCloud();
        }}
      />

      {/* Modal de confirmación de eliminación */}
      {bookToDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-book-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => !isDeleting && setBookToDelete(null)}
        >
          <div
            className="folio-pop-in w-full max-w-sm rounded-2xl border p-5 shadow-2xl"
            style={{
              backgroundColor: 'var(--reader-surface-elevated)',
              borderColor: 'var(--reader-border)',
              color: 'var(--reader-text)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="delete-book-title" className="text-base font-semibold">
              {t('deleteBook.title')}
            </h3>
            <p
              className="mt-2 text-xs leading-relaxed"
              style={{ color: 'var(--reader-text-muted)' }}
            >
              {t('deleteBook.body', {
                title: bookToDelete.title,
                size: formatFileSize(bookToDelete.fileSize),
              })}
            </p>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setBookToDelete(null)}
                className="rounded-xl border px-3.5 py-1.5 text-xs font-medium transition-colors hover:opacity-80"
                style={{ borderColor: 'var(--reader-border)' }}
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void confirmDelete()}
                className="rounded-xl bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-60"
              >
                {isDeleting ? t('common.deleting') : t('common.delete')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
