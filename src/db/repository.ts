import { db } from './database';
import { parseCbzMetadata } from '../lib/cbzParser';
import {
  detectBookFormat,
  extractDriveFileId,
  getCloudProgress,
  getCloudSession,
  isCloudBookId,
  makeCloudBookId,
  markCloudSessionSavedLocal,
  saveCloudProgress,
  updateCloudSessionLocations,
  updateCloudSessionProgress,
} from '../lib/cloudReader';
import { parseEpubMetadata } from '../lib/epubParser';
import {
  getDescendantFolderIds,
  parseFolderPathInput,
  wouldCreateCycle,
} from '../lib/folderTree';
import { parsePdfMetadata } from '../lib/pdfParser';
import { getLocalDateKey } from '../lib/stats';
import { convertTextOrMarkdownToEpub } from '../lib/textToEpub';
import type {
  BookFileRecord,
  BookRecord,
  BookmarkRecord,
  CollectionRecord,
  HighlightColor,
  HighlightRecord,
  ReadingSessionRecord,
  ReadingStatus,
} from '../types/epub';

export { detectBookFormat };

export type ImportBookInput =
  | File
  | {
      name: string;
      buffer: ArrayBuffer;
      isSample?: boolean;
      driveFileId?: string;
      collectionIds?: string[];
    };

export type ImportEpubInput = ImportBookInput;

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function importBookFile(
  input: ImportBookInput,
  options?: { collectionIds?: string[] },
): Promise<{ book: BookRecord; duplicate: boolean }> {
  let fileName: string;
  let isSample = false;
  let driveFileId: string | null = null;
  let rawBuffer: ArrayBuffer;
  const inputCollectionIds: string[] = [];

  if ('buffer' in input) {
    fileName = input.name;
    isSample = Boolean(input.isSample);
    driveFileId = input.driveFileId ?? null;
    if (input.collectionIds) {
      inputCollectionIds.push(...input.collectionIds);
    }
    rawBuffer = input.buffer;
  } else {
    fileName = input.name;
    rawBuffer = await input.arrayBuffer();
  }

  if (options?.collectionIds) {
    inputCollectionIds.push(...options.collectionIds);
  }
  const incomingCollectionIds = Array.from(
    new Set(inputCollectionIds.filter(Boolean)),
  );

  if (!rawBuffer || rawBuffer.byteLength === 0) {
    throw new Error(`El archivo "${fileName}" está vacío.`);
  }

  const format = detectBookFormat(fileName);
  if (!format) {
    throw new Error(
      `Formato no compatible para "${fileName}". Usa .epub, .pdf, .cbz, .txt o .md.`,
    );
  }

  let fingerprint: string;
  let title: string;
  let author: string;
  let publisher: string | undefined;
  let language: string | undefined;
  let description: string | undefined;
  let coverDataUrl: string | null = null;
  let storedBuffer = rawBuffer;
  let wordCount: number | undefined;
  let pageCount: number | undefined;

  if (format === 'epub') {
    const meta = await parseEpubMetadata(rawBuffer, fileName);
    fingerprint = meta.fingerprint;
    title = meta.title;
    author = meta.author;
    publisher = meta.publisher;
    language = meta.language;
    description = meta.description;
    coverDataUrl = meta.coverDataUrl;
  } else if (format === 'txt' || format === 'md') {
    const rawText = new TextDecoder('utf-8').decode(rawBuffer);
    const converted = await convertTextOrMarkdownToEpub(rawText, fileName, format);
    storedBuffer = converted.buffer;
    title = converted.title;
    author = format === 'md' ? 'Documento Markdown' : 'Texto plano';
    language = 'es';
    wordCount = converted.wordCount;
    fingerprint = `${format}::${fileName}::${rawBuffer.byteLength}::${title}`;
  } else if (format === 'cbz') {
    const meta = await parseCbzMetadata(rawBuffer, fileName);
    fingerprint = meta.fingerprint;
    title = meta.title;
    author = meta.author;
    pageCount = meta.pageCount;
    coverDataUrl = meta.coverDataUrl;
  } else {
    const meta = await parsePdfMetadata(rawBuffer, fileName);
    fingerprint = meta.fingerprint;
    title = meta.title;
    author = meta.author;
    language = meta.language;
    pageCount = meta.pageCount;
    coverDataUrl = meta.coverDataUrl;
  }

  const existing = await db.books
    .where('fingerprint')
    .equals(fingerprint)
    .first();

  if (existing) {
    const existingFile = await db.bookFiles.get(existing.id);
    if (!existingFile) {
      await db.bookFiles.put({
        bookId: existing.id,
        data: storedBuffer,
        locationsJson: null,
      });
    }

    const existingCols = existing.collectionIds ?? [];
    const mergedCols = Array.from(
      new Set([...existingCols, ...incomingCollectionIds]),
    );
    const hasNewCols = mergedCols.length !== existingCols.length;
    const hasNewDriveId = Boolean(driveFileId && !existing.driveFileId);

    if (hasNewCols || hasNewDriveId) {
      const patch: Partial<BookRecord> = {};
      if (hasNewCols) patch.collectionIds = mergedCols;
      if (hasNewDriveId && driveFileId) patch.driveFileId = driveFileId;
      await db.books.update(existing.id, patch);
      return { book: { ...existing, ...patch }, duplicate: true };
    }
    return { book: existing, duplicate: true };
  }

  const now = Date.now();
  const book: BookRecord = {
    id: generateId(),
    fingerprint,
    title,
    author,
    publisher,
    language,
    description,
    coverDataUrl,
    fileName,
    fileSize: storedBuffer.byteLength,
    addedAt: now,
    lastReadAt: null,
    lastCfi: null,
    progress: 0,
    currentChapter: null,
    isSample,
    format,
    isFavorite: false,
    statusOverride: null,
    collectionIds: incomingCollectionIds,
    wordCount,
    pageCount,
    driveFileId,
  };

  const fileRecord: BookFileRecord = {
    bookId: book.id,
    data: storedBuffer,
    locationsJson: null,
  };

  await db.transaction('rw', db.books, db.bookFiles, async () => {
    await db.books.put(book);
    await db.bookFiles.put(fileRecord);
  });

  return { book, duplicate: false };
}

