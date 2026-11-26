import {
  useEffect,
  useMemo,
  useState,
  type DragEvent,
  type FormEvent,
} from 'react';
import {
  ChevronRight,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Layers,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildFolderTree,
  countBooksInFolder,
  flattenFolderTree,
  formatFolderPath,
  getChildFolders,
  getDescendantFolderIds,
  getFolderPath,
  wouldCreateCycle,
} from '../../lib/folderTree';
import { useI18n } from '../../lib/i18n';
import type { BookRecord, CollectionRecord } from '../../types/epub';

interface FolderExplorerProps {
  collections: CollectionRecord[];
  books: BookRecord[];
  activeFolderId: string | null;
  includeSubfolders: boolean;
  onSelectFolder: (folderId: string | null) => void;
  onToggleIncludeSubfolders: (value: boolean) => void;
  onCreateFolder: (
    nameOrPath: string,
    parentId: string | null,
  ) => Promise<CollectionRecord | null>;
  onRenameFolder: (id: string, name: string) => Promise<void>;
  onMoveFolder: (id: string, newParentId: string | null) => Promise<void>;
  onDeleteFolder: (id: string) => Promise<void>;
  onDropBookOnFolder: (bookId: string, folderId: string | null) => void;
  onDropFilesOnFolder: (files: FileList, folderId: string | null) => void;
}

const ROOT_DROP_KEY = '__root__';

