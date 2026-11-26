import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { Check, Folder, FolderPlus, ImagePlus, Trash2, X } from 'lucide-react';
import { buildFolderTree, flattenFolderTree } from '../../lib/folderTree';
import { useI18n } from '../../lib/i18n';
import { resizeCoverBlobToDataUrl } from '../../lib/imageUtils';
import type {
  BookRecord,
  CollectionRecord,
  ReadingStatus,
} from '../../types/epub';
import { BookCoverFallback } from './BookCoverFallback';

interface BookMetadataModalProps {
  book: BookRecord | null;
  collections: CollectionRecord[];
  onCreateCollection?: (
    name: string,
    parentId?: string | null,
  ) => Promise<CollectionRecord | null>;
  onSave: (
    bookId: string,
    patch: Partial<
      Pick<
        BookRecord,
        | 'title'
        | 'author'
        | 'publisher'
        | 'language'
        | 'description'
        | 'coverDataUrl'
        | 'statusOverride'
        | 'collectionIds'
      >
    >,
  ) => Promise<void>;
  onClose: () => void;
}

export function BookMetadataModal({
  book,
  collections,
  onCreateCollection,
  onSave,
  onClose,
}: BookMetadataModalProps) {
  const { t } = useI18n();
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [publisher, setPublisher] = useState('');
  const [language, setLanguage] = useState('');
  const [description, setDescription] = useState('');
  const [coverDataUrl, setCoverDataUrl] = useState<string | null>(null);
  const [statusOverride, setStatusOverride] = useState<ReadingStatus | 'auto'>('auto');
  const [collectionIds, setCollectionIds] = useState<string[]>([]);
  const [newFolderInput, setNewFolderInput] = useState('');
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const flatFolders = useMemo(
    () => flattenFolderTree(buildFolderTree(collections)),
    [collections],
  );

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!book) return;
    setTitle(book.title);
    setAuthor(book.author);
    setPublisher(book.publisher ?? '');
    setLanguage(book.language ?? '');
    setDescription(book.description ?? '');
    setCoverDataUrl(book.coverDataUrl ?? null);
    setStatusOverride(book.statusOverride ?? 'auto');
    setCollectionIds(book.collectionIds ?? []);
  }, [book]);

  useEffect(() => {
    if (!book) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [book, isSaving, onClose]);

  if (!book) return null;

  const handleCoverUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const dataUrl = await resizeCoverBlobToDataUrl(file);
    if (dataUrl) {
      setCoverDataUrl(dataUrl);
    }
  };

  const toggleCollection = (colId: string) => {
    setCollectionIds((prev) =>
      prev.includes(colId)
        ? prev.filter((id) => id !== colId)
        : [...prev, colId],
    );
  };

  const handleCreateQuickFolder = async () => {
    if (!onCreateCollection || !newFolderInput.trim() || isCreatingFolder) return;
    setIsCreatingFolder(true);
    try {
      const created = await onCreateCollection(newFolderInput, null);
      setNewFolderPathSafe();
      if (created) {
        setCollectionIds((prev) =>
          prev.includes(created.id) ? prev : [...prev, created.id],
        );
      }
    } finally {
      setIsCreatingFolder(false);
    }
  };

  const setNewFolderPathSafe = () => setNewFolderInput('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      await onSave(book.id, {
        title: title.trim() || book.title,
        author: author.trim() || t('meta.unknownAuthor'),
        publisher: publisher.trim() || undefined,
        language: language.trim() || undefined,
        description: description.trim() || undefined,
        coverDataUrl,
        statusOverride: statusOverride === 'auto' ? null : statusOverride,
        collectionIds,
      });
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-meta-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={() => !isSaving && onClose()}
    >
      <div
        className="folio-pop-in folio-scroll max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border p-5 shadow-2xl"
        style={{
          backgroundColor: 'var(--reader-surface-elevated)',
          borderColor: 'var(--reader-border)',
          color: 'var(--reader-text)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 id="edit-meta-title" className="text-base font-semibold">
            {t('meta.title')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="flex h-8 w-8 items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {/* Portada */}
          <div className="flex items-start gap-4">
            <div
              className="h-32 w-22 shrink-0 overflow-hidden rounded-lg border shadow-sm"
              style={{ borderColor: 'var(--reader-border)' }}
            >
              {coverDataUrl ? (
                <img
                  src={coverDataUrl}
                  alt={title}
                  className="h-full w-full object-cover"
                />
              ) : (
                <BookCoverFallback
                  title={title || book.title}
                  author={author || book.author}
                />
              )}
            </div>

            <div className="flex flex-col gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleCoverUpload(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors hover:opacity-80"
                style={{
                  backgroundColor: 'var(--reader-pill)',
                  borderColor: 'var(--reader-border)',
                }}
              >
                <ImagePlus className="h-3.5 w-3.5" />
                {t('meta.changeCover')}
              </button>

              {coverDataUrl && (
                <button
                  type="button"
                  onClick={() => setCoverDataUrl(null)}
                  className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-left text-xs text-red-500 hover:bg-red-500/10"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {t('meta.useTypographicCover')}
                </button>
              )}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-xs font-medium opacity-80">
                {t('meta.fieldTitle')}
              </span>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-xs focus:ring-2 focus:ring-amber-500/40 focus:outline-none"
                style={{
                  backgroundColor: 'var(--reader-pill)',
                  borderColor: 'var(--reader-border)',
                  color: 'var(--reader-text)',
                }}
              />
            </label>

            <label className="block sm:col-span-2">
              <span className="mb-1 block text-xs font-medium opacity-80">
                {t('meta.fieldAuthor')}
              </span>
              <input
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-xs focus:ring-2 focus:ring-amber-500/40 focus:outline-none"
                style={{
                  backgroundColor: 'var(--reader-pill)',
                  borderColor: 'var(--reader-border)',
                  color: 'var(--reader-text)',
                }}
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium opacity-80">
                {t('meta.fieldPublisher')}
              </span>
              <input
                type="text"
                value={publisher}
                onChange={(e) => setPublisher(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-xs focus:ring-2 focus:ring-amber-500/40 focus:outline-none"
                style={{
                  backgroundColor: 'var(--reader-pill)',
                  borderColor: 'var(--reader-border)',
                  color: 'var(--reader-text)',
                }}
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium opacity-80">
                {t('meta.fieldLanguage')}
              </span>
              <input
                type="text"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-xs focus:ring-2 focus:ring-amber-500/40 focus:outline-none"
                style={{
                  backgroundColor: 'var(--reader-pill)',
                  borderColor: 'var(--reader-border)',
                  color: 'var(--reader-text)',
                }}
              />
            </label>

            <label className="block sm:col-span-2">
              <span className="mb-1 block text-xs font-medium opacity-80">
                {t('meta.fieldStatus')}
              </span>
              <select
                value={statusOverride}
                onChange={(e) =>
                  setStatusOverride(e.target.value as ReadingStatus | 'auto')
                }
                className="w-full rounded-xl border px-3 py-2 text-xs focus:ring-2 focus:ring-amber-500/40 focus:outline-none"
                style={{
                  backgroundColor: 'var(--reader-pill)',
                  borderColor: 'var(--reader-border)',
                  color: 'var(--reader-text)',
                }}
              >
                <option value="auto">{t('meta.statusAuto')}</option>
                <option value="unread">{t('meta.statusUnread')}</option>
                <option value="reading">{t('meta.statusReading')}</option>
                <option value="finished">{t('meta.statusFinished')}</option>
              </select>
            </label>
          </div>

          {(flatFolders.length > 0 || onCreateCollection) && (
            <div>
              <span className="mb-1.5 block text-xs font-medium opacity-80">
                {t('meta.foldersLabel')}
              </span>

              {onCreateCollection && (
                <div className="mb-2 flex gap-1.5">
                  <input
                    type="text"
                    value={newFolderInput}
                    onChange={(e) => setNewFolderInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleCreateQuickFolder();
                      }
                    }}
                    placeholder={t('assign.placeholder')}
                    className="min-w-0 flex-1 rounded-xl border px-2.5 py-1.5 text-xs focus:ring-2 focus:ring-amber-500/40 focus:outline-none"
                    style={{
                      backgroundColor: 'var(--reader-pill)',
                      borderColor: 'var(--reader-border)',
                      color: 'var(--reader-text)',
                    }}
                  />
                  <button
                    type="button"
                    disabled={!newFolderInput.trim() || isCreatingFolder}
                    onClick={() => void handleCreateQuickFolder()}
                    className="inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-medium hover:opacity-85 disabled:opacity-45"
                    style={{
                      backgroundColor: 'var(--reader-pill)',
                      borderColor: 'var(--reader-border)',
                    }}
                  >
                    <FolderPlus className="h-3.5 w-3.5 text-amber-500" />
                    {t('common.create')}
                  </button>
                </div>
              )}

              {flatFolders.length > 0 && (
                <div
                  className="folio-scroll max-h-40 space-y-0.5 overflow-y-auto rounded-xl border p-1.5"
                  style={{ borderColor: 'var(--reader-border)' }}
                >
                  {flatFolders.map((node) => {
                    const active = collectionIds.includes(node.folder.id);
                    return (
                      <button
                        key={node.folder.id}
                        type="button"
                        onClick={() => toggleCollection(node.folder.id)}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg py-1.5 pr-2.5 text-left text-xs transition-colors ${
                          active
                            ? 'bg-amber-500/12 font-semibold'
                            : 'hover:bg-black/5 dark:hover:bg-white/5'
                        }`}
                        style={{ paddingLeft: `${10 + node.depth * 16}px` }}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <Folder className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                          <span className="truncate">{node.folder.name}</span>
                        </span>
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                            active
                              ? 'border-transparent text-white'
                              : 'opacity-45'
                          }`}
                          style={
                            active
                              ? { backgroundColor: 'var(--reader-accent)' }
                              : { borderColor: 'var(--reader-border)' }
                          }
                        >
                          {active && <Check className="h-3 w-3" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <label className="block">
            <span className="mb-1 block text-xs font-medium opacity-80">
              {t('meta.fieldSynopsis')}
            </span>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-xl border p-2.5 text-xs focus:ring-2 focus:ring-amber-500/40 focus:outline-none"
              style={{
                backgroundColor: 'var(--reader-pill)',
                borderColor: 'var(--reader-border)',
                color: 'var(--reader-text)',
              }}
            />
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="rounded-xl border px-4 py-2 text-xs font-medium hover:opacity-80"
              style={{ borderColor: 'var(--reader-border)' }}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
              style={{ backgroundColor: 'var(--reader-accent)' }}
            >
              {isSaving ? t('common.saving') : t('common.saveChanges')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
