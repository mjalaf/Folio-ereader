import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LibraryView } from './components/library/LibraryView';
import { ComicReaderView } from './components/reader/ComicReaderView';
import { PdfReaderView } from './components/reader/PdfReaderView';
import { ReaderView } from './components/reader/ReaderView';
import { saveCloudSessionToLocalLibrary } from './db/repository';
import { useLibrary } from './hooks/useLibrary';
import { useReaderSettings } from './hooks/useReaderSettings';
import {
  getCloudSession,
  makeCloudBookId,
  resolveCloudSessionById,
  type CloudBookSession,
} from './lib/cloudReader';
import { useI18n } from './lib/i18n';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type AppRoute =
  | { kind: 'library' }
  | { kind: 'local'; bookId: string }
  | { kind: 'cloud'; driveFileId: string; fileName: string | null };

function parseRouteFromHash(): AppRoute {
  if (typeof window === 'undefined') return { kind: 'library' };
  const rawHash = window.location.hash || '';
  const qIndex = rawHash.indexOf('?');
  const pathPart = qIndex >= 0 ? rawHash.slice(0, qIndex) : rawHash;
  const queryPart = qIndex >= 0 ? rawHash.slice(qIndex + 1) : '';

  const localMatch = pathPart.match(/^#\/book\/(.+)$/);
  if (localMatch) {
    return { kind: 'local', bookId: decodeURIComponent(localMatch[1]) };
  }

  const cloudMatch = pathPart.match(/^#\/cloud\/(.+)$/);
  if (cloudMatch) {
    const params = new URLSearchParams(queryPart);
    const rawName = params.get('name');
    return {
      kind: 'cloud',
      driveFileId: decodeURIComponent(cloudMatch[1]),
      fileName: rawName ? rawName : null,
    };
  }

  return { kind: 'library' };
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(parseRouteFromHash);
  const [activeCloudSession, setActiveCloudSession] =
    useState<CloudBookSession | null>(() => {
      const initial = parseRouteFromHash();
      return initial.kind === 'cloud'
        ? getCloudSession(makeCloudBookId(initial.driveFileId))
        : null;
    });
  const [isLoadingCloudBook, setIsLoadingCloudBook] = useState(false);
  const [cloudBookError, setCloudBookError] = useState<string | null>(null);
  const [isSavingCloudOffline, setIsSavingCloudOffline] = useState(false);

  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);

  const { t } = useI18n();
  const tRef = useRef(t);
  tRef.current = t;
  const { settings, updateSettings, resetSettings } = useReaderSettings();
  const {
    books,
    collections,
    sessions,
    isLoading,
    isImporting,
    notice,
    showNotice,
    clearNotice,
    refreshBooks,
    importFiles,
    loadSampleBook,
    removeBook,
    toggleFavorite,
    setBookStatus,
    saveBookMetadata,
    createCollection,
    renameCollection,
    moveCollection,
    deleteCollection,
    moveBookToFolder,
  } = useLibrary();

  useEffect(() => {
    const onHashChange = () => {
      const next = parseRouteFromHash();
      setRoute(next);
      if (next.kind === 'library') {
        void refreshBooks();
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [refreshBooks]);

  useEffect(() => {
    if (route.kind !== 'cloud') {
      setActiveCloudSession(null);
      setIsLoadingCloudBook(false);
      setCloudBookError(null);
      return;
    }

    const cached = getCloudSession(makeCloudBookId(route.driveFileId));
    if (cached) {
      setActiveCloudSession(cached);
      setIsLoadingCloudBook(false);
      setCloudBookError(null);
      return;
    }

    const controller = new AbortController();
    setActiveCloudSession(null);
    setIsLoadingCloudBook(true);
    setCloudBookError(null);

    void resolveCloudSessionById(
      route.driveFileId,
      route.fileName,
      controller.signal,
    )
      .then((session) => {
        if (controller.signal.aborted) return;
        setActiveCloudSession(session);
        setIsLoadingCloudBook(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setCloudBookError(
          err instanceof Error ? err.message : tRef.current('cloud.loadError'),
        );
        setIsLoadingCloudBook(false);
      });

    return () => controller.abort();
  }, [route]);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () =>
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  const openBook = useCallback((bookId: string) => {
    window.location.hash = `#/book/${encodeURIComponent(bookId)}`;
    setRoute({ kind: 'local', bookId });
  }, []);

  const openCloudBook = useCallback((session: CloudBookSession) => {
    setActiveCloudSession(session);
    setCloudBookError(null);
    setIsLoadingCloudBook(false);
    window.location.hash = `#/cloud/${encodeURIComponent(session.driveFile.id)}?name=${encodeURIComponent(session.driveFile.name)}`;
    setRoute({
      kind: 'cloud',
      driveFileId: session.driveFile.id,
      fileName: session.driveFile.name,
    });
  }, []);

  const closeBook = useCallback(() => {
    if (window.location.hash) {
      window.location.hash = '#/';
    }
    setRoute({ kind: 'library' });
    setActiveCloudSession(null);
    setCloudBookError(null);
    void refreshBooks();
  }, [refreshBooks]);

  const handleSaveActiveCloudOffline = useCallback(async () => {
    if (!activeCloudSession || isSavingCloudOffline) return;
    setIsSavingCloudOffline(true);
    try {
      const saved = await saveCloudSessionToLocalLibrary(
        activeCloudSession.book.id,
      );
      setActiveCloudSession((prev) =>
        prev
          ? {
              ...prev,
              savedLocalBookId: saved.id,
              book: {
                ...prev.book,
                driveFileId: saved.driveFileId ?? prev.book.driveFileId,
              },
            }
          : null,
      );
      void refreshBooks();
      showNotice({
        type: 'info',
        text: `"${saved.title}" guardado en tu biblioteca local.`,
      });
    } catch (err) {
      showNotice({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'No se pudo guardar el libro en tu biblioteca local.',
      });
    } finally {
      setIsSavingCloudOffline(false);
    }
  }, [activeCloudSession, isSavingCloudOffline, refreshBooks, showNotice]);

  const handleToggleLibraryTheme = useCallback(() => {
    const isDark = settings.theme === 'dark' || settings.theme === 'night';
    updateSettings({ theme: isDark ? 'light' : 'dark' });
  }, [settings.theme, updateSettings]);

  const handleInstallPwa = useCallback(async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  }, [installPrompt]);

  const activeLocalBook = useMemo(() => {
    if (route.kind !== 'local') return null;
    return books.find((b) => b.id === route.bookId) ?? null;
  }, [books, route]);

  const isCloudSavedOffline = useMemo(() => {
    if (!activeCloudSession) return false;
    if (activeCloudSession.savedLocalBookId) return true;
    return books.some(
      (b) => b.driveFileId === activeCloudSession.driveFile.id,
    );
  }, [activeCloudSession, books]);

  if (route.kind !== 'library') {
    const isCloudRoute = route.kind === 'cloud';
    const activeBookId = isCloudRoute
      ? makeCloudBookId(route.driveFileId)
      : route.bookId;
    const activeBook = isCloudRoute
      ? (activeCloudSession?.book ?? null)
      : activeLocalBook;

    if (isCloudRoute && cloudBookError) {
      return (
        <div
          data-reader-theme={settings.theme}
          className="flex h-screen w-screen flex-col items-center justify-center gap-4 px-6 text-center"
          style={{
            backgroundColor: 'var(--reader-bg)',
            color: 'var(--reader-text)',
          }}
        >
          <p className="max-w-md text-sm font-medium">{cloudBookError}</p>
          <button
            type="button"
            onClick={closeBook}
            className="rounded-xl px-4 py-2 text-xs font-semibold text-white"
            style={{ backgroundColor: 'var(--reader-accent)' }}
          >
            {t('reader.backToLibrary')}
          </button>
        </div>
      );
    }

    if (
      (isCloudRoute && (isLoadingCloudBook || !activeCloudSession)) ||
      (!isCloudRoute && isLoading && !activeBook)
    ) {
      return (
        <div
          data-reader-theme={settings.theme}
          className="flex h-screen w-screen items-center justify-center text-sm"
          style={{
            backgroundColor: 'var(--reader-bg)',
            color: 'var(--reader-text-muted)',
          }}
        >
          {isCloudRoute ? t('cloud.loadingBook') : t('app.openingBook')}
        </div>
      );
    }

    const cloudReaderProps = isCloudRoute
      ? {
          isCloudOnly: true,
          isSavedOffline: isCloudSavedOffline,
          isSavingOffline: isSavingCloudOffline,
          onSaveOffline: () => void handleSaveActiveCloudOffline(),
        }
      : {};

    if (activeBook?.format === 'cbz') {
      return (
        <ComicReaderView
          bookId={activeBookId}
          settings={settings}
          onUpdateSettings={updateSettings}
          onBackToLibrary={closeBook}
          {...cloudReaderProps}
        />
      );
    }

    if (activeBook?.format === 'pdf') {
      return (
        <PdfReaderView
          bookId={activeBookId}
          settings={settings}
          onUpdateSettings={updateSettings}
          onResetSettings={resetSettings}
          onBackToLibrary={closeBook}
          {...cloudReaderProps}
        />
      );
    }

    return (
      <ReaderView
        bookId={activeBookId}
        settings={settings}
        onUpdateSettings={updateSettings}
        onResetSettings={resetSettings}
        onBackToLibrary={closeBook}
        {...cloudReaderProps}
      />
    );
  }

  return (
    <LibraryView
      books={books}
      collections={collections}
      sessions={sessions}
      isLoading={isLoading}
      isImporting={isImporting}
      notice={notice}
      theme={settings.theme}
      dailyGoalMinutes={settings.dailyGoalMinutes}
      readingWpm={settings.readingWpm}
      canInstallPwa={Boolean(installPrompt)}
      onInstallPwa={() => void handleInstallPwa()}
      onUpdateGoal={(dailyGoalMinutes) => updateSettings({ dailyGoalMinutes })}
      onUpdateWpm={(readingWpm) => updateSettings({ readingWpm })}
      onShowNotice={showNotice}
      onClearNotice={clearNotice}
      onToggleLibraryTheme={handleToggleLibraryTheme}
      onImportFiles={importFiles}
      onLoadSampleBook={loadSampleBook}
      onOpenBook={openBook}
      onOpenCloudBook={openCloudBook}
      onToggleFavorite={toggleFavorite}
      onSetBookStatus={setBookStatus}
      onSaveBookMetadata={saveBookMetadata}
      onDeleteBook={removeBook}
      onCreateCollection={createCollection}
      onRenameCollection={renameCollection}
      onMoveCollection={moveCollection}
      onDeleteCollection={deleteCollection}
      onMoveBookToFolder={moveBookToFolder}
      onRefreshLibrary={refreshBooks}
    />
  );
}
