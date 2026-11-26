import { useEffect, useRef, useState } from 'react';
import {
  BookA,
  Check,
  Copy,
  Languages,
  Loader2,
  MessageSquarePlus,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import {
  lookupDefinition,
  TRANSLATION_LANGUAGES,
  translateText,
  type DictionaryEntry,
  type TranslationResult,
} from '../../lib/dictionary';
import { HIGHLIGHT_COLORS } from '../../lib/epubThemes';
import type { HighlightColor, SelectionPopoverState } from '../../types/epub';

interface HighlightPopoverProps {
  state: SelectionPopoverState | null;
  ttsSupported: boolean;
  bookLanguage?: string;
  targetLang: string;
  onChangeTargetLang: (lang: string) => void;
  onCreateHighlight: (color: HighlightColor, note?: string) => void;
  onUpdateHighlight: (
    id: string,
    patch: { color?: HighlightColor; note?: string },
  ) => void;
  onDeleteHighlight: (id: string) => void;
  onSpeakSelection: (text: string) => void;
  onClose: () => void;
}

type ToolPanel = null | 'note' | 'define' | 'translate';

export function HighlightPopover({
  state,
  ttsSupported,
  bookLanguage,
  targetLang,
  onChangeTargetLang,
  onCreateHighlight,
  onUpdateHighlight,
  onDeleteHighlight,
  onSpeakSelection,
  onClose,
}: HighlightPopoverProps) {
  const [activePanel, setActivePanel] = useState<ToolPanel>(null);
  const [noteText, setNoteText] = useState('');
  const [selectedColor, setSelectedColor] = useState<HighlightColor>('yellow');
  const [copied, setCopied] = useState(false);

  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [definition, setDefinition] = useState<DictionaryEntry | null>(null);
  const [translation, setTranslation] = useState<TranslationResult | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    abortRef.current?.abort();
    setLookupLoading(false);
    setLookupError(null);
    setDefinition(null);
    setTranslation(null);

    if (!state) return;
    if (state.mode === 'edit') {
      setNoteText(state.highlight.note);
      setSelectedColor(state.highlight.color);
      setActivePanel(state.highlight.note ? 'note' : null);
    } else {
      setNoteText('');
      setSelectedColor('yellow');
      setActivePanel(null);
    }
    setCopied(false);
  }, [state]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  if (!state) return null;

  const selectedText =
    state.mode === 'create' ? state.text : state.highlight.text;

  const viewportWidth =
    typeof window !== 'undefined' ? window.innerWidth : 1024;
  const viewportHeight =
    typeof window !== 'undefined' ? window.innerHeight : 768;

  const hasExpandedPanel = activePanel !== null;
  const panelWidth = hasExpandedPanel ? 320 : 296;
  const estimatedHeight =
    activePanel === 'define' || activePanel === 'translate'
      ? 240
      : activePanel === 'note'
        ? 176
        : 56;

  const left = Math.max(
    12,
    Math.min(viewportWidth - panelWidth - 12, state.x - panelWidth / 2),
  );
  const top =
    state.placement === 'top'
      ? Math.max(58, state.y - estimatedHeight)
      : Math.min(viewportHeight - estimatedHeight - 16, state.y + 10);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(selectedText);
      setCopied(true);
      window.setTimeout(() => onClose(), 450);
    } catch {
      onClose();
    }
  };

  const handleDefine = async () => {
    if (activePanel === 'define') {
      setActivePanel(null);
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setActivePanel('define');
    setLookupLoading(true);
    setLookupError(null);
    setDefinition(null);
    try {
      const entry = await lookupDefinition(
        selectedText,
        bookLanguage,
        controller.signal,
      );
      if (!controller.signal.aborted) {
        setDefinition(entry);
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setLookupError(
          err instanceof Error
            ? err.message
            : 'No se pudo consultar el diccionario.',
        );
      }
    } finally {
      if (!controller.signal.aborted) {
        setLookupLoading(false);
      }
    }
  };

  const runTranslate = async (lang: string) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setActivePanel('translate');
    setLookupLoading(true);
    setLookupError(null);
    setTranslation(null);
    try {
      const res = await translateText(
        selectedText,
        bookLanguage,
        lang,
        controller.signal,
      );
      if (!controller.signal.aborted) {
        setTranslation(res);
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setLookupError(
          err instanceof Error
            ? err.message
            : 'No se pudo traducir el texto.',
        );
      }
    } finally {
      if (!controller.signal.aborted) {
        setLookupLoading(false);
      }
    }
  };

  const handleTranslateToggle = () => {
    if (activePanel === 'translate') {
      setActivePanel(null);
      return;
    }
    void runTranslate(targetLang);
  };

  return (
    <div
      role="dialog"
      aria-label="Opciones de selección"
      onMouseDown={(e) => e.stopPropagation()}
      className="folio-pop-in fixed z-50 rounded-2xl border p-2 shadow-2xl backdrop-blur-xl"
      style={{
        left: `${left}px`,
        top: `${top}px`,
        width: `${panelWidth}px`,
        backgroundColor: 'var(--reader-surface-elevated)',
        borderColor: 'var(--reader-border)',
        color: 'var(--reader-text)',
      }}
    >
      <div className="flex items-center justify-between gap-1">
        {/* Selector de color */}
        <div className="flex items-center gap-1 px-1">
          {HIGHLIGHT_COLORS.map((color) => {
            const isActive =
              state.mode === 'edit'
                ? state.highlight.color === color.id
                : activePanel === 'note' && selectedColor === color.id;
            return (
              <button
                key={color.id}
                type="button"
                title={`Resaltar en ${color.label.toLowerCase()}`}
                aria-label={`Resaltar en ${color.label.toLowerCase()}`}
                onClick={() => {
                  if (state.mode === 'create') {
                    if (activePanel === 'note') {
                      setSelectedColor(color.id);
                    } else {
                      onCreateHighlight(color.id);
                    }
                  } else {
                    setSelectedColor(color.id);
                    onUpdateHighlight(state.highlight.id, { color: color.id });
                  }
                }}
                className={`h-4.5 w-4.5 rounded-full border border-black/15 transition-transform hover:scale-110 ${
                  isActive ? 'ring-2 ring-amber-500 ring-offset-1' : ''
                }`}
                style={{ backgroundColor: color.swatch }}
              />
            );
          })}
        </div>

        <div
          className="h-4 w-px"
          style={{ backgroundColor: 'var(--reader-border)' }}
        />

        {/* Acciones */}
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() =>
              setActivePanel((prev) => (prev === 'note' ? null : 'note'))
            }
            title="Añadir o editar nota"
            aria-label="Añadir o editar nota"
            className={`flex h-7 w-7 items-center justify-center rounded-lg ${
              activePanel === 'note'
                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                : 'hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => void handleDefine()}
            title="Definir palabra"
            aria-label="Definir palabra"
            className={`flex h-7 w-7 items-center justify-center rounded-lg ${
              activePanel === 'define'
                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                : 'hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <BookA className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={handleTranslateToggle}
            title="Traducir selección"
            aria-label="Traducir selección"
            className={`flex h-7 w-7 items-center justify-center rounded-lg ${
              activePanel === 'translate'
                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                : 'hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <Languages className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => void handleCopy()}
            title="Copiar texto"
            aria-label="Copiar texto"
            className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-500" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
          </button>

          {ttsSupported && (
            <button
              type="button"
              onClick={() => {
                onSpeakSelection(selectedText);
                onClose();
              }}
              title="Leer selección en voz alta"
              aria-label="Leer selección en voz alta"
              className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
            >
              <Volume2 className="h-3.5 w-3.5" />
            </button>
          )}

          {state.mode === 'edit' && (
            <button
              type="button"
              onClick={() => onDeleteHighlight(state.highlight.id)}
              title="Eliminar resaltado"
              aria-label="Eliminar resaltado"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-red-500 hover:bg-red-500/10"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar menú de selección"
            className="flex h-7 w-7 items-center justify-center rounded-lg opacity-65 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {activePanel === 'note' && (
        <div
          className="mt-2 border-t pt-2"
          style={{ borderColor: 'var(--reader-border)' }}
        >
          <textarea
            rows={2}
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder="Escribe una nota para este pasaje..."
            className="w-full rounded-xl border p-2 text-xs focus:ring-2 focus:ring-amber-500/40 focus:outline-none"
            style={{
              backgroundColor: 'var(--reader-pill)',
              borderColor: 'var(--reader-border)',
              color: 'var(--reader-text)',
            }}
          />
          <div className="mt-1.5 flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (state.mode === 'create') {
                  onCreateHighlight(selectedColor, noteText);
                } else {
                  onUpdateHighlight(state.highlight.id, {
                    color: selectedColor,
                    note: noteText,
                  });
                }
              }}
              className="rounded-lg px-3 py-1 text-[11px] font-semibold text-white"
              style={{ backgroundColor: 'var(--reader-accent)' }}
            >
              Guardar
            </button>
          </div>
        </div>
      )}

      {activePanel === 'define' && (
        <div
          className="folio-scroll mt-2 max-h-44 overflow-y-auto border-t pt-2 text-xs"
          style={{ borderColor: 'var(--reader-border)' }}
        >
          {lookupLoading ? (
            <div className="flex items-center gap-2 py-2 opacity-75">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Consultando diccionario...</span>
            </div>
          ) : lookupError ? (
            <p className="text-[11px] text-red-500">{lookupError}</p>
          ) : definition ? (
            <div className="space-y-2">
              <div className="flex items-baseline justify-between">
                <span className="font-semibold capitalize">{definition.word}</span>
                <span className="text-[10px] opacity-60">{definition.source}</span>
              </div>
              {definition.meanings.map((m, idx) => (
                <div key={idx}>
                  <p
                    className="text-[10px] font-semibold uppercase"
                    style={{ color: 'var(--reader-accent)' }}
                  >
                    {m.partOfSpeech}
                  </p>
                  <ul className="mt-0.5 list-disc space-y-0.5 pl-4 text-[11px] leading-snug opacity-90">
                    {m.definitions.map((def, dIdx) => (
                      <li key={dIdx}>{def}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      )}

      {activePanel === 'translate' && (
        <div
          className="folio-scroll mt-2 max-h-44 overflow-y-auto border-t pt-2 text-xs"
          style={{ borderColor: 'var(--reader-border)' }}
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold opacity-75">
              Traducir a:
            </span>
            <select
              value={targetLang}
              onChange={(e) => {
                const nextLang = e.target.value;
                onChangeTargetLang(nextLang);
                void runTranslate(nextLang);
              }}
              className="rounded-lg border px-2 py-0.5 text-[11px]"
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
          </div>

          {lookupLoading ? (
            <div className="flex items-center gap-2 py-2 opacity-75">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Traduciendo...</span>
            </div>
          ) : lookupError ? (
            <p className="text-[11px] text-red-500">{lookupError}</p>
          ) : translation ? (
            <div>
              <p className="text-xs leading-relaxed">
                {translation.translatedText}
              </p>
              <p className="mt-1 text-[10px] opacity-55">
                {translation.source}
              </p>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
