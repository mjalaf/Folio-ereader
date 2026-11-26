import { useCallback, useEffect, useRef, useState } from 'react';
import {
  assignBookToFolder,
  createCollection,
  deleteBook,
  deleteCollection,
  detectBookFormat,
  importBookFile,
  listBooks,
  listCollections,
  listReadingSessions,
  moveCollection,
  renameCollection,
  setBookStatus,
  toggleBookFavorite,
  updateBookMetadata,
} from '../db/repository';
import { parseFolderPathInput } from '../lib/folderTree';
import { createSampleEpubBuffer } from '../lib/sampleEpub';
import type {
  BookRecord,
  CollectionRecord,
  ReadingSessionRecord,
  ReadingStatus,
} from '../types/epub';

export interface LibraryNotice {
  type: 'info' | 'error';
  text: string;
}

export function useLibrary() {
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [collections, setCollections] = useState<CollectionRecord[]>([]);
  const [sessions, setSessions] = useState<ReadingSessionRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isImporting, setIsImporting] = useState(false);
  const [notice, setNotice] = useState<LibraryNotice | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const showNotice = useCallback((next: LibraryNotice) => {
    setNotice(next);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null);
    }, 4500);
  }, []);

  const clearNotice = useCallback(() => {
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
    setNotice(null);
  }, []);

  const refreshBooks = useCallback(async () => {
    try {
      const [bookItems, collectionItems, sessionItems] = await Promise.all([
        listBooks(),
        listCollections(),
        listReadingSessions(),
      ]);
      setBooks(bookItems);
      setCollections(collectionItems);
      setSessions(sessionItems);
    } catch {
      showNotice({
        type: 'error',
        text: 'No se pudo cargar la biblioteca local.',
      });
    } finally {
      setIsLoading(false);
    }
  }, [showNotice]);

  useEffect(() => {
    void refreshBooks();
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, [refreshBooks]);

  const importFiles = useCallback(
    async (fileList: FileList | File[], targetFolderId?: string | null) => {
      const candidates = Array.from(fileList);
      if (candidates.length === 0) return;

      const supportedFiles = candidates.filter(
        (file) => detectBookFormat(file.name) !== null,
      );

      if (supportedFiles.length === 0) {
        showNotice({
          type: 'error',
          text: 'Formatos admitidos: .epub, .pdf, .cbz, .txt y .md.',
        });
        return;
      }

      setIsImporting(true);
      let added = 0;
      let duplicates = 0;
      let failed = 0;
      const collectionIds = targetFolderId ? [targetFolderId] : undefined;

      try {
        for (const file of supportedFiles) {
          try {
            const res = await importBookFile(file, { collectionIds });
            if (res.duplicate) {
              duplicates += 1;
            } else {
              added += 1;
            }
          } catch {
            failed += 1;
          }
        }
        await refreshBooks();

        if (failed > 0 && added === 0 && duplicates === 0) {
          showNotice({
            type: 'error',
            text:
              failed === 1
                ? 'No se pudo leer el archivo. Puede estar dañado o protegido.'
                : `No se pudieron leer ${failed} archivos.`,
          });
        } else if (added > 0 && duplicates === 0 && failed === 0) {
          showNotice({
            type: 'info',
            text:
              added === 1
                ? 'Libro añadido a tu biblioteca.'
                : `${added} libros añadidos a tu biblioteca.`,
          });
        } else if (duplicates > 0 && added === 0 && failed === 0) {
          showNotice({
            type: 'info',
            text:
              duplicates === 1
                ? 'Este libro ya estaba en tu biblioteca.'
                : 'Estos libros ya estaban en tu biblioteca.',
          });
        } else {
          const parts: string[] = [];
          if (added > 0) parts.push(`${added} añadido(s)`);
          if (duplicates > 0) parts.push(`${duplicates} ya existente(s)`);
          if (failed > 0) parts.push(`${failed} con error`);
          showNotice({
            type: failed > 0 && added === 0 ? 'error' : 'info',
            text: parts.join(' · '),
          });
        }
      } finally {
        setIsImporting(false);
      }
    },
    [refreshBooks, showNotice],
  );

  const loadSampleBook = useCallback(async (): Promise<BookRecord | null> => {
    setIsImporting(true);
    try {
      const sample = await createSampleEpubBuffer();
      const { book, duplicate } = await importBookFile(sample);
      await refreshBooks();
      showNotice({
        type: 'info',
        text: duplicate
          ? 'El libro de ejemplo ya está en tu biblioteca.'
          : 'Libro de ejemplo añadido a tu biblioteca.',
      });
      return book;
    } catch {
      showNotice({
        type: 'error',
        text: 'No se pudo generar el libro de ejemplo.',
      });
      return null;
    } finally {
      setIsImporting(false);
    }
  }, [refreshBooks, showNotice]);

  const removeBook = useCallback(
    async (bookId: string) => {
      try {
        await deleteBook(bookId);
        await refreshBooks();
        showNotice({
          type: 'info',
          text: 'Libro eliminado de la biblioteca.',
        });
      } catch {
        showNotice({
          type: 'error',
          text: 'No se pudo eliminar el libro.',
        });
      }
    },
    [refreshBooks, showNotice],
  );

  const handleToggleFavorite = useCallback(
    async (bookId: string) => {
      await toggleBookFavorite(bookId);
      await refreshBooks();
    },
    [refreshBooks],
  );

  const handleSetBookStatus = useCallback(
    async (bookId: string, status: ReadingStatus | null) => {
      await setBookStatus(bookId, status);
      await refreshBooks();
    },
    [refreshBooks],
  );

  const handleSaveBookMetadata = useCallback(
    async (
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
    ) => {
      await updateBookMetadata(bookId, patch);
      await refreshBooks();
      showNotice({
        type: 'info',
        text: 'Información del libro actualizada.',
      });
    },
    [refreshBooks, showNotice],
  );

  const handleCreateCollection = useCallback(
    async (name: string, parentId?: string | null, color?: string) => {
      if (parseFolderPathInput(name).length === 0) return null;
      const created = await createCollection(name, parentId ?? null, color);
      await refreshBooks();
      return created;
    },
    [refreshBooks],
  );

  const handleRenameCollection = useCallback(
    async (id: string, name: string) => {
      if (!name.trim()) return;
      await renameCollection(id, name);
      await refreshBooks();
    },
    [refreshBooks],
  );

  const handleMoveCollection = useCallback(
    async (id: string, newParentId: string | null) => {
      try {
        await moveCollection(id, newParentId);
        await refreshBooks();
      } catch (err) {
        showNotice({
          type: 'error',
          text:
            err instanceof Error
              ? err.message
              : 'No se pudo mover la carpeta.',
        });
      }
    },
    [refreshBooks, showNotice],
  );

  const handleDeleteCollection = useCallback(
    async (id: string) => {
      await deleteCollection(id);
      await refreshBooks();
      showNotice({
        type: 'info',
        text: 'Carpeta eliminada. Tus libros siguen en la biblioteca.',
      });
    },
    [refreshBooks, showNotice],
  );

  const handleMoveBookToFolder = useCallback(
    async (bookId: string, folderId: string | null) => {
      await assignBookToFolder(bookId, folderId, 'move');
      await refreshBooks();
      showNotice({
        type: 'info',
        text: folderId
          ? 'Libro movido de carpeta.'
          : 'Libro quitado de sus carpetas.',
      });
    },
    [refreshBooks, showNotice],
  );

  return {
    books,
    collections,
    sessions,
    isLoading,
    isImporting,
    notice,
    showNotice,
    clearNotice,
    refreshBooks,
    importFiles,
    loadSampleBook,
    removeBook,
    toggleFavorite: handleToggleFavorite,
    setBookStatus: handleSetBookStatus,
    saveBookMetadata: handleSaveBookMetadata,
    createCollection: handleCreateCollection,
    renameCollection: handleRenameCollection,
    moveCollection: handleMoveCollection,
    deleteCollection: handleDeleteCollection,
    moveBookToFolder: handleMoveBookToFolder,
  };
}
