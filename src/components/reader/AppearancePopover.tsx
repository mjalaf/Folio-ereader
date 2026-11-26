import { useEffect, useRef, useState } from 'react';
import {
  AlignJustify,
  AlignLeft,
  BookOpen,
  Columns2,
  Globe,
  Minus,
  Plus,
  RotateCcw,
  ScrollText,
  Square,
} from 'lucide-react';
import { FONT_FAMILIES, READER_THEMES } from '../../lib/epubThemes';
import {
  UI_LANGUAGES,
  useI18n,
  type TranslationKey,
} from '../../lib/i18n';
import type {
  FontFamilyId,
  MarginSize,
  ReaderSettings,
  ReaderTheme,
  TextAlignMode,
} from '../../types/epub';

interface AppearancePopoverProps {
  open: boolean;
  settings: ReaderSettings;
  onUpdate: (patch: Partial<ReaderSettings>) => void;
  onReset: () => void;
  onClose: () => void;
}

const THEME_ORDER: ReaderTheme[] = ['light', 'sepia', 'dark', 'night'];
const FONT_ORDER: FontFamilyId[] = [
  'original',
  'literata',
  'lora',
  'merriweather',
  'inter',
  'atkinson',
];

const LINE_HEIGHT_OPTIONS: Array<{ labelKey: TranslationKey; value: number }> = [
  { labelKey: 'appearance.compact', value: 1.35 },
  { labelKey: 'appearance.normal', value: 1.65 },
  { labelKey: 'appearance.wide', value: 1.95 },
];

const MARGIN_OPTIONS: Array<{ labelKey: TranslationKey; value: MarginSize }> = [
  { labelKey: 'appearance.narrow', value: 'narrow' },
  { labelKey: 'appearance.normal', value: 'medium' },
  { labelKey: 'appearance.wide', value: 'wide' },
];

