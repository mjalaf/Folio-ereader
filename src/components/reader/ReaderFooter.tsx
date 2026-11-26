import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useI18n } from '../../lib/i18n';
import type { ReadingFlow } from '../../types/epub';

interface ReaderFooterProps {
  chromeVisible: boolean;
  progress: number;
  hasLocations: boolean;
  flow: ReadingFlow;
  displayedPage: number;
  displayedTotal: number;
  chapterTitle: string | null;
  etaText?: string | null;
  atStart: boolean;
  atEnd: boolean;
  onSeekProgress: (progress: number) => void;
  onPrevChapter: () => void;
  onNextChapter: () => void;
}

export function ReaderFooter({
  chromeVisible,
  progress,
  hasLocations,
  flow,
  displayedPage,
  displayedTotal,
  chapterTitle,
  etaText,
  atStart,
  atEnd,
  onSeekProgress,
  onPrevChapter,
  onNextChapter,
}: ReaderFooterProps) {
  const { t } = useI18n();
  const [dragPct, setDragPct] = useState<number | null>(null);

  const displayPct =
    dragPct !== null ? dragPct : Math.round(Math.max(0, Math.min(1, progress)) * 100);

  const commitSeek = (value: number) => {
    setDragPct(null);
    onSeekProgress(Math.max(0, Math.min(1, value / 100)));
  };

  return (
    <footer
      className={`fixed inset-x-0 bottom-0 z-30 border-t backdrop-blur-md transition-all duration-250 ${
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
      <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-2.5 sm:px-6">
        <button
          type="button"
          onClick={onPrevChapter}
          disabled={atStart}
          title={t('reader.prevChapter')}
          aria-label={t('reader.prevChapter')}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/10"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            disabled={!hasLocations}
            value={displayPct}
            aria-label={t('reader.readingProgress')}
            onChange={(e) => setDragPct(Number(e.target.value))}
            onMouseUp={(e) => commitSeek(Number((e.target as HTMLInputElement).value))}
            onTouchEnd={(e) => commitSeek(Number((e.target as HTMLInputElement).value))}
            onKeyUp={(e) => {
              if (
                e.key === 'ArrowLeft' ||
                e.key === 'ArrowRight' ||
                e.key === 'Home' ||
                e.key === 'End'
              ) {
                commitSeek(Number((e.target as HTMLInputElement).value));
              }
            }}
            className="folio-range w-full disabled:cursor-not-allowed disabled:opacity-45"
          />
          <div
            className="flex items-center justify-between text-[11px]"
            style={{ color: 'var(--reader-text-muted)' }}
          >
            <span className="truncate">
              {flow === 'paginated' && displayedTotal > 0
                ? t('reader.pageOf', {
                    page: displayedPage,
                    total: displayedTotal,
                  })
                : chapterTitle ?? t('reader.scrollMode')}
            </span>
            <span className="shrink-0 font-medium tabular-nums">
              {etaText ? `${etaText} · ` : ''}
              {hasLocations ? `${displayPct}%` : t('reader.calculating')}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onNextChapter}
          disabled={atEnd}
          title={t('reader.nextChapter')}
          aria-label={t('reader.nextChapter')}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/10"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </footer>
  );
}