export const importEpubFile = importBookFile;

export async function listBooks(): Promise<BookRecord[]> {
  const all = await db.books.toArray();
  return all.sort((a, b) => (b.lastReadAt ?? b.addedAt) - (a.lastReadAt ?? a.addedAt));
}

export async function getBookWithFile(
  bookId: string,
): Promise<{ book: BookRecord; file: BookFileRecord } | null> {
  if (isCloudBookId(bookId)) {
    const session = getCloudSession(bookId);
    if (!session) return null;
    return { book: session.book, file: session.file };
  }
  const [book, file] = await Promise.all([
    db.books.get(bookId),
    db.bookFiles.get(bookId),
  ]);
  if (!book || !file) return null;
  return { book, file };
}

export async function updateBookProgress(
  bookId: string,
  patch: {
    lastCfi: string;
    progress: number;
    currentChapter: string | null;
  },
): Promise<void> {
  const clampedProgress = Math.max(0, Math.min(1, patch.progress));
  const now = Date.now();

  if (isCloudBookId(bookId)) {
    const driveFileId = extractDriveFileId(bookId);
    const session = getCloudSession(bookId);
    updateCloudSessionProgress(bookId, {
      lastCfi: patch.lastCfi,
      progress: clampedProgress,
      currentChapter: patch.currentChapter,
      lastReadAt: now,
    });
    saveCloudProgress(driveFileId, {
      fileName: session?.driveFile.name,
      title: session?.book.title,
      format: session?.book.format,
      lastCfi: patch.lastCfi,
      progress: clampedProgress,
      currentChapter: patch.currentChapter,
      lastReadAt: now,
    });
    if (session?.savedLocalBookId) {
      await db.books.update(session.savedLocalBookId, {
        lastCfi: patch.lastCfi,
        progress: clampedProgress,
        currentChapter: patch.currentChapter,
        lastReadAt: now,
      });
    }
    return;
  }

  await db.books.update(bookId, {
    lastCfi: patch.lastCfi,
    progress: clampedProgress,
    currentChapter: patch.currentChapter,
    lastReadAt: now,
  });
}

