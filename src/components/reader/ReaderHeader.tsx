import {
  ArrowDownToLine,
  ArrowLeft,
  Bookmark,
  Check,
  Cloud,
  Languages,
  List,
  Loader2,
  Maximize2,
  Minimize2,
  Search,
  Type,
  Volume2,
} from 'lucide-react';
import { useI18n } from '../../lib/i18n';

interface ReaderHeaderProps {
  bookTitle: string;
  chapterTitle: string | null;
  chromeVisible: boolean;
  sidebarOpen: boolean;
  searchOpen: boolean;
  appearanceOpen: boolean;
  translateOpen?: boolean;
  translateActive?: boolean;
  isTranslating?: boolean;
  translateLangCode?: string;
  ttsActive: boolean;
  ttsSupported: boolean;
  isCurrentBookmarked: boolean;
  isFullscreen: boolean;
  isCloudOnly?: boolean;
  isSavedOffline?: boolean;
  isSavingOffline?: boolean;
  onSaveOffline?: () => void;
  onBack: () => void;
  onToggleSidebar: () => void;
  onToggleBookmark: () => void;
  onToggleSearch: () => void;
  onToggleTranslate?: () => void;
  onToggleTts: () => void;
  onToggleAppearance: () => void;
  onToggleFullscreen: () => void;
}

export function ReaderHeader({
  bookTitle,
  chapterTitle,
  chromeVisible,
  sidebarOpen,
  searchOpen,
  appearanceOpen,
  translateOpen = false,
  translateActive = false,
  isTranslating = false,
  translateLangCode,
  ttsActive,
  ttsSupported,
  isCurrentBookmarked,
  isFullscreen,
  isCloudOnly = false,
  isSavedOffline = false,
  isSavingOffline = false,
  onSaveOffline,
  onBack,
  onToggleSidebar,
  onToggleBookmark,
  onToggleSearch,
  onToggleTranslate,
  onToggleTts,
  onToggleAppearance,
  onToggleFullscreen,
}: ReaderHeaderProps) {
  const { t } = useI18n();
  return (
    <header
      className={`fixed inset-x-0 top-0 z-30 border-b backdrop-blur-md transition-all duration-250 ${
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
        {/* Izquierda: Volver y panel lateral */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onBack}
            title={t('reader.backTooltip')}
            aria-label={t('reader.backTooltip')}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/10"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">
              {t('reader.backToLibrary')}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleSidebar}
            title={t('reader.sidebarTooltip')}
            aria-label={t('reader.sidebarTooltip')}
            aria-expanded={sidebarOpen}
            className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
              sidebarOpen
                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                : 'hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <List className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Centro: Título y capítulo */}
        <div className="min-w-0 flex-1 px-2 text-center">
          <p className="inline-flex max-w-full items-center justify-center gap-1.5 truncate text-xs font-semibold tracking-tight sm:text-sm">
            {isCloudOnly && (
              <span
                title={t('cloud.readingFromCloudHint')}
                className="inline-flex shrink-0 items-center"
              >
                <Cloud className="h-3.5 w-3.5 text-sky-500" />
              </span>
            )}
            <span className="truncate">{bookTitle}</span>
          </p>
          {chapterTitle && (
            <p
              className="truncate text-[11px]"
              style={{ color: 'var(--reader-text-muted)' }}
            >
              {chapterTitle}
            </p>
          )}
        </div>

        {/* Derecha: Acciones de lectura */}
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
              className="inline-flex h-9 items-center gap-1 rounded-xl px-2 text-xs font-medium transition-colors hover:bg-black/5 disabled:opacity-75 dark:hover:bg-white/10"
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
          <button
            type="button"
            onClick={onToggleBookmark}
            title={
              isCurrentBookmarked
                ? t('reader.removeBookmark')
                : t('reader.addBookmark')
            }
            aria-label={
              isCurrentBookmarked
                ? t('reader.removeBookmark')
                : t('reader.addBookmark')
            }
            aria-pressed={isCurrentBookmarked}
            className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
              isCurrentBookmarked
                ? 'text-amber-600 dark:text-amber-400'
                : 'hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <Bookmark
              className="h-4.5 w-4.5"
              fill={isCurrentBookmarked ? 'currentColor' : 'none'}
            />
          </button>

          <button
            type="button"
            onClick={onToggleSearch}
            title={`${t('reader.searchBook')} (Ctrl+F)`}
            aria-label={t('reader.searchBook')}
            aria-expanded={searchOpen}
            className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
              searchOpen
                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                : 'hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <Search className="h-4.5 w-4.5" />
          </button>

          {onToggleTranslate && (
            <button
              type="button"
              data-translate-toggle="true"
              onClick={onToggleTranslate}
              title={t('reader.translatePage')}
              aria-label={t('reader.translatePage')}
              aria-expanded={translateOpen}
              aria-pressed={translateActive}
              className={`flex h-9 items-center justify-center gap-1 rounded-xl px-2 text-xs font-semibold transition-colors ${
                translateOpen || translateActive
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                  : 'hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              {isTranslating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Languages className="h-4.5 w-4.5" />
              )}
              {translateActive && translateLangCode && (
                <span className="hidden text-[10px] uppercase sm:inline">
                  {translateLangCode}
                </span>
              )}
            </button>
          )}

          {ttsSupported && (
            <button
              type="button"
              onClick={onToggleTts}
              title={ttsActive ? t('reader.stopAloud') : t('reader.readAloud')}
              aria-label={
                ttsActive ? t('reader.stopAloud') : t('reader.readAloud')
              }
              aria-pressed={ttsActive}
              className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
                ttsActive
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                  : 'hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              <Volume2 className="h-4.5 w-4.5" />
            </button>
          )}

          <button
            type="button"
            data-appearance-toggle="true"
            onClick={onToggleAppearance}
            title={t('reader.appearance')}
            aria-label={t('reader.appearance')}
            aria-expanded={appearanceOpen}
            className={`flex h-9 items-center justify-center gap-1 rounded-xl px-2.5 text-xs font-semibold transition-colors ${
              appearanceOpen
                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                : 'hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <Type className="h-4 w-4" />
            <span className="hidden sm:inline">Aa</span>
          </button>

          <button
            type="button"
            onClick={onToggleFullscreen}
            title={
              isFullscreen ? t('reader.exitFullscreen') : t('reader.fullscreen')
            }
            aria-label={
              isFullscreen ? t('reader.exitFullscreen') : t('reader.fullscreen')
            }
            className="hidden h-9 w-9 items-center justify-center rounded-xl transition-colors hover:bg-black/5 sm:flex dark:hover:bg-white/10"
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
  );
}
