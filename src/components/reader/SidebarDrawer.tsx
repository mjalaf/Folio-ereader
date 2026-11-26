import { useState } from 'react';
import {
  Bookmark,
  Download,
  Highlighter,
  List,
  MessageSquare,
  Trash2,
  X,
} from 'lucide-react';
import { HIGHLIGHT_COLORS } from '../../lib/epubThemes';
import { formatRelativeDate } from '../../lib/formatters';
import { useI18n } from '../../lib/i18n';
import type {
  BookmarkRecord,
  HighlightRecord,
  TocItem,
} from '../../types/epub';

export type SidebarTab = 'toc' | 'bookmarks' | 'highlights';

export type NoteExportFormat = 'markdown' | 'obsidian' | 'anki';

interface SidebarDrawerProps {
  open: boolean;
  activeTab: SidebarTab;
  toc: TocItem[];
  activeChapterHref: string | null;
  bookmarks: BookmarkRecord[];
  highlights: HighlightRecord[];
  onChangeTab: (tab: SidebarTab) => void;
  onClose: () => void;
  onSelectToc: (href: string) => void;
  onSelectBookmark: (cfi: string) => void;
  onDeleteBookmark: (id: string) => void;
  onSelectHighlight: (cfiRange: string) => void;
  onUpdateHighlightNote: (id: string, note: string) => Promise<void>;
  onDeleteHighlight: (id: string) => void;
  onExportNotes: (format: NoteExportFormat) => void;
}

