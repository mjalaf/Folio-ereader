import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, Folder, FolderPlus, X } from 'lucide-react';
import { buildFolderTree, flattenFolderTree } from '../../lib/folderTree';
import { useI18n } from '../../lib/i18n';
import type { BookRecord, CollectionRecord } from '../../types/epub';

interface AssignFolderModalProps {
  book: BookRecord | null;
  collections: CollectionRecord[];
  onCreateCollection: (
    name: string,
    parentId?: string | null,
  ) => Promise<CollectionRecord | null>;
  onSave: (bookId: string, collectionIds: string[]) => Promise<void>;
  onClose: () => void;
}

export function AssignFolderModal({
  book,
  collections,
  onCreateCollection,
  onSave,
  onClose,
}: AssignFolderModalProps) {
  const { t } = useI18n();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [newFolderPath, setNewFolderPath] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!book) return;
    setSelectedIds(book.collectionIds ?? []);
    setNewFolderPath('');
  }, [book]);

  useEffect(() => {
    if (!book) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving && !isCreating) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [book, isSaving, isCreating, onClose]);

  const flatNodes = useMemo(
    () => flattenFolderTree(buildFolderTree(collections)),
    [collections],
  );

  if (!book) return null;

  const toggleFolder = (folderId: string) => {
    setSelectedIds((prev) =>
      prev.includes(folderId)
        ? prev.filter((id) => id !== folderId)
        : [...prev, folderId],
    );
  };

  const handleCreateQuickFolder = async (e: FormEvent) => {
    e.preventDefault();
    if (!newFolderPath.trim() || isCreating) return;
    setIsCreating(true);
    try {
      const created = await onCreateCollection(newFolderPath, null);
      setNewFolderPath('');
      if (created) {
        setSelectedIds((prev) =>
          prev.includes(created.id) ? prev : [...prev, created.id],
        );
      }
    } finally {
      setIsCreating(false);
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await onSave(book.id, selectedIds);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="assign-folder-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={() => !isSaving && onClose()}
    >
      <div
        className="folio-pop-in w-full max-w-md rounded-2xl border p-5 shadow-2xl"
        style={{
          backgroundColor: 'var(--reader-surface-elevated)',
          borderColor: 'var(--reader-border)',
          color: 'var(--reader-text)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 id="assign-folder-title" className="text-base font-semibold">
              {t('assign.title')}
            </h2>
            <p
              className="mt-0.5 truncate text-xs"
              style={{ color: 'var(--reader-text-muted)' }}
            >
              {book.title}
            </p>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            aria-label={t('common.close')}
            className="flex h-8 w-8 items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Crear carpeta / ruta rápida */}
        <form
          onSubmit={(e) => void handleCreateQuickFolder(e)}
          className="mb-3 flex gap-1.5"
        >
          <input
            type="text"
            value={newFolderPath}
            onChange={(e) => setNewFolderPath(e.target.value)}
            placeholder={t('assign.placeholder')}
            className="min-w-0 flex-1 rounded-xl border px-3 py-1.5 text-xs focus:ring-2 focus:ring-amber-500/40 focus:outline-none"
            style={{
              backgroundColor: 'var(--reader-pill)',
              borderColor: 'var(--reader-border)',
              color: 'var(--reader-text)',
            }}
          />
          <button
            type="submit"
            disabled={!newFolderPath.trim() || isCreating}
            className="inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-medium hover:opacity-85 disabled:opacity-45"
            style={{
              backgroundColor: 'var(--reader-pill)',
              borderColor: 'var(--reader-border)',
            }}
          >
            <FolderPlus className="h-3.5 w-3.5 text-amber-500" />
            {t('common.create')}
          </button>
        </form>

        {/* Árbol seleccionable */}
        <div
          className="folio-scroll max-h-60 space-y-1 overflow-y-auto rounded-xl border p-2"
          style={{ borderColor: 'var(--reader-border)' }}
        >
          {flatNodes.length === 0 ? (
            <p
              className="py-6 text-center text-xs"
              style={{ color: 'var(--reader-text-muted)' }}
            >
              {t('assign.empty')}
            </p>
          ) : (
            flatNodes.map((node) => {
              const checked = selectedIds.includes(node.folder.id);
              return (
                <button
                  key={node.folder.id}
                  type="button"
                  onClick={() => toggleFolder(node.folder.id)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg py-1.5 pr-2.5 text-left text-xs transition-colors ${
                    checked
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
                      checked ? 'border-transparent text-white' : 'opacity-45'
                    }`}
                    style={
                      checked
                        ? { backgroundColor: 'var(--reader-accent)' }
                        : { borderColor: 'var(--reader-border)' }
                    }
                  >
                    {checked && <Check className="h-3 w-3" />}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="mt-4 flex items-center justify-between gap-2">
          <div>
            {selectedIds.length > 0 && (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setSelectedIds([])}
                className="text-xs font-medium text-red-500 hover:underline"
              >
                {t('assign.clearAll')}
              </button>
            )}
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="rounded-xl border px-3.5 py-1.5 text-xs font-medium"
              style={{ borderColor: 'var(--reader-border)' }}
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSave()}
              className="rounded-xl px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
              style={{ backgroundColor: 'var(--reader-accent)' }}
            >
              {isSaving ? t('common.saving') : t('common.save')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