export async function markBookOpened(bookId: string): Promise<void> {
  const now = Date.now();
  if (isCloudBookId(bookId)) {
    const driveFileId = extractDriveFileId(bookId);
    const session = getCloudSession(bookId);
    updateCloudSessionProgress(bookId, { lastReadAt: now });
    saveCloudProgress(driveFileId, {
      fileName: session?.driveFile.name,
      title: session?.book.title,
      format: session?.book.format,
      lastReadAt: now,
    });
    if (session?.savedLocalBookId) {
      await db.books.update(session.savedLocalBookId, { lastReadAt: now });
    }
    return;
  }
  await db.books.update(bookId, { lastReadAt: now });
}

export async function saveBookLocations(
  bookId: string,
  locationsJson: string,
): Promise<void> {
  if (isCloudBookId(bookId)) {
    updateCloudSessionLocations(bookId, locationsJson);
    return;
  }
  await db.bookFiles.update(bookId, { locationsJson });
}

export async function getBookFileBuffer(
  bookId: string,
): Promise<ArrayBuffer | null> {
  if (isCloudBookId(bookId)) {
    return getCloudSession(bookId)?.file.data ?? null;
  }
  const file = await db.bookFiles.get(bookId);
  return file?.data ?? null;
}

/**
 * Traslada el progreso, marcadores y resaltados acumulados en modo nube (`cloud:<id>`)
 * hacia el registro local persistente cuando el usuario descarga el libro offline.
 */
export async function migrateCloudStateToLocalBook(
  driveFileId: string,
  localBook: BookRecord,
): Promise<BookRecord> {
  const cloudBookId = makeCloudBookId(driveFileId);
  const cloudProgress = getCloudProgress(driveFileId);
  let updatedBook = localBook;

  if (
    cloudProgress &&
    cloudProgress.lastCfi &&
    !localBook.lastCfi &&
    localBook.progress === 0
  ) {
    const patch = {
      lastCfi: cloudProgress.lastCfi,
      progress: cloudProgress.progress,
      currentChapter: cloudProgress.currentChapter,
      lastReadAt: cloudProgress.lastReadAt,
    };
    await db.books.update(localBook.id, patch);
    updatedBook = { ...localBook, ...patch };
  }

  const [cloudBookmarks, cloudHighlights] = await Promise.all([
    listBookmarks(cloudBookId),
    listHighlights(cloudBookId),
  ]);

  for (const bm of cloudBookmarks) {
    await addBookmark({
      bookId: localBook.id,
      cfi: bm.cfi,
      chapterTitle: bm.chapterTitle,
      excerpt: bm.excerpt,
      progress: bm.progress,
    });
  }

  for (const hl of cloudHighlights) {
    await addHighlight({
      bookId: localBook.id,
      cfiRange: hl.cfiRange,
      text: hl.text,
      note: hl.note,
      color: hl.color,
      chapterTitle: hl.chapterTitle,
    });
  }

  return updatedBook;
}

/** Guarda en IndexedDB (`Libros locales`) una sesión que se estaba leyendo desde la nube. */
export async function saveCloudSessionToLocalLibrary(
  bookId: string,
): Promise<BookRecord> {
  const session = getCloudSession(bookId);
  if (!session) {
    throw new Error('La sesión de lectura en la nube ya no está activa.');
  }

  let collectionIds: string[] | undefined;
  if (
    session.driveFile.relativePath &&
    session.driveFile.relativePath.length > 0
  ) {
    const folder = await ensureFolderPath(session.driveFile.relativePath);
    if (folder) {
      collectionIds = [folder.id];
    }
  }

  const { book } = await importBookFile({
    name: session.driveFile.name,
    buffer: session.rawBuffer.slice(0),
    driveFileId: session.driveFile.id,
    collectionIds,
  });

  const migrated = await migrateCloudStateToLocalBook(
    session.driveFile.id,
    book,
  );
  markCloudSessionSavedLocal(bookId, migrated.id);
  return migrated;
}

export async function updateBookMetadata(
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
      | 'wordCount'
      | 'driveFileId'
    >
  >,
): Promise<void> {
  await db.books.update(bookId, patch);
}

export async function toggleBookFavorite(bookId: string): Promise<boolean> {
  const existing = await db.books.get(bookId);
  if (!existing) return false;
  const next = !existing.isFavorite;
  await db.books.update(bookId, { isFavorite: next });
  return next;
}