function normalizeHref(href?: string | null): string {
  if (!href) return '';
  return href.split('#')[0].replace(/^\.\//, '').replace(/^\/+/, '').toLowerCase();
}

export function SidebarDrawer({
  open,
  activeTab,
  toc,
  activeChapterHref,
  bookmarks,
  highlights,
  onChangeTab,
  onClose,
  onSelectToc,
  onSelectBookmark,
  onDeleteBookmark,
  onSelectHighlight,
  onUpdateHighlightNote,
  onDeleteHighlight,
  onExportNotes,
}: SidebarDrawerProps) {
  const { lang, t } = useI18n();
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  if (!open) return null;

  const activeNorm = normalizeHref(activeChapterHref);
  const colorMap = new Map(HIGHLIGHT_COLORS.map((c) => [c.id, c.swatch]));

  const renderTocItems = (items: TocItem[], depth = 0) => (
    <ul className="space-y-0.5">
      {items.map((item) => {
        const itemNorm = normalizeHref(item.href);
        const isCurrent =
          Boolean(activeNorm) &&
          Boolean(itemNorm) &&
          (activeNorm === itemNorm ||
            activeNorm.endsWith(itemNorm) ||
            itemNorm.endsWith(activeNorm));

        return (
          <li key={`${item.id}-${item.href}`}>
            <button
              type="button"
              onClick={() => {
                onSelectToc(item.href);
                if (window.innerWidth < 768) onClose();
              }}
              className={`flex w-full items-center rounded-xl py-2 pr-3 text-left text-xs leading-snug transition-colors ${
                isCurrent
                  ? 'font-semibold'
                  : 'opacity-85 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10'
              }`}
              style={{
                paddingLeft: `${12 + depth * 14}px`,
                backgroundColor: isCurrent ? 'var(--reader-pill)' : undefined,
                color: isCurrent ? 'var(--reader-accent)' : 'var(--reader-text)',
              }}
            >
              <span className="line-clamp-2">{item.label}</span>
            </button>
            {item.subitems?.length > 0 && renderTocItems(item.subitems, depth + 1)}
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="fixed inset-0 z-40 flex">
      <div
        aria-hidden="true"
        className="fixed inset-0 bg-black/35 backdrop-blur-[1px]"
        onClick={onClose}
      />

      <aside
        aria-label="Panel del libro"
        className="relative z-10 flex h-full w-80 max-w-[88vw] flex-col border-r shadow-2xl sm:w-96"
        style={{
          backgroundColor: 'var(--reader-surface-elevated)',
          borderColor: 'var(--reader-border)',
          color: 'var(--reader-text)',
        }}
      >
        {/* Cabecera del drawer */}
        <div
          className="flex items-center justify-between border-b px-4 py-3"
          style={{ borderColor: 'var(--reader-border)' }}
        >
          <div
            className="grid flex-1 grid-cols-3 gap-1 rounded-xl p-1"
            style={{ backgroundColor: 'var(--reader-pill)' }}
          >
            <button
              type="button"
              onClick={() => onChangeTab('toc')}
              className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-medium transition-all ${
                activeTab === 'toc' ? 'shadow-sm' : 'opacity-70 hover:opacity-100'
              }`}
              style={{
                backgroundColor:
                  activeTab === 'toc'
                    ? 'var(--reader-surface-elevated)'
                    : 'transparent',
              }}
            >
              <List className="h-3.5 w-3.5" />
              <span>{t('sidebar.toc')}</span>
            </button>

            <button
              type="button"
              onClick={() => onChangeTab('bookmarks')}
              className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-medium transition-all ${
                activeTab === 'bookmarks'
                  ? 'shadow-sm'
                  : 'opacity-70 hover:opacity-100'
              }`}
              style={{
                backgroundColor:
                  activeTab === 'bookmarks'
                    ? 'var(--reader-surface-elevated)'
                    : 'transparent',
              }}
            >
              <Bookmark className="h-3.5 w-3.5" />
              <span>{t('sidebar.bookmarksShort', { count: bookmarks.length })}</span>
            </button>

            <button
              type="button"
              onClick={() => onChangeTab('highlights')}
              className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-medium transition-all ${
                activeTab === 'highlights'
                  ? 'shadow-sm'
                  : 'opacity-70 hover:opacity-100'
              }`}
              style={{
                backgroundColor:
                  activeTab === 'highlights'
                    ? 'var(--reader-surface-elevated)'
                    : 'transparent',
              }}
            >
              <Highlighter className="h-3.5 w-3.5" />
              <span>{t('sidebar.notesShort', { count: highlights.length })}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="ml-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-colors hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Contenido */}
        <div className="folio-scroll flex-1 overflow-y-auto p-3">
          {activeTab === 'toc' && (
            <>
              {toc.length === 0 ? (
                <p
                  className="py-10 text-center text-xs"
                  style={{ color: 'var(--reader-text-muted)' }}
                >
                  {t('sidebar.noToc')}
                </p>
              ) : (
                renderTocItems(toc)
              )}
            </>
          )}

          {activeTab === 'bookmarks' && (
            <>
              {bookmarks.length === 0 ? (
                <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
                  <Bookmark
                    className="mb-2.5 h-7 w-7 opacity-40"
                    style={{ color: 'var(--reader-text-muted)' }}
                  />
                  <p className="text-xs font-medium">
                    {t('sidebar.noBookmarks')}
                  </p>
                  <p
                    className="mt-1 text-[11px]"
                    style={{ color: 'var(--reader-text-muted)' }}
                  >
                    {t('sidebar.noBookmarksHint')}
                  </p>
                </div>
              ) : (
                <ul className="space-y-2">
                  {bookmarks.map((bm) => (
                    <li
                      key={bm.id}
                      className="group rounded-xl border p-3 transition-colors"
                      style={{ borderColor: 'var(--reader-border)' }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectBookmark(bm.cfi);
                            if (window.innerWidth < 768) onClose();
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <p className="truncate text-xs font-semibold">
                            {bm.chapterTitle}
                          </p>
                          {bm.excerpt && (
                            <p
                              className="mt-1 line-clamp-2 text-[11px] leading-relaxed"
                              style={{ color: 'var(--reader-text-muted)' }}
                            >
                              {bm.excerpt}
                            </p>
                          )}
                          <p
                            className="mt-1.5 text-[10px] font-medium"
                            style={{ color: 'var(--reader-accent)' }}
                          >
                            {Math.round(bm.progress * 100)}% ·{' '}
                            {formatRelativeDate(bm.createdAt, lang)}
                          </p>
                        </button>

                        <button
                          type="button"
                          onClick={() => onDeleteBookmark(bm.id)}
                          title={t('sidebar.deleteBookmark')}
                          aria-label={t('sidebar.deleteBookmark')}
                          className="rounded-lg p-1.5 opacity-60 transition-opacity hover:bg-red-500/10 hover:text-red-500 hover:opacity-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}

          {activeTab === 'highlights' && (
            <>
              {highlights.length > 0 && (
                <div className="mb-3 flex flex-wrap items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => onExportNotes('markdown')}
                    className="inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition-colors hover:opacity-85"
                    style={{
                      backgroundColor: 'var(--reader-pill)',
                      borderColor: 'var(--reader-border)',
                    }}
                  >
                    <Download className="h-3 w-3" />
                    Markdown
                  </button>
                  <button
                    type="button"
                    onClick={() => onExportNotes('obsidian')}
                    className="inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition-colors hover:opacity-85"
                    style={{
                      backgroundColor: 'var(--reader-pill)',
                      borderColor: 'var(--reader-border)',
                    }}
                  >
                    <Download className="h-3 w-3" />
                    Obsidian
                  </button>
                  <button
                    type="button"
                    onClick={() => onExportNotes('anki')}
                    className="inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition-colors hover:opacity-85"
                    style={{
                      backgroundColor: 'var(--reader-pill)',
                      borderColor: 'var(--reader-border)',
                    }}
                  >
                    <Download className="h-3 w-3" />
                    Anki (.csv)
                  </button>
                </div>
              )}

              {highlights.length === 0 ? (
                <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
                  <Highlighter
                    className="mb-2.5 h-7 w-7 opacity-40"
                    style={{ color: 'var(--reader-text-muted)' }}
                  />
                  <p className="text-xs font-medium">
                    {t('sidebar.noNotes')}
                  </p>
                  <p
                    className="mt-1 text-[11px]"
                    style={{ color: 'var(--reader-text-muted)' }}
                  >
                    {t('sidebar.noNotesHint')}
                  </p>
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {highlights.map((item) => {
                    const swatch = colorMap.get(item.color) ?? '#facc15';
                    const isEditing = editingNoteId === item.id;

                    return (
                      <li
                        key={item.id}
                        className="rounded-xl border p-3"
                        style={{ borderColor: 'var(--reader-border)' }}
                      >
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: swatch }}
                            />
                            <span
                              className="truncate text-[11px] font-medium"
                              style={{ color: 'var(--reader-text-muted)' }}
                            >
                              {item.chapterTitle}
                            </span>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingNoteId(item.id);
                                setNoteDraft(item.note);
                              }}
                              title={
                                item.note
                                  ? t('sidebar.editNote')
                                  : t('sidebar.addNote')
                              }
                              aria-label={
                                item.note
                                  ? t('sidebar.editNote')
                                  : t('sidebar.addNote')
                              }
                              className="rounded-lg p-1 opacity-65 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
                            >
                              <MessageSquare className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteHighlight(item.id)}
                              title={t('sidebar.deleteHighlight')}
                              aria-label={t('sidebar.deleteHighlight')}
                              className="rounded-lg p-1 opacity-65 hover:bg-red-500/10 hover:text-red-500 hover:opacity-100"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            onSelectHighlight(item.cfiRange);
                            if (window.innerWidth < 768) onClose();
                          }}
                          className="block w-full border-l-2 pl-2.5 text-left text-xs leading-relaxed hover:opacity-85"
                          style={{ borderColor: swatch }}
                        >
                          &ldquo;{item.text}&rdquo;
                        </button>

                        {isEditing ? (
                          <div className="mt-2.5 space-y-2">
                            <textarea
                              rows={2}
                              value={noteDraft}
                              onChange={(e) => setNoteDraft(e.target.value)}
                              placeholder={t('sidebar.notePlaceholder')}
                              className="w-full rounded-lg border p-2 text-xs focus:ring-2 focus:ring-amber-500/40 focus:outline-none"
                              style={{
                                backgroundColor: 'var(--reader-pill)',
                                borderColor: 'var(--reader-border)',
                                color: 'var(--reader-text)',
                              }}
                            />
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingNoteId(null)}
                                className="rounded-lg px-2.5 py-1 text-[11px] font-medium opacity-75 hover:opacity-100"
                              >
                                {t('common.cancel')}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  void onUpdateHighlightNote(item.id, noteDraft);
                                  setEditingNoteId(null);
                                }}
                                className="rounded-lg px-2.5 py-1 text-[11px] font-semibold text-white"
                                style={{ backgroundColor: 'var(--reader-accent)' }}
                              >
                                {t('common.save')}
                              </button>
                            </div>
                          </div>
                        ) : (
                          item.note && (
                            <p
                              className="mt-2 rounded-lg px-2.5 py-1.5 text-[11px] leading-relaxed"
                              style={{ backgroundColor: 'var(--reader-pill)' }}
                            >
                              {item.note}
                            </p>
                          )
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