export function AppearancePopover({
  open,
  settings,
  onUpdate,
  onReset,
  onClose,
}: AppearancePopoverProps) {
  const { lang, setLang, t } = useI18n();
  const panelRef = useRef<HTMLDivElement>(null);
  const [isWideViewport, setIsWideViewport] = useState(
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );

  useEffect(() => {
    const onResize = () => setIsWideViewport(window.innerWidth >= 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-appearance-toggle="true"]')) {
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

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label={t('reader.appearance')}
      className="folio-pop-in folio-scroll fixed top-15 right-3 z-40 max-h-[calc(100vh-5rem)] w-80 overflow-y-auto rounded-2xl border p-4 shadow-2xl backdrop-blur-xl sm:right-6"
      style={{
        backgroundColor: 'var(--reader-surface-elevated)',
        borderColor: 'var(--reader-border)',
        color: 'var(--reader-text)',
      }}
    >
      {/* Temas */}
      <div className="mb-4">
        <p
          className="mb-2 text-[11px] font-semibold tracking-wider uppercase"
          style={{ color: 'var(--reader-text-muted)' }}
        >
          {t('appearance.theme')}
        </p>
        <div className="grid grid-cols-4 gap-2">
          {THEME_ORDER.map((themeId) => {
            const theme = READER_THEMES[themeId];
            const active = settings.theme === themeId;
            return (
              <button
                key={themeId}
                type="button"
                onClick={() => onUpdate({ theme: themeId })}
                aria-pressed={active}
                className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-[11px] font-medium transition-all ${
                  active ? 'ring-2 ring-amber-500' : 'hover:opacity-85'
                }`}
                style={{
                  borderColor: active ? 'var(--reader-accent)' : 'var(--reader-border)',
                  backgroundColor: 'var(--reader-pill)',
                }}
              >
                <span
                  className="h-6 w-6 rounded-full border shadow-inner"
                  style={{
                    backgroundColor: theme.swatchBg,
                    borderColor: theme.swatchBorder,
                  }}
                />
                <span>{t(`appearance.theme.${themeId}` as TranslationKey)}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Modo de lectura */}
      <div className="mb-4">
        <p
          className="mb-2 text-[11px] font-semibold tracking-wider uppercase"
          style={{ color: 'var(--reader-text-muted)' }}
        >
          {t('appearance.readingMode')}
        </p>
        <div
          className="grid grid-cols-2 gap-1 rounded-xl p-1"
          style={{ backgroundColor: 'var(--reader-pill)' }}
        >
          <button
            type="button"
            onClick={() => onUpdate({ flow: 'paginated' })}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-all ${
              settings.flow === 'paginated' ? 'shadow-sm' : 'opacity-70 hover:opacity-100'
            }`}
            style={{
              backgroundColor:
                settings.flow === 'paginated'
                  ? 'var(--reader-surface-elevated)'
                  : 'transparent',
            }}
          >
            <BookOpen className="h-3.5 w-3.5" />
            {t('appearance.paginated')}
          </button>
          <button
            type="button"
            onClick={() => onUpdate({ flow: 'scrolled' })}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-all ${
              settings.flow === 'scrolled' ? 'shadow-sm' : 'opacity-70 hover:opacity-100'
            }`}
            style={{
              backgroundColor:
                settings.flow === 'scrolled'
                  ? 'var(--reader-surface-elevated)'
                  : 'transparent',
            }}
          >
            <ScrollText className="h-3.5 w-3.5" />
            {t('appearance.scroll')}
          </button>
        </div>

        {settings.flow === 'paginated' && isWideViewport && (
          <div
            className="mt-2 grid grid-cols-2 gap-1 rounded-xl p-1"
            style={{ backgroundColor: 'var(--reader-pill)' }}
          >
            <button
              type="button"
              onClick={() => onUpdate({ spread: 'none' })}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-all ${
                settings.spread === 'none' ? 'shadow-sm' : 'opacity-70 hover:opacity-100'
              }`}
              style={{
                backgroundColor:
                  settings.spread === 'none'
                    ? 'var(--reader-surface-elevated)'
                    : 'transparent',
              }}
            >
              <Square className="h-3.5 w-3.5" />
              {t('appearance.onePage')}
            </button>
            <button
              type="button"
              onClick={() => onUpdate({ spread: 'auto' })}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-all ${
                settings.spread === 'auto' ? 'shadow-sm' : 'opacity-70 hover:opacity-100'
              }`}
              style={{
                backgroundColor:
                  settings.spread === 'auto'
                    ? 'var(--reader-surface-elevated)'
                    : 'transparent',
              }}
            >
              <Columns2 className="h-3.5 w-3.5" />
              {t('appearance.twoPages')}
            </button>
          </div>
        )}
      </div>

      {/* Tipografía */}
      <div className="mb-4">
        <p
          className="mb-2 text-[11px] font-semibold tracking-wider uppercase"
          style={{ color: 'var(--reader-text-muted)' }}
        >
          {t('appearance.fontFamily')}
        </p>
        <div className="grid grid-cols-3 gap-1.5">
          {FONT_ORDER.map((fontId) => {
            const font = FONT_FAMILIES[fontId];
            const active = settings.fontFamily === fontId;
            return (
              <button
                key={fontId}
                type="button"
                onClick={() => onUpdate({ fontFamily: fontId })}
                className={`rounded-xl border px-2 py-2 text-center text-xs transition-all ${
                  active ? 'font-semibold ring-2 ring-amber-500' : 'hover:opacity-85'
                }`}
                style={{
                  fontFamily: font.previewStyle,
                  backgroundColor: active
                    ? 'var(--reader-surface-elevated)'
                    : 'var(--reader-pill)',
                  borderColor: active
                    ? 'var(--reader-accent)'
                    : 'var(--reader-border)',
                }}
              >
                {fontId === 'original' ? t('appearance.fontOriginal') : font.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tamaño de texto */}
      <div className="mb-4">
        <div className="mb-2 flex items-center justify-between">
          <span
            className="text-[11px] font-semibold tracking-wider uppercase"
            style={{ color: 'var(--reader-text-muted)' }}
          >
            {t('appearance.fontSize')}
          </span>
          <span className="text-xs font-semibold tabular-nums">
            {settings.fontSize}%
          </span>
        </div>
        <div
          className="flex items-center justify-between gap-2 rounded-xl p-1"
          style={{ backgroundColor: 'var(--reader-pill)' }}
        >
          <button
            type="button"
            disabled={settings.fontSize <= 75}
            onClick={() =>
              onUpdate({ fontSize: Math.max(75, settings.fontSize - 5) })
            }
            aria-label={`${t('appearance.fontSize')} -`}
            className="flex h-8 flex-1 items-center justify-center rounded-lg transition-colors hover:bg-black/5 disabled:opacity-35 dark:hover:bg-white/10"
          >
            <Minus className="h-4 w-4" />
          </button>
          <span className="text-xs font-medium opacity-75">A · A</span>
          <button
            type="button"
            disabled={settings.fontSize >= 200}
            onClick={() =>
              onUpdate({ fontSize: Math.min(200, settings.fontSize + 5) })
            }
            aria-label={`${t('appearance.fontSize')} +`}
            className="flex h-8 flex-1 items-center justify-center rounded-lg transition-colors hover:bg-black/5 disabled:opacity-35 dark:hover:bg-white/10"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Interlineado */}
      <div className="mb-4">
        <p
          className="mb-2 text-[11px] font-semibold tracking-wider uppercase"
          style={{ color: 'var(--reader-text-muted)' }}
        >
          {t('appearance.lineHeight')}
        </p>
        <div
          className="grid grid-cols-3 gap-1 rounded-xl p-1"
          style={{ backgroundColor: 'var(--reader-pill)' }}
        >
          {LINE_HEIGHT_OPTIONS.map((opt) => {
            const active = Math.abs(settings.lineHeight - opt.value) < 0.05;
            return (
              <button
                key={opt.labelKey}
                type="button"
                onClick={() => onUpdate({ lineHeight: opt.value })}
                className={`rounded-lg py-1.5 text-xs font-medium transition-all ${
                  active ? 'shadow-sm' : 'opacity-70 hover:opacity-100'
                }`}
                style={{
                  backgroundColor: active
                    ? 'var(--reader-surface-elevated)'
                    : 'transparent',
                }}
              >
                {t(opt.labelKey)}
              </button>
            );
          })}
        </div>
      </div>

      {/* Márgenes */}
      <div className="mb-4">
        <p
          className="mb-2 text-[11px] font-semibold tracking-wider uppercase"
          style={{ color: 'var(--reader-text-muted)' }}
        >
          {t('appearance.margins')}
        </p>
        <div
          className="grid grid-cols-3 gap-1 rounded-xl p-1"
          style={{ backgroundColor: 'var(--reader-pill)' }}
        >
          {MARGIN_OPTIONS.map((opt) => {
            const active = settings.margin === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onUpdate({ margin: opt.value })}
                className={`rounded-lg py-1.5 text-xs font-medium transition-all ${
                  active ? 'shadow-sm' : 'opacity-70 hover:opacity-100'
                }`}
                style={{
                  backgroundColor: active
                    ? 'var(--reader-surface-elevated)'
                    : 'transparent',
                }}
              >
                {t(opt.labelKey)}
              </button>
            );
          })}
        </div>
      </div>

      {/* Alineación */}
      <div className="mb-4">
        <p
          className="mb-2 text-[11px] font-semibold tracking-wider uppercase"
          style={{ color: 'var(--reader-text-muted)' }}
        >
          {t('appearance.alignment')}
        </p>
        <div
          className="grid grid-cols-3 gap-1 rounded-xl p-1"
          style={{ backgroundColor: 'var(--reader-pill)' }}
        >
          {(
            [
              { id: 'original', labelKey: 'appearance.fontOriginal', icon: null },
              { id: 'left', labelKey: 'appearance.alignLeft', icon: AlignLeft },
              {
                id: 'justify',
                labelKey: 'appearance.alignJustify',
                icon: AlignJustify,
              },
            ] as Array<{
              id: TextAlignMode;
              labelKey: TranslationKey;
              icon: typeof AlignLeft | null;
            }>
          ).map((opt) => {
            const active = settings.textAlign === opt.id;
            const Icon = opt.icon;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdate({ textAlign: opt.id })}
                className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-medium transition-all ${
                  active ? 'shadow-sm' : 'opacity-70 hover:opacity-100'
                }`}
                style={{
                  backgroundColor: active
                    ? 'var(--reader-surface-elevated)'
                    : 'transparent',
                }}
              >
                {Icon && <Icon className="h-3.5 w-3.5" />}
                <span>{t(opt.labelKey)}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Lectura asistida */}
      <div className="mb-4 space-y-2">
        <p
          className="text-[11px] font-semibold tracking-wider uppercase"
          style={{ color: 'var(--reader-text-muted)' }}
        >
          {t('appearance.assistedReading')}
        </p>

        <label
          className="flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2 text-xs"
          style={{
            backgroundColor: 'var(--reader-pill)',
            borderColor: 'var(--reader-border)',
          }}
        >
          <span>
            <span className="block font-medium">
              {t('appearance.bionicTitle')}
            </span>
            <span
              className="text-[10px]"
              style={{ color: 'var(--reader-text-muted)' }}
            >
              {t('appearance.bionicDesc')}
            </span>
          </span>
          <input
            type="checkbox"
            checked={settings.bionicReading}
            onChange={(e) => onUpdate({ bionicReading: e.target.checked })}
            className="h-4 w-4 accent-amber-600"
          />
        </label>

        <label
          className="flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2 text-xs"
          style={{
            backgroundColor: 'var(--reader-pill)',
            borderColor: 'var(--reader-border)',
          }}
        >
          <span>
            <span className="block font-medium">
              {t('appearance.focusTitle')}
            </span>
            <span
              className="text-[10px]"
              style={{ color: 'var(--reader-text-muted)' }}
            >
              {t('appearance.focusDesc')}
            </span>
          </span>
          <input
            type="checkbox"
            checked={settings.focusRuler}
            onChange={(e) => onUpdate({ focusRuler: e.target.checked })}
            className="h-4 w-4 accent-amber-600"
          />
        </label>
      </div>

      {/* Idioma de la interfaz */}
      <div className="mb-4">
        <p
          className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase"
          style={{ color: 'var(--reader-text-muted)' }}
        >
          <Globe className="h-3 w-3" />
          <span>{t('app.language')}</span>
        </p>
        <div
          className="grid grid-cols-3 gap-1 rounded-xl p-1"
          style={{ backgroundColor: 'var(--reader-pill)' }}
        >
          {UI_LANGUAGES.map((item) => {
            const active = lang === item.code;
            return (
              <button
                key={item.code}
                type="button"
                onClick={() => setLang(item.code)}
                className={`rounded-lg py-1.5 text-xs font-medium transition-all ${
                  active ? 'shadow-sm' : 'opacity-70 hover:opacity-100'
                }`}
                style={{
                  backgroundColor: active
                    ? 'var(--reader-surface-elevated)'
                    : 'transparent',
                }}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      <button
        type="button"
        onClick={onReset}
        className="flex w-full items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-medium transition-colors hover:opacity-80"
        style={{ borderColor: 'var(--reader-border)' }}
      >
        <RotateCcw className="h-3.5 w-3.5" />
        {t('appearance.reset')}
      </button>
    </div>
  );
}