export async function setBookStatus(
  bookId: string,
  status: ReadingStatus | null,
): Promise<void> {
  const updates: Partial<BookRecord> = { statusOverride: status };
  if (status === 'finished') {
    updates.progress = 1;
  } else if (status === 'unread') {
    updates.progress = 0;
  }
  await db.books.update(bookId, updates);
}

export async function deleteBook(bookId: string): Promise<void> {
  await db.transaction(
    'rw',
    [db.books, db.bookFiles, db.bookmarks, db.highlights, db.readingSessions],
    async () => {
      await db.books.delete(bookId);
      await db.bookFiles.delete(bookId);
      await db.bookmarks.where('bookId').equals(bookId).delete();
      await db.highlights.where('bookId').equals(bookId).delete();
      await db.readingSessions.where('bookId').equals(bookId).delete();
    },
  );
}

// --- Marcadores ---

export async function listBookmarks(bookId: string): Promise<BookmarkRecord[]> {
  const items = await db.bookmarks.where('bookId').equals(bookId).toArray();
  return items.sort((a, b) => b.createdAt - a.createdAt);
}

export async function addBookmark(input: {
  bookId: string;
  cfi: string;
  chapterTitle: string;
  excerpt: string;
  progress: number;
}): Promise<BookmarkRecord> {
  const existing = await db.bookmarks
    .where('[bookId+cfi]')
    .equals([input.bookId, input.cfi])
    .first();

  if (existing) return existing;

  const record: BookmarkRecord = {
    id: generateId(),
    bookId: input.bookId,
    cfi: input.cfi,
    chapterTitle: input.chapterTitle || 'Sin título',
    excerpt: input.excerpt.trim(),
    progress: Math.max(0, Math.min(1, input.progress)),
    createdAt: Date.now(),
  };

  await db.bookmarks.put(record);
  return record;
}

export async function deleteBookmark(id: string): Promise<void> {
  await db.bookmarks.delete(id);
}

// --- Resaltados y notas ---

export async function listHighlights(bookId: string): Promise<HighlightRecord[]> {
  const items = await db.highlights.where('bookId').equals(bookId).toArray();
  return items.sort((a, b) => b.createdAt - a.createdAt);
}

export async function addHighlight(input: {
  bookId: string;
  cfiRange: string;
  text: string;
  note?: string;
  color: HighlightColor;
  chapterTitle: string;
}): Promise<HighlightRecord> {
  const existing = await db.highlights
    .where('[bookId+cfiRange]')
    .equals([input.bookId, input.cfiRange])
    .first();

  const now = Date.now();
  if (existing) {
    const updated: HighlightRecord = {
      ...existing,
      color: input.color,
      note: input.note !== undefined ? input.note : existing.note,
      updatedAt: now,
    };
    await db.highlights.put(updated);
    return updated;
  }

  const record: HighlightRecord = {
    id: generateId(),
    bookId: input.bookId,
    cfiRange: input.cfiRange,
    text: input.text.trim(),
    note: (input.note ?? '').trim(),
    color: input.color,
    chapterTitle: input.chapterTitle || 'Sin título',
    createdAt: now,
    updatedAt: now,
  };

  await db.highlights.put(record);
  return record;
}

export async function updateHighlight(
  id: string,
  patch: Partial<Pick<HighlightRecord, 'color' | 'note'>>,
): Promise<HighlightRecord | null> {
  const existing = await db.highlights.get(id);
  if (!existing) return null;

  const updated: HighlightRecord = {
    ...existing,
    ...patch,
    updatedAt: Date.now(),
  };
  await db.highlights.put(updated);
  return updated;
}

export async function deleteHighlight(id: string): Promise<void> {
  await db.highlights.delete(id);
}

// --- Carpetas y subcarpetas ---

export async function listCollections(): Promise<CollectionRecord[]> {
  const items = await db.collections.toArray();
  return items.sort((a, b) => a.createdAt - b.createdAt);
}

/**
 * Crea o reutiliza una jerarquía de carpetas (p. ej. ["IT", "Programación"])
 * comparando hermanos dentro del mismo parentId para evitar duplicados.
 */
