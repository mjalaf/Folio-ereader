import { useEffect, useRef } from 'react';
import { ArrowUpRight, BookMarked, X } from 'lucide-react';
import type { FootnotePopoverState } from '../../types/epub';

interface FootnotePopoverProps {
  footnote: FootnotePopoverState | null;
  onJumpToHref?: (href: string) => void;
  onClose: () => void;
}

export function FootnotePopover({
  footnote,
  onJumpToHref,
  onClose,
}: FootnotePopoverProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!footnote) return;
    const handleOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [footnote, onClose]);

  if (!footnote) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
  const width = 320;
  const left = Math.max(12, Math.min(vw - width - 12, footnote.x - width / 2));
  const showAbove = footnote.y > vh * 0.55;
  const top = showAbove
    ? Math.max(64, footnote.y - 175)
    : Math.min(vh - 180, footnote.y + 14);

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Nota al pie"
      className="folio-pop-in fixed z-50 w-80 rounded-2xl border p-3.5 shadow-2xl backdrop-blur-xl"
      style={{
        left: `${left}px`,
        top: `${top}px`,
        backgroundColor: 'var(--reader-surface-elevated)',
        borderColor: 'var(--reader-border)',
        color: 'var(--reader-text)',
      }}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <BookMarked
            className="h-3.5 w-3.5"
            style={{ color: 'var(--reader-accent)' }}
          />
          <span className="text-xs font-semibold">
            {footnote.title || 'Nota al pie'}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar nota al pie"
          className="rounded-lg p-1 opacity-65 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <p className="folio-scroll max-h-36 overflow-y-auto text-xs leading-relaxed opacity-90">
        {footnote.text}
      </p>

      {footnote.href && onJumpToHref && (
        <div className="mt-2.5 flex justify-end">
          <button
            type="button"
            onClick={() => {
              onJumpToHref(footnote.href!);
              onClose();
            }}
            className="inline-flex items-center gap-1 text-[11px] font-semibold hover:underline"
            style={{ color: 'var(--reader-accent)' }}
          >
            <span>Ir a la nota en el texto</span>
            <ArrowUpRight className="h-3 w-3" />
          </button>
        </div>
      )}
    </div>
  );
}
