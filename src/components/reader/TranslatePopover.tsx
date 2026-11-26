import { useEffect, useRef } from 'react';
import { Columns2, Languages, Loader2, Replace, RotateCcw } from 'lucide-react';
import { TRANSLATION_LANGUAGES } from '../../lib/dictionary';
import { useI18n } from '../../lib/i18n';
import type { PageTranslationMode } from '../../types/epub';

interface TranslatePopoverProps {
  open: boolean;
  isActive: boolean;
  isTranslating: boolean;
  progress: { done: number; total: number } | null;
  error: string | null;
  sourceLang: string;
  targetLang: string;
  mode: PageTranslationMode;
  autoTranslate: boolean;
  showAutoOption?: boolean;
  showModeOption?: boolean;
  onChangeSourceLang: (lang: string) => void;
  onChangeTargetLang: (lang: string) => void;
  onChangeMode: (mode: PageTranslationMode) => void;
  onChangeAutoTranslate: (auto: boolean) => void;
  onTranslateNow: () => void;
  onRestoreOriginal: () => void;
  onClose: () => void;
}

export function TranslatePopover({
  open,
  isActive,
  isTranslating,
  progress,
  error,
  sourceLang,
  targetLang,
  mode,
  autoTranslate,
  showAutoOption = true,
  showModeOption = true,
  onChangeSourceLang,
  onChangeTargetLang,
  onChangeMode,
  onChangeAutoTranslate,
  onTranslateNow,
  onRestoreOriginal,
  onClose,
}: TranslatePopoverProps) {
  const { t } = useI18n();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-translate-toggle="true"]')) {
        return;
      }
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [open, onClose]);

  if (!open) return null;

  const pct =
    progress && progress.total > 0
      ? Math.round((progress.done / progress.total) * 100)
      : 0;

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label={t('translate.title')}
      className="folio-pop-in fixed top-15 right-3 z-40 w-80 rounded-2xl border p-4 shadow-2xl backdrop-blur-xl sm:right-14"
      style={{
        backgroundColor: 'var(--reader-surface-elevated)',
        borderColor: 'var(--reader-border)',
        color: 'var(--reader-text)',
      }}
    >
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Languages
            className="h-4 w-4"
            style={{ color: 'var(--reader-accent)' }}
          />
          <h3 className="text-xs font-semibold tracking-tight">
            {t('translate.title')}
          </h3>
        </div>
        {isActive && !isTranslating && (
          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
            {t('translate.active')}
          </span>
        )}
      </div>

      {/* Selector de idiomas */}
      <div className="mb-3 grid grid-cols-2 gap-2">
        <label className="block">
          <span
            className="mb-1 block text-[10px] font-semibold uppercase"
            style={{ color: 'var(--reader-text-muted)' }}
          >
            {t('translate.sourceLang')}
          </span>
          <select
            value={sourceLang}
            onChange={(e) => onChangeSourceLang(e.target.value)}
            className="w-full rounded-xl border px-2.5 py-1.5 text-xs focus:outline-none"
            style={{
              backgroundColor: 'var(--reader-pill)',
              borderColor: 'var(--reader-border)',
              color: 'var(--reader-text)',
            }}
          >
            <option value="auto">{t('translate.sourceAuto')}</option>
            {TRANSLATION_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span
            className="mb-1 block text-[10px] font-semibold uppercase"
            style={{ color: 'var(--reader-text-muted)' }}
          >
            {t('translate.targetLang')}
          </span>
          <select
            value={targetLang}
            onChange={(e) => onChangeTargetLang(e.target.value)}
            className="w-full rounded-xl border px-2.5 py-1.5 text-xs focus:outline-none"
            style={{
              backgroundColor: 'var(--reader-pill)',
              borderColor: 'var(--reader-border)',
              color: 'var(--reader-text)',
            }}
          >
            {TRANSLATION_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Modo de visualización */}
      {showModeOption && (
        <div className="mb-3">
          <p
            className="mb-1.5 text-[10px] font-semibold uppercase"
            style={{ color: 'var(--reader-text-muted)' }}
          >
            {t('translate.display')}
          </p>
          <div
            className="grid grid-cols-2 gap-1 rounded-xl p-1"
            style={{ backgroundColor: 'var(--reader-pill)' }}
          >
            <button
              type="button"
              onClick={() => onChangeMode('replace')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-all ${
                mode === 'replace' ? 'shadow-sm' : 'opacity-70 hover:opacity-100'
              }`}
              style={{
                backgroundColor:
                  mode === 'replace'
                    ? 'var(--reader-surface-elevated)'
                    : 'transparent',
              }}
            >
              <Replace className="h-3.5 w-3.5" />
              {t('translate.replace')}
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('bilingual')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-all ${
                mode === 'bilingual'
                  ? 'shadow-sm'
                  : 'opacity-70 hover:opacity-100'
              }`}
              style={{
                backgroundColor:
                  mode === 'bilingual'
                    ? 'var(--reader-surface-elevated)'
                    : 'transparent',
              }}
            >
              <Columns2 className="h-3.5 w-3.5" />
              {t('translate.bilingual')}
            </button>
          </div>
        </div>
      )}

      {showAutoOption && (
        <label
          className="mb-3 flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2 text-xs"
          style={{
            backgroundColor: 'var(--reader-pill)',
            borderColor: 'var(--reader-border)',
          }}
        >
          <span>{t('translate.autoChapter')}</span>
          <input
            type="checkbox"
            checked={autoTranslate}
            onChange={(e) => onChangeAutoTranslate(e.target.checked)}
            className="h-4 w-4 accent-amber-600"
          />
        </label>
      )}

      {isTranslating && progress && progress.total > 0 && (
        <div className="mb-3">
          <div className="mb-1 flex items-center justify-between text-[11px] opacity-80">
            <span>{t('translate.progress')}</span>
            <span className="tabular-nums">
              {progress.done}/{progress.total} ({pct}%)
            </span>
          </div>
          <div
            className="h-1.5 overflow-hidden rounded-full"
            style={{ backgroundColor: 'var(--reader-pill)' }}
          >
            <div
              className="h-full rounded-full transition-all"
              style={{
                width: `${pct}%`,
                backgroundColor: 'var(--reader-accent)',
              }}
            />
          </div>
        </div>
      )}

      {error && (
        <p className="mb-3 rounded-xl border border-red-500/30 bg-red-500/10 p-2 text-[11px] text-red-600 dark:text-red-300">
          {error}
        </p>
      )}

      <div className="flex items-center gap-2">
        {isActive ? (
          <>
            <button
              type="button"
              onClick={onRestoreOriginal}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold transition-colors hover:opacity-85"
              style={{
                backgroundColor: 'var(--reader-pill)',
                borderColor: 'var(--reader-border)',
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {t('translate.restore')}
            </button>
            {isTranslating && (
              <span className="flex h-8 w-8 items-center justify-center">
                <Loader2 className="h-4 w-4 animate-spin text-amber-500" />
              </span>
            )}
          </>
        ) : (
          <button
            type="button"
            disabled={isTranslating}
            onClick={onTranslateNow}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold text-white shadow-sm transition-opacity hover:opacity-92 disabled:opacity-60"
            style={{ backgroundColor: 'var(--reader-accent)' }}
          >
            {isTranslating ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>{t('translate.translating')}</span>
              </>
            ) : (
              <>
                <Languages className="h-3.5 w-3.5" />
                <span>{t('translate.translateNow')}</span>
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
