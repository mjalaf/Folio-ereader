import { useMemo } from 'react';
import {
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Timer,
  Volume2,
  X,
} from 'lucide-react';
import { isNaturalVoice } from '../../hooks/useTextToSpeech';
import { useI18n, type TranslationKey } from '../../lib/i18n';
import type { SleepTimerMode, TtsWordRange } from '../../types/epub';

interface TtsPlayerBarProps {
  visible: boolean;
  isPlaying: boolean;
  currentText: string;
  currentWordRange: TtsWordRange | null;
  currentIndex: number;
  totalSegments: number;
  rate: number;
  pitch: number;
  voices: SpeechSynthesisVoice[];
  selectedVoiceURI: string | null;
  sleepTimerMode: SleepTimerMode;
  sleepTimerRemainingSec: number | null;
  onTogglePlayPause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onRateChange: (rate: number) => void;
  onPitchChange: (pitch: number) => void;
  onVoiceChange: (uri: string | null) => void;
  onPreviewVoice: (uri: string | null) => void;
  onSleepTimerChange: (mode: SleepTimerMode) => void;
  onStop: () => void;
}

const RATES = [0.75, 1, 1.25, 1.5, 2];
const PITCHES: Array<{ value: number; labelKey: TranslationKey }> = [
  { value: 0.9, labelKey: 'tts.pitch.low' },
  { value: 1, labelKey: 'tts.pitch.normal' },
  { value: 1.1, labelKey: 'tts.pitch.high' },
];

