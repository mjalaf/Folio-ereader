import { useEffect, useMemo } from 'react';
import { BookCheck, Clock, Flame, Trophy, X } from 'lucide-react';
import { useI18n } from '../../lib/i18n';
import { computeReadingStats } from '../../lib/stats';
import type { BookRecord, ReadingSessionRecord } from '../../types/epub';

interface StatsModalProps {
  open: boolean;
  books: BookRecord[];
  sessions: ReadingSessionRecord[];
  dailyGoalMinutes: number;
  readingWpm: number;
  onUpdateGoal: (minutes: number) => void;
  onUpdateWpm: (wpm: number) => void;
  onClose: () => void;
}

export function StatsModal({
  open,
  books,
  sessions,
  dailyGoalMinutes,
  readingWpm,
  onUpdateGoal,
  onUpdateWpm,
  onClose,
}: StatsModalProps) {
  const { t } = useI18n();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const stats = useMemo(
    () => computeReadingStats(books, sessions, dailyGoalMinutes),
    [books, sessions, dailyGoalMinutes],
  );

  if (!open) return null;

  const maxBarMinutes = Math.max(
    dailyGoalMinutes,
    ...stats.dailyHistory.map((d) => d.minutes),
    10,
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="stats-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="folio-pop-in folio-scroll max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border p-5 shadow-2xl"
        style={{
          backgroundColor: 'var(--reader-surface-elevated)',
          borderColor: 'var(--reader-border)',
          color: 'var(--reader-text)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 id="stats-modal-title" className="text-base font-semibold">
              {t('stats.title')}
            </h2>
            <p
              className="text-xs"
              style={{ color: 'var(--reader-text-muted)' }}
            >
              {t('stats.subtitle')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="flex h-8 w-8 items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tarjetas resumen */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div
            className="rounded-xl border p-3"
            style={{
              backgroundColor: 'var(--reader-pill)',
              borderColor: 'var(--reader-border)',
            }}
          >
            <div className="flex items-center gap-1.5 text-xs opacity-75">
              <Clock className="h-3.5 w-3.5" />
              <span>{t('stats.today')}</span>
            </div>
            <p className="mt-1 text-lg font-bold tabular-nums">
              {stats.todayMinutes} min
            </p>
          </div>

          <div
            className="rounded-xl border p-3"
            style={{
              backgroundColor: 'var(--reader-pill)',
              borderColor: 'var(--reader-border)',
            }}
          >
            <div className="flex items-center gap-1.5 text-xs opacity-75">
              <Flame className="h-3.5 w-3.5 text-amber-500" />
              <span>{t('stats.streak')}</span>
            </div>
            <p className="mt-1 text-lg font-bold tabular-nums">
              {stats.currentStreak}{' '}
              <span className="text-xs font-normal opacity-75">
                {t('stats.days')}
              </span>
            </p>
          </div>

          <div
            className="rounded-xl border p-3"
            style={{
              backgroundColor: 'var(--reader-pill)',
              borderColor: 'var(--reader-border)',
            }}
          >
            <div className="flex items-center gap-1.5 text-xs opacity-75">
              <Trophy className="h-3.5 w-3.5 text-amber-500" />
              <span>{t('stats.bestStreak')}</span>
            </div>
            <p className="mt-1 text-lg font-bold tabular-nums">
              {stats.longestStreak}{' '}
              <span className="text-xs font-normal opacity-75">
                {t('stats.days')}
              </span>
            </p>
          </div>

          <div
            className="rounded-xl border p-3"
            style={{
              backgroundColor: 'var(--reader-pill)',
              borderColor: 'var(--reader-border)',
            }}
          >
            <div className="flex items-center gap-1.5 text-xs opacity-75">
              <BookCheck className="h-3.5 w-3.5 text-emerald-500" />
              <span>{t('stats.finished')}</span>
            </div>
            <p className="mt-1 text-lg font-bold tabular-nums">
              {stats.counts.finished}
              <span className="text-xs font-normal opacity-75">
                /{stats.counts.total}
              </span>
            </p>
          </div>
        </div>

        {/* Objetivo diario */}
        <div
          className="mt-4 rounded-xl border p-3.5"
          style={{ borderColor: 'var(--reader-border)' }}
        >
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold">
              {t('stats.dailyGoal', { min: dailyGoalMinutes })}
            </span>
            <span style={{ color: 'var(--reader-accent)' }} className="font-semibold">
              {t('stats.goalCompleted', {
                pct: Math.round(stats.goalProgress * 100),
              })}
            </span>
          </div>
          <div
            className="mt-2 h-2 overflow-hidden rounded-full"
            style={{ backgroundColor: 'var(--reader-pill)' }}
          >
            <div
              className="h-full rounded-full transition-all"
              style={{
                width: `${Math.round(stats.goalProgress * 100)}%`,
                backgroundColor: 'var(--reader-accent)',
              }}
            />
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <label className="flex items-center gap-2">
              <span style={{ color: 'var(--reader-text-muted)' }}>
                {t('stats.goalLabel')}
              </span>
              <select
                value={dailyGoalMinutes}
                onChange={(e) => onUpdateGoal(Number(e.target.value))}
                className="rounded-lg border px-2 py-1 text-xs"
                style={{
                  backgroundColor: 'var(--reader-pill)',
                  borderColor: 'var(--reader-border)',
                  color: 'var(--reader-text)',
                }}
              >
                {[10, 15, 20, 30, 45, 60].map((m) => (
                  <option key={m} value={m}>
                    {t('stats.minPerDay', { min: m })}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-2">
              <span style={{ color: 'var(--reader-text-muted)' }}>
                {t('stats.speedLabel')}
              </span>
              <select
                value={readingWpm}
                onChange={(e) => onUpdateWpm(Number(e.target.value))}
                className="rounded-lg border px-2 py-1 text-xs"
                style={{
                  backgroundColor: 'var(--reader-pill)',
                  borderColor: 'var(--reader-border)',
                  color: 'var(--reader-text)',
                }}
              >
                {[150, 180, 220, 260, 300, 350].map((w) => (
                  <option key={w} value={w}>
                    {t('stats.wpmUnit', { wpm: w })}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {/* Gráfico últimos 14 días */}
        <div
          className="mt-4 rounded-xl border p-3.5"
          style={{ borderColor: 'var(--reader-border)' }}
        >
          <div className="mb-3 flex items-center justify-between text-xs">
            <span className="font-semibold">{t('stats.last14Days')}</span>
            <span style={{ color: 'var(--reader-text-muted)' }}>
              {t('stats.weekAndTotal', {
                week: stats.weekMinutes,
                total: stats.totalMinutes,
              })}
            </span>
          </div>

          <div className="flex h-32 items-end gap-1.5 pt-2">
            {stats.dailyHistory.map((day, idx) => {
              const heightPct = Math.max(
                day.minutes > 0 ? 8 : 2,
                Math.round((day.minutes / maxBarMinutes) * 100),
              );
              const isToday = idx === stats.dailyHistory.length - 1;
              return (
                <div
                  key={day.dateKey}
                  title={`${day.dateKey}: ${day.minutes} min`}
                  className="flex flex-1 flex-col items-center gap-1"
                >
                  <div className="flex h-24 w-full items-end justify-center">
                    <div
                      className="w-full max-w-5 rounded-t-md transition-all"
                      style={{
                        height: `${heightPct}%`,
                        backgroundColor:
                          day.minutes > 0
                            ? 'var(--reader-accent)'
                            : 'var(--reader-pill)',
                        opacity: isToday ? 1 : day.minutes > 0 ? 0.75 : 0.65,
                      }}
                    />
                  </div>
                  <span
                    className={`text-[9px] uppercase ${
                      isToday ? 'font-bold' : 'opacity-65'
                    }`}
                  >
                    {day.label.slice(0, 2)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Resumen de estados */}
        <div
          className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs"
          style={{ color: 'var(--reader-text-muted)' }}
        >
          <span>{t('stats.countUnread', { count: stats.counts.unread })}</span>
          <span>
            {t('stats.countReading', { count: stats.counts.reading })}
          </span>
          <span>
            {t('stats.countFinished', { count: stats.counts.finished })}
          </span>
        </div>
      </div>
    </div>
  );
}
