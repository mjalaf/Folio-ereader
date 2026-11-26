import { useEffect, useRef, useState, type DragEvent } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Clock3,
  Folder,
  Heart,
  MoreHorizontal,
  Pencil,
  Trash2,
} from 'lucide-react';
import { formatProgressLabel, formatRelativeDate } from '../../lib/formatters';
import { useI18n } from '../../lib/i18n';
import { deriveBookStatus } from '../../lib/stats';
import type { BookRecord, ReadingStatus } from '../../types/epub';
import { BookCoverFallback } from './BookCoverFallback';

interface BookCardProps {
  book: BookRecord;
  folderPaths?: Array<{ id: string; label: string }>;
  onOpen: (bookId: string) => void;
  onToggleFavorite: (bookId: string) => void;
  onEditMetadata: (book: BookRecord) => void;
  onAssignFolders?: (book: BookRecord) => void;
  onSelectFolder?: (folderId: string) => void;
  onSetStatus: (bookId: string, status: ReadingStatus | null) => void;
  onRequestDelete: (book: BookRecord) => void;
}

export function BookCard({
  book,
  folderPaths,
  onOpen,
  onToggleFavorite,
  onEditMetadata,
  onAssignFolders,
  onSelectFolder,
  onSetStatus,
  onRequestDelete,
}: BookCardProps) {
  const { lang, t } = useI18n();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [menuOpen]);

  const progressPct = Math.round(Math.max(0, Math.min(1, book.progress)) * 100);
  const status = deriveBookStatus(book);
  const badgeText =
    status === 'finished'
      ? t('card.readBadge')
      : formatProgressLabel(book.progress, lang);
  const formatLabel =
    book.format && book.format !== 'epub' ? book.format.toUpperCase() : null;

  const handleDragStart = (e: DragEvent<HTMLElement>) => {
    if (!e.dataTransfer) return;
    e.dataTransfer.setData('application/x-folio-book-id', book.id);
    e.dataTransfer.setData('text/plain', book.title);
    e.dataTransfer.effectAllowed = 'move';
  };

  return (
    <article
      draggable
      onDragStart={handleDragStart}
      className="group relative flex flex-col"
    >
      <div className="relative">
        <button
          type="button"
          onClick={() => onOpen(book.id)}
          className="relative block aspect-[2/3] w-full overflow-hidden rounded-lg border shadow-[0_6px_20px_-6px_rgba(0,0,0,0.22)] transition-all duration-200 group-hover:-translate-y-1 group-hover:shadow-[0_14px_28px_-8px_rgba(0,0,0,0.3)] focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none"
          style={{ borderColor: 'var(--reader-border)' }}
          aria-label={`Abrir ${book.title}`}
        >
          {book.coverDataUrl ? (
            <img
              src={book.coverDataUrl}
              alt={`Portada de ${book.title}`}
              className="h-full w-full object-cover"
              loading="lazy"
            />
          ) : (
            <BookCoverFallback title={book.title} author={book.author} />
          )}

          {book.coverDataUrl && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 w-2.5 bg-gradient-to-r from-black/30 to-transparent"
            />
          )}

          <div className="absolute top-2.5 left-2.5 flex items-center gap-1">
            <span className="rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-white backdrop-blur-sm">
              {badgeText}
            </span>
            {formatLabel && (
              <span className="rounded-full bg-amber-600/85 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-white backdrop-blur-sm">
                {formatLabel}
              </span>
            )}
          </div>

          {progressPct > 0 && (
            <div className="absolute inset-x-0 bottom-0 h-1 bg-black/25">
              <div
                className="h-full bg-amber-500 transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          )}
        </button>

        {/* Botón rápido de favorito */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(book.id);
          }}
          aria-label={
            book.isFavorite
              ? t('card.removeFavorite')
              : t('card.addFavorite')
          }
          title={
            book.isFavorite
              ? t('card.removeFavorite')
              : t('card.addFavorite')
          }
          className={`absolute right-2 bottom-2.5 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-black/55 backdrop-blur-sm transition-opacity ${
            book.isFavorite
              ? 'text-rose-400 opacity-100'
              : 'text-white opacity-75 sm:opacity-0 sm:group-hover:opacity-100'
          }`}
        >
          <Heart
            className="h-3.5 w-3.5"
            fill={book.isFavorite ? 'currentColor' : 'none'}
          />
        </button>

        {/* Menú contextual */}
        <div ref={menuRef} className="absolute top-2 right-2 z-20">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((prev) => !prev);
            }}
            aria-label={`Opciones para ${book.title}`}
            aria-expanded={menuOpen}
            className="flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-white opacity-85 backdrop-blur-sm transition-opacity hover:bg-black/75 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>

          {menuOpen && (
            <div
              className="folio-pop-in absolute right-0 mt-1.5 w-52 overflow-hidden rounded-xl border py-1 shadow-xl backdrop-blur-md"
              style={{
                backgroundColor: 'var(--reader-surface-elevated)',
                borderColor: 'var(--reader-border)',
                color: 'var(--reader-text)',
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpen(book.id);
                }}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/5"
              >
                <BookOpen className="h-3.5 w-3.5 opacity-75" />
                {t('card.openBook')}
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onToggleFavorite(book.id);
                }}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/5"
              >
                <Heart
                  className={`h-3.5 w-3.5 ${
                    book.isFavorite ? 'text-rose-500' : 'opacity-75'
                  }`}
                  fill={book.isFavorite ? 'currentColor' : 'none'}
                />
                {book.isFavorite
                  ? t('card.removeFavorite')
                  : t('card.addFavorite')}
              </button>

              {onAssignFolders && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onAssignFolders(book);
                  }}
                  className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/5"
                >
                  <Folder className="h-3.5 w-3.5 text-amber-500" />
                  {t('card.organizeFolders')}
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onEditMetadata(book);
                }}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/5"
              >
                <Pencil className="h-3.5 w-3.5 opacity-75" />
                {t('card.editMetadata')}
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onSetStatus(
                    book.id,
                    status === 'finished' ? 'unread' : 'finished',
                  );
                }}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/5"
              >
                {status === 'finished' ? (
                  <>
                    <Clock3 className="h-3.5 w-3.5 opacity-75" />
                    {t('card.markUnread')}
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                    {t('card.markFinished')}
                  </>
                )}
              </button>

              <div
                className="my-1 border-t"
                style={{ borderColor: 'var(--reader-border)' }}
              />

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onRequestDelete(book);
                }}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-red-600 transition-colors hover:bg-red-500/10 dark:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {t('card.deleteBook')}
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="mt-2.5 flex flex-col gap-0.5 px-0.5">
        <button
          type="button"
          onClick={() => onOpen(book.id)}
          className="line-clamp-2 text-left text-sm leading-snug font-semibold tracking-tight hover:underline"
          style={{ color: 'var(--reader-text)' }}
        >
          {book.title}
        </button>
        <p
          className="line-clamp-1 text-xs"
          style={{ color: 'var(--reader-text-muted)' }}
        >
          {book.author}
        </p>
        <p
          className="text-[11px] opacity-80"
          style={{ color: 'var(--reader-text-muted)' }}
        >
          {formatRelativeDate(book.lastReadAt, lang)}
        </p>
        {folderPaths && folderPaths.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1">
            {folderPaths.slice(0, 2).map((fp) => (
              <button
                key={fp.id}
                type="button"
                onClick={() => onSelectFolder?.(fp.id)}
                title={`Ir a ${fp.label}`}
                className="inline-flex max-w-full items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium transition-opacity hover:opacity-85"
                style={{
                  backgroundColor: 'var(--reader-pill)',
                  borderColor: 'var(--reader-border)',
                  color: 'var(--reader-text-muted)',
                }}
              >
                <Folder className="h-2.5 w-2.5 shrink-0 text-amber-500" />
                <span className="truncate">{fp.label}</span>
              </button>
            ))}
            {folderPaths.length > 2 && (
              <span
                className="px-1 text-[10px]"
                style={{ color: 'var(--reader-text-muted)' }}
              >
                +{folderPaths.length - 2}
              </span>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