function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function TtsPlayerBar({
  visible,
  isPlaying,
  currentText,
  currentWordRange,
  currentIndex,
  totalSegments,
  rate,
  pitch,
  voices,
  selectedVoiceURI,
  sleepTimerMode,
  sleepTimerRemainingSec,
  onTogglePlayPause,
  onPrev,
  onNext,
  onRateChange,
  onPitchChange,
  onVoiceChange,
  onPreviewVoice,
  onSleepTimerChange,
  onStop,
}: TtsPlayerBarProps) {
  const { t } = useI18n();
  const { naturalVoices, localVoices } = useMemo(() => {
    const natural: SpeechSynthesisVoice[] = [];
    const local: SpeechSynthesisVoice[] = [];
    for (const v of voices) {
      if (isNaturalVoice(v)) natural.push(v);
      else local.push(v);
    }
    return { naturalVoices: natural, localVoices: local };
  }, [voices]);

  if (!visible) return null;

  const nextRate = () => {
    const idx = RATES.findIndex((r) => Math.abs(r - rate) < 0.05);
    const next = RATES[(idx + 1) % RATES.length];
    onRateChange(next);
  };

  const nextPitch = () => {
    const idx = PITCHES.findIndex((p) => Math.abs(p.value - pitch) < 0.04);
    const next = PITCHES[(idx + 1) % PITCHES.length];
    onPitchChange(next.value);
  };

  const activePitchKey =
    PITCHES.find((p) => Math.abs(p.value - pitch) < 0.04)?.labelKey ??
    'tts.pitch.normal';
  const activePitchLabel = t(activePitchKey);

  const renderKaraokeText = () => {
    const text = currentText || t('tts.readingFallback');
    if (
      !currentWordRange ||
      currentWordRange.start < 0 ||
      currentWordRange.end > text.length ||
      currentWordRange.start >= currentWordRange.end
    ) {
      return text;
    }

    return (
      <>
        <span>{text.slice(0, currentWordRange.start)}</span>
        <mark className="rounded bg-amber-400/35 px-0.5 font-semibold text-inherit">
          {text.slice(currentWordRange.start, currentWordRange.end)}
        </mark>
        <span>{text.slice(currentWordRange.end)}</span>
      </>
    );
  };

  return (
    <div
      role="region"
      aria-label={t('reader.readAloud')}
      className="folio-pop-in fixed bottom-18 left-1/2 z-30 flex w-[calc(100%-1.5rem)] max-w-3xl -translate-x-1/2 flex-col gap-2 rounded-2xl border px-3.5 py-2.5 shadow-2xl backdrop-blur-xl"
      style={{
        backgroundColor: 'var(--reader-surface-elevated)',
        borderColor: 'var(--reader-border)',
        color: 'var(--reader-text)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Controles principales */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onPrev}
            disabled={currentIndex <= 0}
            title={t('tts.prevSentence')}
            aria-label={t('tts.prevSentence')}
            className="flex h-8 w-8 items-center justify-center rounded-xl transition-colors hover:bg-black/5 disabled:opacity-35 dark:hover:bg-white/10"
          >
            <SkipBack className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onTogglePlayPause}
            title={isPlaying ? t('tts.pause') : t('tts.resume')}
            aria-label={isPlaying ? t('tts.pause') : t('tts.resume')}
            className="flex h-9 w-9 items-center justify-center rounded-full text-white shadow-sm transition-transform active:scale-95"
            style={{ backgroundColor: 'var(--reader-accent)' }}
          >
            {isPlaying ? (
              <Pause className="h-4 w-4" />
            ) : (
              <Play className="ml-0.5 h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            onClick={onNext}
            title={t('tts.nextSentence')}
            aria-label={t('tts.nextSentence')}
            className="flex h-8 w-8 items-center justify-center rounded-xl transition-colors hover:bg-black/5 dark:hover:bg-white/10"
          >
            <SkipForward className="h-4 w-4" />
          </button>
        </div>

        {/* Texto karaoke */}
        <div className="min-w-44 flex-1">
          <p className="line-clamp-2 text-xs leading-snug font-medium">
            {renderKaraokeText()}
          </p>
          {totalSegments > 0 && (
            <p
              className="mt-0.5 text-[10px] tabular-nums"
              style={{ color: 'var(--reader-text-muted)' }}
            >
              {t('tts.segmentOf', {
                current: currentIndex + 1,
                total: totalSegments,
              })}
            </p>
          )}
        </div>

        {/* Ajustes de voz, tono y temporizador */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={nextRate}
            title={t('tts.changeSpeed')}
            aria-label={t('tts.changeSpeed')}
            className="rounded-lg border px-2 py-1 text-[11px] font-semibold tabular-nums transition-colors hover:opacity-80"
            style={{
              backgroundColor: 'var(--reader-pill)',
              borderColor: 'var(--reader-border)',
            }}
          >
            {rate}x
          </button>

          <button
            type="button"
            onClick={nextPitch}
            title={t('tts.changePitch')}
            aria-label={t('tts.changePitch')}
            className="hidden rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors hover:opacity-80 sm:inline-block"
            style={{
              backgroundColor: 'var(--reader-pill)',
              borderColor: 'var(--reader-border)',
            }}
          >
            {t('tts.pitchLabel', { label: activePitchLabel })}
          </button>

          <div
            className="flex items-center gap-1 rounded-lg border px-1.5 py-0.5"
            style={{
              backgroundColor: 'var(--reader-pill)',
              borderColor: 'var(--reader-border)',
            }}
          >
            <Timer
              className={`h-3.5 w-3.5 ${
                sleepTimerMode !== 'off' ? 'text-amber-500' : 'opacity-65'
              }`}
            />
            <select
              value={sleepTimerMode}
              onChange={(e) =>
                onSleepTimerChange(e.target.value as SleepTimerMode)
              }
              aria-label="Sleep timer"
              className="bg-transparent py-0.5 text-[11px] focus:outline-none"
              style={{ color: 'var(--reader-text)' }}
            >
              <option value="off">{t('tts.timerOff')}</option>
              <option value="10m">10 min</option>
              <option value="15m">15 min</option>
              <option value="30m">30 min</option>
              <option value="60m">60 min</option>
              <option value="chapter">{t('tts.timerEndChapter')}</option>
            </select>
            {sleepTimerRemainingSec !== null && (
              <span className="text-[10px] font-semibold text-amber-500 tabular-nums">
                {formatCountdown(sleepTimerRemainingSec)}
              </span>
            )}
          </div>

          {voices.length > 0 && (
            <div className="flex items-center gap-1">
              <select
                value={selectedVoiceURI ?? ''}
                onChange={(e) => onVoiceChange(e.target.value || null)}
                aria-label={t('tts.autoVoice')}
                className="max-w-36 truncate rounded-lg border px-2 py-1 text-[11px] focus:outline-none"
                style={{
                  backgroundColor: 'var(--reader-pill)',
                  borderColor: 'var(--reader-border)',
                  color: 'var(--reader-text)',
                }}
              >
                <option value="">{t('tts.autoVoice')}</option>
                {naturalVoices.length > 0 && (
                  <optgroup label={t('tts.naturalVoices')}>
                    {naturalVoices.map((voice) => (
                      <option key={voice.voiceURI} value={voice.voiceURI}>
                        {voice.name} ({voice.lang})
                      </option>
                    ))}
                  </optgroup>
                )}
                {localVoices.length > 0 && (
                  <optgroup label={t('tts.systemVoices')}>
                    {localVoices.map((voice) => (
                      <option key={voice.voiceURI} value={voice.voiceURI}>
                        {voice.name} ({voice.lang})
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>

              <button
                type="button"
                onClick={() => onPreviewVoice(selectedVoiceURI)}
                title={t('tts.previewVoice')}
                aria-label={t('tts.previewVoice')}
                className="flex h-7 w-7 items-center justify-center rounded-lg border hover:opacity-80"
                style={{
                  backgroundColor: 'var(--reader-pill)',
                  borderColor: 'var(--reader-border)',
                }}
              >
                <Volume2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onStop}
            title={t('tts.close')}
            aria-label={t('tts.close')}
            className="flex h-8 w-8 items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
