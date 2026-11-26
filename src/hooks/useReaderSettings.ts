import { useCallback, useEffect, useState } from 'react';
import type { ReaderSettings } from '../types/epub';

const STORAGE_KEY = 'folio:reader-settings:v1';

export const DEFAULT_READER_SETTINGS: ReaderSettings = {
  theme: 'light',
  flow: 'paginated',
  spread: 'none',
  fontFamily: 'literata',
  fontSize: 105,
  lineHeight: 1.65,
  margin: 'medium',
  textAlign: 'original',
  ttsRate: 1,
  ttsPitch: 1,
  ttsVoiceURI: null,
  bionicReading: false,
  focusRuler: false,
  dailyGoalMinutes: 20,
  readingWpm: 220,
  translateTargetLang: 'es',
  pageTranslateMode: 'replace',
  pageTranslateAuto: true,
};

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || Number.isNaN(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function loadInitialSettings(): ReaderSettings {
  if (typeof window === 'undefined') return DEFAULT_READER_SETTINGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_READER_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<ReaderSettings>;
    return {
      ...DEFAULT_READER_SETTINGS,
      ...parsed,
      fontSize: clampNumber(parsed.fontSize, 75, 200, DEFAULT_READER_SETTINGS.fontSize),
      ttsRate: clampNumber(parsed.ttsRate, 0.75, 2, DEFAULT_READER_SETTINGS.ttsRate),
      ttsPitch: clampNumber(parsed.ttsPitch, 0.8, 1.2, DEFAULT_READER_SETTINGS.ttsPitch),
      dailyGoalMinutes: clampNumber(
        parsed.dailyGoalMinutes,
        5,
        180,
        DEFAULT_READER_SETTINGS.dailyGoalMinutes,
      ),
      readingWpm: clampNumber(
        parsed.readingWpm,
        100,
        500,
        DEFAULT_READER_SETTINGS.readingWpm,
      ),
      bionicReading: Boolean(parsed.bionicReading),
      focusRuler: Boolean(parsed.focusRuler),
      translateTargetLang:
        typeof parsed.translateTargetLang === 'string' && parsed.translateTargetLang
          ? parsed.translateTargetLang
          : DEFAULT_READER_SETTINGS.translateTargetLang,
      pageTranslateMode:
        parsed.pageTranslateMode === 'bilingual' ? 'bilingual' : 'replace',
      pageTranslateAuto:
        typeof parsed.pageTranslateAuto === 'boolean'
          ? parsed.pageTranslateAuto
          : DEFAULT_READER_SETTINGS.pageTranslateAuto,
    };
  } catch {
    return DEFAULT_READER_SETTINGS;
  }
}

export function useReaderSettings() {
  const [settings, setSettings] = useState<ReaderSettings>(loadInitialSettings);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignorar errores de cuota de localStorage
    }
  }, [settings]);

  const updateSettings = useCallback(
    (
      updater:
        | Partial<ReaderSettings>
        | ((prev: ReaderSettings) => ReaderSettings),
    ) => {
      setSettings((prev) =>
        typeof updater === 'function' ? updater(prev) : { ...prev, ...updater },
      );
    },
    [],
  );

  const resetSettings = useCallback(() => {
    setSettings((prev) => ({
      ...DEFAULT_READER_SETTINGS,
      ttsVoiceURI: prev.ttsVoiceURI,
      dailyGoalMinutes: prev.dailyGoalMinutes,
      readingWpm: prev.readingWpm,
      translateTargetLang: prev.translateTargetLang,
    }));
  }, []);

  return {
    settings,
    updateSettings,
    resetSettings,
  };
}
