import { useEffect, useRef, type FormEvent } from 'react';
import { Loader2, Search, X } from 'lucide-react';
import { useI18n } from '../../lib/i18n';
import type { SearchResult } from '../../types/epub';

interface SearchDrawerProps {
  open: boolean;
  query: string;
  results: SearchResult[];
  isSearching: boolean;
  truncated: boolean;
  hasSearched: boolean;
  progress: { current: number; total: number } | null;
  onQueryChange: (q: string) => void;
  onSearch: (q: string) => void;
  onSelectResult: (cfi: string) => void;
  onClose: () => void;
}

function renderHighlightedExcerpt(excerpt: string, query: string) {
  const q = query.trim();
  if (!q) return excerpt;

  const lowerExcerpt = excerpt.toLowerCase();
  const lowerQuery = q.toLowerCase();
  const parts: Array<{ text: string; match: boolean }> = [];

  let cursor = 0;
  let foundAt = lowerExcerpt.indexOf(lowerQuery, cursor);
  while (foundAt !== -1) {
    if (foundAt > cursor) {
      parts.push({ text: excerpt.slice(cursor, foundAt), match: false });
    }
    parts.push({
      text: excerpt.slice(foundAt, foundAt + q.length),
      match: true,
    });
    cursor = foundAt + q.length;
    foundAt = lowerExcerpt.indexOf(lowerQuery, cursor);
  }
  if (cursor < excerpt.length) {
    parts.push({ text: excerpt.slice(cursor), match: false });
  }

  return parts.map((part, idx) =>
    part.match ? (
      <mark
        key={idx}
        className="rounded bg-amber-300/75 px-0.5 text-stone-900 dark:bg-amber-400/35 dark:text-amber-100"
      >
        {part.text}
      </mark>
    ) : (
      <span key={idx}>{part.text}</span>
    ),
  );
}

export function SearchDrawer({
  open,
  query,
  results,
  isSearching,
  truncated,
  hasSearched,
  progress,
  onQueryChange,
  onSearch,
  onSelectResult,
  onClose,
}: SearchDrawerProps) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      window.setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSearch(query);
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div
        aria-hidden="true"
        className="fixed inset-0 bg-black/30 backdrop-blur-[1px]"
        onClick={onClose}
      />

      <aside
        aria-label={t('search.title')}
        className="relative z-10 flex h-full w-80 max-w-[90vw] flex-col border-l shadow-2xl sm:w-96"
        style={{
          backgroundColor: 'var(--reader-surface-elevated)',
          borderColor: 'var(--reader-border)',
          color: 'var(--reader-text)',
        }}
      >
        <div
          className="border-b p-3.5"
          style={{ borderColor: 'var(--reader-border)' }}
        >
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="text-xs font-semibold tracking-wider uppercase opacity-80">
              {t('search.title')}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('common.close')}
              className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="flex gap-2">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2"
                style={{ color: 'var(--reader-text-muted)' }}
              />
              <input
                ref={inputRef}
                type="search"
                value={query}
                onChange={(e) => onQueryChange(e.target.value)}
                placeholder={t('search.placeholder')}
                className="w-full rounded-xl border py-1.5 pr-3 pl-8 text-xs focus:ring-2 focus:ring-amber-500/40 focus:outline-none"
                style={{
                  backgroundColor: 'var(--reader-pill)',
                  borderColor: 'var(--reader-border)',
                  color: 'var(--reader-text)',
                }}
              />
            </div>

            <button
              type="submit"
              disabled={!query.trim() || isSearching}
              className="rounded-xl px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              style={{ backgroundColor: 'var(--reader-accent)' }}
            >
              {t('search.submit')}
            </button>
          </form>

          {isSearching && progress && (
            <div className="mt-2.5 flex items-center gap-2 text-[11px] opacity-80">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>
                {t('search.progress', {
                  current: progress.current,
                  total: progress.total,
                })}
              </span>
            </div>
          )}

          {!isSearching && hasSearched && (
            <p
              className="mt-2 text-[11px]"
              style={{ color: 'var(--reader-text-muted)' }}
            >
              {results.length === 0
                ? t('search.noMatches')
                : truncated
                  ? t('search.truncated', { count: results.length })
                  : results.length === 1
                    ? t('search.matchOne')
                    : t('search.matchMany', { count: results.length })}
            </p>
          )}
        </div>

        <div className="folio-scroll flex-1 overflow-y-auto p-3">
          {!hasSearched && !isSearching ? (
            <div className="py-12 text-center">
              <Search
                className="mx-auto mb-2 h-7 w-7 opacity-35"
                style={{ color: 'var(--reader-text-muted)' }}
              />
              <p
                className="text-xs"
                style={{ color: 'var(--reader-text-muted)' }}
              >
                {t('search.emptyPrompt')}
              </p>
            </div>
          ) : (
            <ul className="space-y-2">
              {results.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectResult(item.cfi);
                      if (window.innerWidth < 768) onClose();
                    }}
                    className="w-full rounded-xl border p-3 text-left transition-colors hover:bg-black/5 dark:hover:bg-white/5"
                    style={{ borderColor: 'var(--reader-border)' }}
                  >
                    <p
                      className="mb-1 truncate text-[11px] font-semibold"
                      style={{ color: 'var(--reader-accent)' }}
                    >
                      {item.chapterTitle}
                    </p>
                    <p className="text-xs leading-relaxed">
                      {renderHighlightedExcerpt(item.excerpt, query)}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>
    </div>
  );
}