export function FolderExplorer({
  collections,
  books,
  activeFolderId,
  includeSubfolders,
  onSelectFolder,
  onToggleIncludeSubfolders,
  onCreateFolder,
  onRenameFolder,
  onMoveFolder,
  onDeleteFolder,
  onDropBookOnFolder,
  onDropFilesOnFolder,
}: FolderExplorerProps) {
  const { t } = useI18n();
  const [createTarget, setCreateTarget] = useState<{
    parentId: string | null;
    parentLabel: string | null;
  } | null>(null);
  const [newFolderInput, setNewFolderInput] = useState('');
  const [isSubmittingCreate, setIsSubmittingCreate] = useState(false);

  const [renamingFolder, setRenamingFolder] = useState<CollectionRecord | null>(
    null,
  );
  const [renameInput, setRenameInput] = useState('');

  const [movingFolder, setMovingFolder] = useState<CollectionRecord | null>(
    null,
  );
  const [moveTargetId, setMoveTargetId] = useState<string>('');

  const [deletingFolder, setDeletingFolder] = useState<CollectionRecord | null>(
    null,
  );
  const [isMutating, setIsMutating] = useState(false);

  const [dragOverKey, setDragOverKey] = useState<string | null>(null);

  const activePath = useMemo(
    () => (activeFolderId ? getFolderPath(collections, activeFolderId) : []),
    [collections, activeFolderId],
  );

  const activeFolder = activePath[activePath.length - 1] ?? null;

  const childFolders = useMemo(
    () => getChildFolders(collections, activeFolder?.id ?? null),
    [collections, activeFolder],
  );

  const childCountById = useMemo(() => {
    const counts = new Map<string, number>();
    for (const col of collections) {
      counts.set(col.id, getChildFolders(collections, col.id).length);
    }
    return counts;
  }, [collections]);

  const flatMoveTargets = useMemo(() => {
    if (!movingFolder) return [];
    const nodes = flattenFolderTree(buildFolderTree(collections));
    return nodes.filter(
      (node) => !wouldCreateCycle(collections, movingFolder.id, node.folder.id),
    );
  }, [collections, movingFolder]);

  const deletingSubfolderCount = useMemo(() => {
    if (!deletingFolder) return 0;
    return Math.max(
      0,
      getDescendantFolderIds(collections, deletingFolder.id).length - 1,
    );
  }, [collections, deletingFolder]);

  useEffect(() => {
    if (!renamingFolder && !movingFolder && !deletingFolder) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isMutating) {
        setRenamingFolder(null);
        setMovingFolder(null);
        setDeletingFolder(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [renamingFolder, movingFolder, deletingFolder, isMutating]);

  const openCreateForm = (parentId: string | null, parentLabel: string | null) => {
    setCreateTarget({ parentId, parentLabel });
    setNewFolderInput('');
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!createTarget || !newFolderInput.trim() || isSubmittingCreate) return;
    setIsSubmittingCreate(true);
    try {
      const created = await onCreateFolder(
        newFolderInput,
        createTarget.parentId,
      );
      setNewFolderInput('');
      setCreateTarget(null);
      if (created) {
        onSelectFolder(created.id);
      }
    } finally {
      setIsSubmittingCreate(false);
    }
  };

  const handleRenameSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!renamingFolder || !renameInput.trim() || isMutating) return;
    setIsMutating(true);
    try {
      await onRenameFolder(renamingFolder.id, renameInput);
      setRenamingFolder(null);
    } finally {
      setIsMutating(false);
    }
  };

  const handleMoveSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!movingFolder || isMutating) return;
    setIsMutating(true);
    try {
      await onMoveFolder(movingFolder.id, moveTargetId || null);
      setMovingFolder(null);
    } finally {
      setIsMutating(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingFolder || isMutating) return;
    setIsMutating(true);
    try {
      const deletingId = deletingFolder.id;
      const fallbackParent = deletingFolder.parentId ?? null;
      const activeWithinDeleted =
        activeFolderId !== null &&
        getDescendantFolderIds(collections, deletingId).includes(activeFolderId);

      await onDeleteFolder(deletingId);
      setDeletingFolder(null);
      if (activeWithinDeleted) {
        onSelectFolder(fallbackParent);
      }
    } finally {
      setIsMutating(false);
    }
  };

  const handleDragOverTarget = (
    e: DragEvent<HTMLElement>,
    targetKey: string,
  ) => {
    const types = e.dataTransfer?.types;
    if (!types) return;
    const isBook = types.includes('application/x-folio-book-id');
    const isFile = types.includes('Files');
    if (!isBook && !isFile) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = isBook ? 'move' : 'copy';
    if (dragOverKey !== targetKey) {
      setDragOverKey(targetKey);
    }
  };

  const handleDragLeaveTarget = (
    e: DragEvent<HTMLElement>,
    targetKey: string,
  ) => {
    const related = e.relatedTarget as Node | null;
    if (related && e.currentTarget.contains(related)) return;
    if (dragOverKey === targetKey) {
      setDragOverKey(null);
    }
  };

  const handleDropOnTarget = (
    e: DragEvent<HTMLElement>,
    folderId: string | null,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverKey(null);

    const bookId = e.dataTransfer?.getData('application/x-folio-book-id');
    if (bookId) {
      onDropBookOnFolder(bookId, folderId);
      return;
    }

    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      onDropFilesOnFolder(e.dataTransfer.files, folderId);
    }
  };

  const activeChildCount = activeFolder
    ? childCountById.get(activeFolder.id) ?? 0
    : 0;

  return (
    <section
      className="mb-6 rounded-2xl border p-3.5 sm:p-4"
      style={{
        backgroundColor: 'var(--reader-surface-elevated)',
        borderColor: 'var(--reader-border)',
      }}
    >
      {/* Cabecera: breadcrumb y acciones */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav
          aria-label="Ruta de carpetas"
          className="flex flex-wrap items-center gap-1 text-xs"
        >
          <button
            type="button"
            onClick={() => onSelectFolder(null)}
            onDragOver={(e) => handleDragOverTarget(e, ROOT_DROP_KEY)}
            onDragLeave={(e) => handleDragLeaveTarget(e, ROOT_DROP_KEY)}
            onDrop={(e) => handleDropOnTarget(e, null)}
            title={
              activeFolder
                ? 'Volver a todas las carpetas (o suelta un libro aquí para quitarlo de carpetas)'
                : 'Carpetas'
            }
            className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-medium transition-all ${
              dragOverKey === ROOT_DROP_KEY
                ? 'ring-2 ring-amber-500'
                : 'hover:bg-black/5 dark:hover:bg-white/10'
            } ${!activeFolder ? 'font-semibold' : 'opacity-75'}`}
          >
            <Folder className="h-3.5 w-3.5 text-amber-500" />
            <span>{t('folders.root')}</span>
          </button>

          {activePath.map((segment, index) => {
            const isLast = index === activePath.length - 1;
            return (
              <span key={segment.id} className="inline-flex items-center gap-1">
                <ChevronRight className="h-3.5 w-3.5 opacity-45" />
                <button
                  type="button"
                  onClick={() => onSelectFolder(segment.id)}
                  onDragOver={(e) => handleDragOverTarget(e, segment.id)}
                  onDragLeave={(e) => handleDragLeaveTarget(e, segment.id)}
                  onDrop={(e) => handleDropOnTarget(e, segment.id)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 transition-all ${
                    dragOverKey === segment.id
                      ? 'ring-2 ring-amber-500'
                      : 'hover:bg-black/5 dark:hover:bg-white/10'
                  } ${isLast ? 'font-semibold' : 'opacity-80'}`}
                  style={isLast ? { color: 'var(--reader-accent)' } : undefined}
                >
                  {isLast && <FolderOpen className="h-3.5 w-3.5" />}
                  <span>{segment.name}</span>
                </button>
              </span>
            );
          })}
        </nav>

        <div className="flex flex-wrap items-center gap-1.5">
          {activeFolder && activeChildCount > 0 && (
            <button
              type="button"
              onClick={() => onToggleIncludeSubfolders(!includeSubfolders)}
              className="inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-medium transition-colors hover:opacity-85"
              style={{
                backgroundColor: includeSubfolders
                  ? 'var(--reader-pill)'
                  : 'transparent',
                borderColor: 'var(--reader-border)',
              }}
            >
              <Layers className="h-3 w-3 text-amber-500" />
              {includeSubfolders
                ? t('folders.includeSubfolders')
                : t('folders.onlyThisFolder')}
            </button>
          )}

          {activeFolder && (
            <>
              <button
                type="button"
                onClick={() => {
                  setRenamingFolder(activeFolder);
                  setRenameInput(activeFolder.name);
                }}
                title={t('folders.rename')}
                className="inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-medium hover:opacity-80"
                style={{ borderColor: 'var(--reader-border)' }}
              >
                <Pencil className="h-3 w-3" />
                <span className="hidden sm:inline">{t('folders.rename')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMovingFolder(activeFolder);
                  setMoveTargetId(activeFolder.parentId ?? '');
                }}
                title={t('folders.move')}
                className="inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-medium hover:opacity-80"
                style={{ borderColor: 'var(--reader-border)' }}
              >
                <FolderInput className="h-3 w-3" />
                <span className="hidden sm:inline">{t('folders.move')}</span>
              </button>

              <button
                type="button"
                onClick={() => setDeletingFolder(activeFolder)}
                title={t('folders.delete')}
                className="inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-medium text-red-500 hover:bg-red-500/10"
                style={{ borderColor: 'var(--reader-border)' }}
              >
                <Trash2 className="h-3 w-3" />
                <span className="hidden sm:inline">{t('folders.delete')}</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() =>
              openCreateForm(
                activeFolder?.id ?? null,
                activeFolder ? formatFolderPath(collections, activeFolder.id) : null,
              )
            }
            className="inline-flex items-center gap-1 rounded-xl border border-dashed px-2.5 py-1 text-xs font-medium transition-colors hover:opacity-90"
            style={{
              backgroundColor: 'var(--reader-pill)',
              borderColor: 'var(--reader-border)',
            }}
          >
            <FolderPlus className="h-3.5 w-3.5 text-amber-500" />
            <span>
              {activeFolder
                ? t('folders.newSubfolder')
                : t('folders.newFolder')}
            </span>
          </button>
        </div>
      </div>

      {/* Formulario inline para crear carpeta o ruta anidada (ej. IT / Programación) */}
      {createTarget && (
        <form
          onSubmit={(e) => void handleCreateSubmit(e)}
          className="mt-3 rounded-xl border p-3"
          style={{
            backgroundColor: 'var(--reader-pill)',
            borderColor: 'var(--reader-border)',
          }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              autoFocus
              value={newFolderInput}
              onChange={(e) => setNewFolderInput(e.target.value)}
              placeholder={
                createTarget.parentLabel
                  ? t('folders.inputPlaceholderSub', {
                      parent: createTarget.parentLabel,
                    })
                  : t('folders.inputPlaceholderRoot')
              }
              className="min-w-0 flex-1 rounded-xl border px-3 py-1.5 text-xs focus:ring-2 focus:ring-amber-500/40 focus:outline-none"
              style={{
                backgroundColor: 'var(--reader-surface-elevated)',
                borderColor: 'var(--reader-border)',
                color: 'var(--reader-text)',
              }}
            />
            <button
              type="submit"
              disabled={!newFolderInput.trim() || isSubmittingCreate}
              className="rounded-xl px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              style={{ backgroundColor: 'var(--reader-accent)' }}
            >
              {isSubmittingCreate ? t('common.creating') : t('common.create')}
            </button>
            <button
              type="button"
              onClick={() => {
                setCreateTarget(null);
                setNewFolderInput('');
              }}
              aria-label={t('common.cancel')}
              className="rounded-xl p-1.5 opacity-70 hover:opacity-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p
            className="mt-1.5 text-[11px]"
            style={{ color: 'var(--reader-text-muted)' }}
          >
            {t('folders.inputHint')}
          </p>
        </form>
      )}

      {/* Cuadrícula de carpetas o subcarpetas */}
      {childFolders.length > 0 ? (
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {childFolders.map((folder) => {
            const subCount = childCountById.get(folder.id) ?? 0;
            const totalBooks = countBooksInFolder(
              books,
              collections,
              folder.id,
              true,
            );
            const isOver = dragOverKey === folder.id;

            return (
              <div
                key={folder.id}
                onDragOver={(e) => handleDragOverTarget(e, folder.id)}
                onDragLeave={(e) => handleDragLeaveTarget(e, folder.id)}
                onDrop={(e) => handleDropOnTarget(e, folder.id)}
                className={`group flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition-all ${
                  isOver
                    ? 'scale-[1.01] ring-2 ring-amber-500'
                    : 'hover:border-amber-500/40'
                }`}
                style={{
                  backgroundColor: 'var(--reader-pill)',
                  borderColor: isOver
                    ? 'var(--reader-accent)'
                    : 'var(--reader-border)',
                }}
              >
                <button
                  type="button"
                  onClick={() => onSelectFolder(folder.id)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                >
                  <Folder className="h-5 w-5 shrink-0 fill-amber-500/20 text-amber-500" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold">
                      {folder.name}
                    </p>
                    <p
                      className="truncate text-[11px]"
                      style={{ color: 'var(--reader-text-muted)' }}
                    >
                      {subCount > 0
                        ? `${
                            subCount === 1
                              ? t('folders.subfolderCountOne')
                              : t('folders.subfolderCountMany', {
                                  count: subCount,
                                })
                          } · `
                        : ''}
                      {totalBooks === 1
                        ? t('folders.bookCountOne')
                        : t('folders.bookCountMany', { count: totalBooks })}
                    </p>
                  </div>
                </button>

                <div className="flex shrink-0 items-center gap-0.5 sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100 sm:focus-within:opacity-100">
                  <button
                    type="button"
                    onClick={() =>
                      openCreateForm(
                        folder.id,
                        formatFolderPath(collections, folder.id),
                      )
                    }
                    title={t('folders.newSubfolder')}
                    aria-label={`${t('folders.newSubfolder')} ${folder.name}`}
                    className="rounded-lg p-1 opacity-75 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRenamingFolder(folder);
                      setRenameInput(folder.name);
                    }}
                    title={t('folders.rename')}
                    aria-label={`${t('folders.rename')} ${folder.name}`}
                    className="rounded-lg p-1 opacity-75 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMovingFolder(folder);
                      setMoveTargetId(folder.parentId ?? '');
                    }}
                    title={t('folders.move')}
                    aria-label={`${t('folders.move')} ${folder.name}`}
                    className="rounded-lg p-1 opacity-75 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
                  >
                    <FolderInput className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeletingFolder(folder)}
                    title={t('folders.delete')}
                    aria-label={`${t('folders.delete')} ${folder.name}`}
                    className="rounded-lg p-1 text-red-500 opacity-80 hover:bg-red-500/10 hover:opacity-100"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        collections.length === 0 &&
        !createTarget && (
          <p
            className="mt-2 text-[11px]"
            style={{ color: 'var(--reader-text-muted)' }}
          >
            {t('folders.emptyHint')}
          </p>
        )
      )}

      {/* Modal Renombrar carpeta */}
      {renamingFolder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="rename-folder-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => !isMutating && setRenamingFolder(null)}
        >
          <form
            onSubmit={(e) => void handleRenameSubmit(e)}
            className="folio-pop-in w-full max-w-sm rounded-2xl border p-5 shadow-2xl"
            style={{
              backgroundColor: 'var(--reader-surface-elevated)',
              borderColor: 'var(--reader-border)',
              color: 'var(--reader-text)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="rename-folder-title" className="text-sm font-semibold">
              {t('folders.renameTitle')}
            </h3>
            <input
              type="text"
              autoFocus
              required
              value={renameInput}
              onChange={(e) => setRenameInput(e.target.value)}
              className="mt-3 w-full rounded-xl border px-3 py-2 text-xs focus:ring-2 focus:ring-amber-500/40 focus:outline-none"
              style={{
                backgroundColor: 'var(--reader-pill)',
                borderColor: 'var(--reader-border)',
                color: 'var(--reader-text)',
              }}
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={isMutating}
                onClick={() => setRenamingFolder(null)}
                className="rounded-xl border px-3.5 py-1.5 text-xs font-medium"
                style={{ borderColor: 'var(--reader-border)' }}
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={!renameInput.trim() || isMutating}
                className="rounded-xl px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                style={{ backgroundColor: 'var(--reader-accent)' }}
              >
                {t('common.save')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Mover carpeta */}
      {movingFolder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="move-folder-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => !isMutating && setMovingFolder(null)}
        >
          <form
            onSubmit={(e) => void handleMoveSubmit(e)}
            className="folio-pop-in w-full max-w-sm rounded-2xl border p-5 shadow-2xl"
            style={{
              backgroundColor: 'var(--reader-surface-elevated)',
              borderColor: 'var(--reader-border)',
              color: 'var(--reader-text)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="move-folder-title" className="text-sm font-semibold">
              {t('folders.moveTitle', { name: movingFolder.name })}
            </h3>
            <p
              className="mt-1 text-xs"
              style={{ color: 'var(--reader-text-muted)' }}
            >
              {t('folders.moveChooseDest')}
            </p>
            <select
              value={moveTargetId}
              onChange={(e) => setMoveTargetId(e.target.value)}
              className="mt-3 w-full rounded-xl border px-3 py-2 text-xs focus:ring-2 focus:ring-amber-500/40 focus:outline-none"
              style={{
                backgroundColor: 'var(--reader-pill)',
                borderColor: 'var(--reader-border)',
                color: 'var(--reader-text)',
              }}
            >
              <option value="">{t('folders.moveRootOption')}</option>
              {flatMoveTargets.map((node) => (
                <option key={node.folder.id} value={node.folder.id}>
                  {node.pathLabel}
                </option>
              ))}
            </select>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={isMutating}
                onClick={() => setMovingFolder(null)}
                className="rounded-xl border px-3.5 py-1.5 text-xs font-medium"
                style={{ borderColor: 'var(--reader-border)' }}
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={isMutating}
                className="rounded-xl px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                style={{ backgroundColor: 'var(--reader-accent)' }}
              >
                {t('folders.moveSubmit')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Confirmar eliminación de carpeta */}
      {deletingFolder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-folder-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => !isMutating && setDeletingFolder(null)}
        >
          <div
            className="folio-pop-in w-full max-w-sm rounded-2xl border p-5 shadow-2xl"
            style={{
              backgroundColor: 'var(--reader-surface-elevated)',
              borderColor: 'var(--reader-border)',
              color: 'var(--reader-text)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="delete-folder-title" className="text-sm font-semibold">
              {t('folders.deleteTitle', {
                name:
                  formatFolderPath(collections, deletingFolder.id) ||
                  deletingFolder.name,
              })}
            </h3>
            <p
              className="mt-2 text-xs leading-relaxed"
              style={{ color: 'var(--reader-text-muted)' }}
            >
              {deletingSubfolderCount > 0
                ? t('folders.deleteSubWarning', {
                    count: deletingSubfolderCount,
                  })
                : ''}
              {t('folders.deleteBooksSafe')}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={isMutating}
                onClick={() => setDeletingFolder(null)}
                className="rounded-xl border px-3.5 py-1.5 text-xs font-medium"
                style={{ borderColor: 'var(--reader-border)' }}
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                disabled={isMutating}
                onClick={() => void handleConfirmDelete()}
                className="rounded-xl bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {isMutating
                  ? t('common.deleting')
                  : t('folders.deleteSubmit')}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
