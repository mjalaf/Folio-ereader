import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  ChevronRight,
  Cloud,
  Folder,
  FolderOpen,
  Layers,
  Loader2,
  RefreshCw,
  Settings2,
} from 'lucide-react';
import {
  loadAllCloudProgress,
  type CloudProgressEntry,
} from '../../lib/cloudReader';
import {
  createLocalBookMatcher,
  getCloudBookDisplayMeta,
  getCloudBooksAtPath,
  getCloudSubfoldersAtPath,
} from '../../lib/cloudTree';
import { formatFileSize, formatProgressLabel } from '../../lib/formatters';
import type { DriveFolderSummary } from '../../lib/googleDrive';
import { useI18n } from '../../lib/i18n';
import type {
  BookRecord,
  DriveFileItem,
  DriveFolderItem,
} from '../../types/epub';
import { BookCoverFallback } from './BookCoverFallback';

const CLOUD_PATH_STORAGE_KEY = 'folio:cloud-path:v1';

function loadSavedCloudPath(folderId: string | null): string[] {
  if (typeof window === 'undefined' || !folderId) return [];
  try {
    const raw = window.sessionStorage.getItem(CLOUD_PATH_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { folderId?: string; path?: unknown };
    if (parsed.folderId === folderId && Array.isArray(parsed.path)) {
      return parsed.path.filter((s): s is string => typeof s === 'string');
    }
  } catch {
    // Ignorar error de sessionStorage
  }
  return [];
}

function saveCloudPath(folderId: string | null, path: string[]): void {
  if (typeof window === 'undefined' || !folderId) return;
  try {
    window.sessionStorage.setItem(
      CLOUD_PATH_STORAGE_KEY,
      JSON.stringify({ folderId, path }),
    );
  } catch {
    // Ignorar error de sessionStorage
  }
}

interface CloudLibrarySectionProps {
  books: BookRecord[];
  mode: 'server' | 'oauth' | null;
  folderId: string | null;
  folderName: string | null;
  availableRootFolders: DriveFolderSummary[];
  cloudFiles: DriveFileItem[];
  cloudFolders: DriveFolderItem[];
  isLoadingCloud: boolean;
  cloudError: string | null;
  downloadingIds: Set<string>;
  openingIds: Set<string>;
  bulkProgress: { done: number; total: number; label: string } | null;
  searchQuery: string;
  onSelectCloudFolder: (folder: DriveFolderSummary) => Promise<void>;
  onRefreshCloud: () => Promise<void>;
  onReadFromCloud: (file: DriveFileItem) => Promise<void>;
  onDownloadOnly: (file: DriveFileItem) => Promise<void>;
  onDownloadBatch: (files: DriveFileItem[]) => Promise<number>;
  onCancelBulk: () => void;
  onOpenLocalBook: (bookId: string) => void;
  onOpenDriveSettings: () => void;
}

export function CloudLibrarySection({
  books,
  mode,
  folderId,
  folderName,
  availableRootFolders,
  cloudFiles,
  cloudFolders,
  isLoadingCloud,
  cloudError,
  downloadingIds,
  openingIds,
  bulkProgress,
  searchQuery,
  onSelectCloudFolder,
  onRefreshCloud,
  onReadFromCloud,
  onDownloadOnly,
  onDownloadBatch,
  onCancelBulk,
  onOpenLocalBook,
  onOpenDriveSettings,
}: CloudLibrarySectionProps) {
  const { lang, t } = useI18n();
  const [currentPath, setCurrentPath] = useState<string[]>(() =>
    loadSavedCloudPath(folderId),
  );
  const [includeSubfolders, setIncludeSubfolders] = useState(true);
  const [cloudProgressMap, setCloudProgressMap] = useState<
    Record<string, CloudProgressEntry>
  >(() => loadAllCloudProgress());

  useEffect(() => {
    setCurrentPath(loadSavedCloudPath(folderId));
  }, [folderId]);

  useEffect(() => {
    setCloudProgressMap(loadAllCloudProgress());
  }, [cloudFiles, books]);

  const navigatePath = (nextPath: string[]) => {
    setCurrentPath(nextPath);
    saveCloudPath(folderId, nextPath);
  };

  const matchLocalBook = useMemo(() => createLocalBookMatcher(books), [books]);

  const subfolders = useMemo(
    () => getCloudSubfoldersAtPath(cloudFiles, cloudFolders, currentPath, lang),
    [cloudFiles, cloudFolders, currentPath, lang],
  );

  const visibleBooks = useMemo(
    () =>
      getCloudBooksAtPath(
        cloudFiles,
        currentPath,
        includeSubfolders,
        searchQuery,
      ),
    [cloudFiles, currentPath, includeSubfolders, searchQuery],
  );

  const pendingInView = useMemo(
    () => visibleBooks.filter((file) => !matchLocalBook(file)),
    [visibleBooks, matchLocalBook],
  );

  // Sin conexión ni carpeta vinculada todavía
  if ((!mode || !folderId) && !isLoadingCloud) {
    if (mode === 'server' && availableRootFolders.length > 0) {
      return (
        <section
          className="rounded-2xl border p-5"
          style={{
            backgroundColor: 'var(--reader-surface-elevated)',
            borderColor: 'var(--reader-border)',
          }}
        >
          <h2 className="text-base font-semibold">
            {t('cloud.pickSharedTitle')}
          </h2>
          <p
            className="mt-1 text-xs leading-relaxed"
            style={{ color: 'var(--reader-text-muted)' }}
          >
            {t('cloud.pickSharedBody')}
          </p>

          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3">
            {availableRootFolders.map((folder) => (
              <button
                key={folder.id}
                type="button"
                onClick={() => void onSelectCloudFolder(folder)}
                className="flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition-all hover:border-amber-500/50"
                style={{
                  backgroundColor: 'var(--reader-pill)',
                  borderColor: 'var(--reader-border)',
                }}
              >
                <Folder className="h-5 w-5 shrink-0 fill-amber-500/20 text-amber-500" />
                <span className="truncate text-xs font-semibold">
                  {folder.name}
                </span>
              </button>
            ))}
          </div>
        </section>
      );
    }

    return (
      <section
        className="mx-auto mt-4 flex max-w-xl flex-col items-center rounded-3xl border border-dashed px-6 py-12 text-center"
        style={{
          backgroundColor: 'var(--reader-surface-elevated)',
          borderColor: 'var(--reader-border)',
        }}
      >
        <div
          className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl"
          style={{
            backgroundColor: 'var(--reader-pill)',
            color: 'var(--reader-accent)',
          }}
        >
          <Cloud className="h-7 w-7" />
        </div>
        <h2 className="text-lg font-semibold">{t('cloud.connectTitle')}</h2>
        <p
          className="mt-2 max-w-md text-xs leading-relaxed"
          style={{ color: 'var(--reader-text-muted)' }}
        >
          {t('cloud.connectBody')}
        </p>
        <button
          type="button"
          onClick={onOpenDriveSettings}
          className="mt-5 inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold text-white"
          style={{ backgroundColor: 'var(--reader-accent)' }}
        >
          <Cloud className="h-4 w-4" />
          {t('cloud.connectBtn')}
        </button>
      </section>
    );
  }

  return (
    <div>
      {/* Explorador de carpetas en Google Drive */}
      <section
        className="mb-6 rounded-2xl border p-3.5 sm:p-4"
        style={{
          backgroundColor: 'var(--reader-surface-elevated)',
          borderColor: 'var(--reader-border)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Breadcrumbs */}
          <nav
            aria-label={folderName ?? 'Google Drive'}
            className="flex flex-wrap items-center gap-1 text-xs"
          >
            <button
              type="button"
              onClick={() => navigatePath([])}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/10 ${
                currentPath.length === 0 ? 'font-semibold' : 'opacity-75'
              }`}
              style={
                currentPath.length === 0
                  ? { color: 'var(--reader-accent)' }
                  : undefined
              }
            >
              <Cloud className="h-3.5 w-3.5 text-amber-500" />
              <span>{folderName || t('drive.linkedFolderFallback')}</span>
            </button>

            {currentPath.map((segment, index) => {
              const isLast = index === currentPath.length - 1;
              return (
                <span
                  key={`${segment}-${index}`}
                  className="inline-flex items-center gap-1"
                >
                  <ChevronRight className="h-3.5 w-3.5 opacity-45" />
                  <button
                    type="button"
                    onClick={() =>
                      navigatePath(currentPath.slice(0, index + 1))
                    }
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 transition-colors hover:bg-black/5 dark:hover:bg-white/10 ${
                      isLast ? 'font-semibold' : 'opacity-80'
                    }`}
                    style={
                      isLast ? { color: 'var(--reader-accent)' } : undefined
                    }
                  >
                    {isLast && <FolderOpen className="h-3.5 w-3.5" />}
                    <span>{segment}</span>
                  </button>
                </span>
              );
            })}
          </nav>

          {/* Controles */}
          <div className="flex flex-wrap items-center gap-1.5">
            {subfolders.length > 0 && (
              <button
                type="button"
                onClick={() => setIncludeSubfolders((prev) => !prev)}
                className="inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-medium transition-colors hover:opacity-85"
                style={{
                  backgroundColor: includeSubfolders
                    ? 'var(--reader-pill)'
                    : 'transparent',
                  borderColor: 'var(--reader-border)',
                }}
              >
                <Layers className="h-3 w-3 text-amber-500" />
                {includeSubfolders
                  ? t('folders.includeSubfolders')
                  : t('folders.onlyThisFolder')}
              </button>
            )}

            <button
              type="button"
              disabled={isLoadingCloud || Boolean(bulkProgress)}
              onClick={() => void onRefreshCloud()}
              className="inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-medium hover:opacity-85 disabled:opacity-50"
              style={{
                backgroundColor: 'var(--reader-pill)',
                borderColor: 'var(--reader-border)',
              }}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoadingCloud ? 'animate-spin' : ''}`}
              />
              {t('common.refresh')}
            </button>

            {bulkProgress ? (
              <button
                type="button"
                onClick={onCancelBulk}
                className="rounded-xl bg-red-600 px-3 py-1 text-xs font-semibold text-white"
              >
                {t('common.cancel')}
              </button>
            ) : (
              <button
                type="button"
                disabled={
                  pendingInView.length === 0 ||
                  isLoadingCloud ||
                  downloadingIds.size > 0
                }
                onClick={() => void onDownloadBatch(pendingInView)}
                className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1 text-xs font-semibold text-white shadow-xs transition-opacity hover:opacity-92 disabled:opacity-45"
                style={{ backgroundColor: 'var(--reader-accent)' }}
              >
                <ArrowDownToLine className="h-3.5 w-3.5" />
                <span>
                  {t('cloud.downloadPendingBtn', {
                    count: pendingInView.length,
                  })}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenDriveSettings}
              className="inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-medium hover:opacity-85"
              style={{ borderColor: 'var(--reader-border)' }}
            >
              <Settings2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t('cloud.settingsBtn')}</span>
            </button>
          </div>
        </div>

        {/* Progreso descarga en lote */}
        {bulkProgress && (
          <div
            className="mt-3 rounded-xl border p-3"
            style={{
              backgroundColor: 'var(--reader-pill)',
              borderColor: 'var(--reader-border)',
            }}
          >
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="truncate font-medium">{bulkProgress.label}</span>
              <span className="tabular-nums opacity-75">
                {bulkProgress.done}/{bulkProgress.total}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${Math.round(
                    (bulkProgress.done / Math.max(1, bulkProgress.total)) * 100,
                  )}%`,
                  backgroundColor: 'var(--reader-accent)',
                }}
              />
            </div>
          </div>
        )}

        {/* Cuadrícula de subcarpetas de Drive */}
        {subfolders.length > 0 && (
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {subfolders.map((entry) => {
              const subLabel =
                entry.subfolderCount > 0
                  ? `${
                      entry.subfolderCount === 1
                        ? t('folders.subfolderCountOne')
                        : t('folders.subfolderCountMany', {
                            count: entry.subfolderCount,
                          })
                    } · `
                  : '';
              const bookLabel =
                entry.bookCount === 1
                  ? t('folders.bookCountOne')
                  : t('folders.bookCountMany', { count: entry.bookCount });

              return (
                <button
                  key={entry.fullPath.join('/')}
                  type="button"
                  onClick={() => navigatePath(entry.fullPath)}
                  className="flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all hover:border-amber-500/45"
                  style={{
                    backgroundColor: 'var(--reader-pill)',
                    borderColor: 'var(--reader-border)',
                  }}
                >
                  <Folder className="h-5 w-5 shrink-0 fill-amber-500/20 text-amber-500" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold">
                      {entry.name}
                    </p>
                    <p
                      className="truncate text-[11px]"
                      style={{ color: 'var(--reader-text-muted)' }}
                    >
                      {subLabel}
                      {bookLabel}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {cloudError && (
        <p className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-600 dark:text-red-300">
          {cloudError}
        </p>
      )}

      {/* Resumen de vista */}
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-sm font-semibold tracking-tight">
          {currentPath.length > 0
            ? `${currentPath.join(' / ')} (${visibleBooks.length})`
            : t('cloud.showingFiles', { count: visibleBooks.length })}
        </h2>
      </div>

      {isLoadingCloud &&
      cloudFiles.length === 0 &&
      cloudFolders.length === 0 ? (
        <div className="flex min-h-[30vh] flex-col items-center justify-center gap-3">
          <Loader2
            className="h-6 w-6 animate-spin"
            style={{ color: 'var(--reader-accent)' }}
          />
          <p className="text-xs" style={{ color: 'var(--reader-text-muted)' }}>
            {t('cloud.loadingContents')}
          </p>
        </div>
      ) : visibleBooks.length === 0 ? (
        <div
          className="rounded-2xl border py-12 text-center"
          style={{
            backgroundColor: 'var(--reader-surface-elevated)',
            borderColor: 'var(--reader-border)',
          }}
        >
          <p className="text-sm font-medium">
            {searchQuery.trim()
              ? t('cloud.emptySearch', { query: searchQuery.trim() })
              : t('cloud.emptyFolder')}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {visibleBooks.map((file) => {
            const localBook = matchLocalBook(file);
            const cloudProgress = cloudProgressMap[file.id];
            const meta = getCloudBookDisplayMeta(file.name);
            const displayTitle = localBook?.title ?? meta.title;
            const isDownloading = downloadingIds.has(file.id);
            const isOpening = openingIds.has(file.id);
            const isBusy = isDownloading || isOpening;
            const effectiveProgress = localBook
              ? localBook.progress
              : (cloudProgress?.progress ?? 0);
            const progressPct = Math.round(
              Math.max(0, Math.min(1, effectiveProgress)) * 100,
            );
            const pathLabel = file.relativePath?.join(' / ') ?? '';

            return (
              <article key={file.id} className="group relative flex flex-col">
                <div className="relative">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      localBook
                        ? onOpenLocalBook(localBook.id)
                        : void onReadFromCloud(file)
                    }
                    title={
                      localBook
                        ? t('cloud.openLocal')
                        : t('cloud.readFromCloud')
                    }
                    className="relative block aspect-[2/3] w-full overflow-hidden rounded-lg border shadow-[0_6px_20px_-6px_rgba(0,0,0,0.22)] transition-all duration-200 group-hover:-translate-y-1 group-hover:shadow-[0_14px_28px_-8px_rgba(0,0,0,0.3)] focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none disabled:opacity-75"
                    style={{ borderColor: 'var(--reader-border)' }}
                  >
                    {localBook?.coverDataUrl ? (
                      <img
                        src={localBook.coverDataUrl}
                        alt={displayTitle}
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <BookCoverFallback
                        title={displayTitle}
                        author={localBook?.author ?? meta.format}
                      />
                    )}

                    {/* Badges estado Local / Nube + formato */}
                    <div className="absolute top-2.5 left-2.5 flex flex-wrap items-center gap-1">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide text-white backdrop-blur-sm ${
                          localBook ? 'bg-emerald-600/85' : 'bg-sky-600/85'
                        }`}
                      >
                        {localBook
                          ? t('cloud.badgeLocal')
                          : t('cloud.badgeCloud')}
                      </span>
                      <span className="rounded-full bg-amber-600/85 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-white backdrop-blur-sm">
                        {meta.format}
                      </span>
                      {effectiveProgress > 0 && (
                        <span className="rounded-full bg-black/65 px-1.5 py-0.5 text-[9px] font-semibold text-white backdrop-blur-sm">
                          {formatProgressLabel(effectiveProgress, lang)}
                        </span>
                      )}
                    </div>

                    {isBusy && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-black/55 px-2 text-center text-white backdrop-blur-[2px]">
                        <Loader2 className="h-6 w-6 animate-spin" />
                        <span className="text-[11px] font-semibold">
                          {isOpening
                            ? t('cloud.opening')
                            : t('cloud.downloading')}
                        </span>
                      </div>
                    )}

                    {progressPct > 0 && (
                      <div className="absolute inset-x-0 bottom-0 h-1 bg-black/25">
                        <div
                          className="h-full bg-amber-500 transition-all"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    )}
                  </button>

                  {!localBook && !isBusy && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void onDownloadOnly(file);
                      }}
                      title={t('cloud.downloadOnly')}
                      aria-label={t('cloud.downloadOnly')}
                      className="absolute right-2 bottom-2.5 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm transition-transform hover:scale-105 hover:bg-black/80"
                    >
                      <ArrowDownToLine className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <div className="mt-2.5 flex flex-col gap-0.5 px-0.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      localBook
                        ? onOpenLocalBook(localBook.id)
                        : void onReadFromCloud(file)
                    }
                    className="line-clamp-2 text-left text-sm leading-snug font-semibold tracking-tight hover:underline"
                    style={{ color: 'var(--reader-text)' }}
                  >
                    {displayTitle}
                  </button>
                  <p
                    className="line-clamp-1 text-xs"
                    style={{ color: 'var(--reader-text-muted)' }}
                  >
                    {localBook
                      ? localBook.author
                      : formatFileSize(file.size)}
                  </p>
                  {pathLabel && (
                    <button
                      type="button"
                      onClick={() => navigatePath(file.relativePath ?? [])}
                      title={pathLabel}
                      className="mt-1 inline-flex w-fit max-w-full items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium transition-opacity hover:opacity-85"
                      style={{
                        backgroundColor: 'var(--reader-pill)',
                        borderColor: 'var(--reader-border)',
                        color: 'var(--reader-text-muted)',
                      }}
                    >
                      <Folder className="h-2.5 w-2.5 shrink-0 text-amber-500" />
                      <span className="truncate">{pathLabel}</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