export async function ensureFolderPath(
  segments: string[],
  startParentId: string | null = null,
  color = '#b45309',
): Promise<CollectionRecord | null> {
  const cleanSegments = segments.map((s) => s.trim()).filter(Boolean);
  if (cleanSegments.length === 0) return null;

  return await db.transaction('rw', db.collections, async () => {
    const all = await db.collections.toArray();
    let currentParentId: string | null = startParentId ?? null;
    let lastRecord: CollectionRecord | null = null;

    for (const segment of cleanSegments) {
      const targetLower = segment.toLocaleLowerCase('es');
      const existing = all.find(
        (c) =>
          (c.parentId ?? null) === currentParentId &&
          c.name.trim().toLocaleLowerCase('es') === targetLower,
      );

      if (existing) {
        lastRecord = existing;
        currentParentId = existing.id;
      } else {
        const record: CollectionRecord = {
          id: generateId(),
          name: segment,
          color,
          parentId: currentParentId,
          createdAt: Date.now(),
        };
        await db.collections.put(record);
        all.push(record);
        lastRecord = record;
        currentParentId = record.id;
      }
    }

    return lastRecord;
  });
}

export async function createCollection(
  name: string,
  parentId: string | null = null,
  color = '#b45309',
): Promise<CollectionRecord> {
  const segments = parseFolderPathInput(name);
  const created = await ensureFolderPath(segments, parentId, color);
  if (!created) {
    throw new Error('Ingresa un nombre válido para la carpeta.');
  }
  return created;
}

export async function renameCollection(id: string, name: string): Promise<void> {
  const trimmed = name.trim();
  if (!trimmed) return;
  await db.collections.update(id, { name: trimmed });
}

export async function moveCollection(
  id: string,
  newParentId: string | null,
): Promise<void> {
  const all = await db.collections.toArray();
  if (wouldCreateCycle(all, id, newParentId)) {
    throw new Error(
      'No puedes mover una carpeta dentro de sí misma o de una de sus subcarpetas.',
    );
  }
  await db.collections.update(id, { parentId: newParentId ?? null });
}

export async function deleteCollection(id: string): Promise<void> {
  await db.transaction('rw', db.collections, db.books, async () => {
    const all = await db.collections.toArray();
    const toRemove = new Set(getDescendantFolderIds(all, id));
    await db.collections.bulkDelete(Array.from(toRemove));

    const affected = await db.books.toArray();
    for (const book of affected) {
      if (book.collectionIds?.some((c) => toRemove.has(c))) {
        await db.books.update(book.id, {
          collectionIds: book.collectionIds.filter((c) => !toRemove.has(c)),
        });
      }
    }
  });
}

export async function assignBookToFolder(
  bookId: string,
  folderId: string | null,
  mode: 'move' | 'add' = 'move',
): Promise<void> {
  const book = await db.books.get(bookId);
  if (!book) return;

  let nextCollectionIds: string[];
  if (folderId === null) {
    nextCollectionIds = [];
  } else if (mode === 'move') {
    nextCollectionIds = [folderId];
  } else {
    nextCollectionIds = Array.from(
      new Set([...(book.collectionIds ?? []), folderId]),
    );
  }

  await db.books.update(bookId, { collectionIds: nextCollectionIds });
}

// --- Sesiones de lectura ---

export async function recordReadingTime(
  bookId: string,
  deltaSeconds: number,
): Promise<void> {
  const cleanDelta = Math.round(deltaSeconds);
  if (cleanDelta <= 0) return;

  const dateKey = getLocalDateKey();
  const sessionId = `${bookId}::${dateKey}`;
  const now = Date.now();

  await db.transaction('rw', db.readingSessions, async () => {
    const existing = await db.readingSessions.get(sessionId);
    if (existing) {
      await db.readingSessions.update(sessionId, {
        durationSeconds: existing.durationSeconds + cleanDelta,
        updatedAt: now,
      });
    } else {
      const created: ReadingSessionRecord = {
        id: sessionId,
        bookId,
        dateKey,
        durationSeconds: cleanDelta,
        startedAt: now,
        updatedAt: now,
      };
      await db.readingSessions.put(created);
    }
  });
}

export async function listReadingSessions(): Promise<ReadingSessionRecord[]> {
  return await db.readingSessions.toArray();
}
