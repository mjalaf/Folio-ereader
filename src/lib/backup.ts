import JSZip from 'jszip';
import { db } from '../db/database';
import { getLocalDateKey } from './stats';
import type {
  BackupImportSummary,
  BookRecord,
  BookmarkRecord,
  CollectionRecord,
  HighlightRecord,
  ReaderSettings,
  ReadingSessionRecord,
} from '../types/epub';

const SETTINGS_STORAGE_KEY = 'folio:reader-settings:v1';

export interface FolioBackupPayload {
  schemaVersion: 1;
  exportedAt: number;
  readerSettings?: Partial<ReaderSettings>;
  collections: CollectionRecord[];
  books: BookRecord[];
  bookmarks: BookmarkRecord[];
  highlights: HighlightRecord[];
  readingSessions: ReadingSessionRecord[];
}

export function validateBackupPayload(raw: unknown): FolioBackupPayload {
  if (!raw || typeof raw !== 'object') {
    throw new Error('El archivo de respaldo no tiene un formato JSON válido.');
  }
  const obj = raw as Partial<FolioBackupPayload>;
  if (obj.schemaVersion !== 1 || !Array.isArray(obj.books)) {
    throw new Error('Este archivo no corresponde a un respaldo compatible de Folio.');
  }
  return {
    schemaVersion: 1,
    exportedAt: typeof obj.exportedAt === 'number' ? obj.exportedAt : Date.now(),
    readerSettings:
      obj.readerSettings && typeof obj.readerSettings === 'object'
        ? obj.readerSettings
        : undefined,
    collections: Array.isArray(obj.collections) ? obj.collections : [],
    books: obj.books,
    bookmarks: Array.isArray(obj.bookmarks) ? obj.bookmarks : [],
    highlights: Array.isArray(obj.highlights) ? obj.highlights : [],
    readingSessions: Array.isArray(obj.readingSessions)
      ? obj.readingSessions
      : [],
  };
}

async function buildPayload(): Promise<FolioBackupPayload> {
  const [collections, books, bookmarks, highlights, readingSessions] =
    await Promise.all([
      db.collections.toArray(),
      db.books.toArray(),
      db.bookmarks.toArray(),
      db.highlights.toArray(),
      db.readingSessions.toArray(),
    ]);

  let readerSettings: Partial<ReaderSettings> | undefined;
  try {
    const rawSettings = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (rawSettings) {
      readerSettings = JSON.parse(rawSettings) as Partial<ReaderSettings>;
    }
  } catch {
    readerSettings = undefined;
  }

  return {
    schemaVersion: 1,
    exportedAt: Date.now(),
    readerSettings,
    collections,
    books,
    bookmarks,
    highlights,
    readingSessions,
  };
}

function triggerDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportLightweightBackup(): Promise<void> {
  const payload = await buildPayload();
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  triggerDownload(blob, `folio-respaldo-${getLocalDateKey()}.json`);
}

export async function exportFullLibraryZip(): Promise<void> {
  const [payload, bookFiles] = await Promise.all([
    buildPayload(),
    db.bookFiles.toArray(),
  ]);

  const zip = new JSZip();
  zip.file('backup.json', JSON.stringify(payload, null, 2));

  const locationsMap: Record<string, string> = {};
  for (const fileRecord of bookFiles) {
    zip.file(`files/${fileRecord.bookId}.bin`, fileRecord.data);
    if (fileRecord.locationsJson) {
      locationsMap[fileRecord.bookId] = fileRecord.locationsJson;
    }
  }
  zip.file('locations.json', JSON.stringify(locationsMap));

  const zipBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 5 },
  });

  triggerDownload(zipBlob, `folio-biblioteca-${getLocalDateKey()}.zip`);
}

export async function importBackupFile(
  file: File,
): Promise<BackupImportSummary> {
  const lowerName = file.name.toLowerCase();
  let payload: FolioBackupPayload;
  const binaryMap = new Map<string, ArrayBuffer>();
  const locationsMap = new Map<string, string>();

  if (lowerName.endsWith('.zip')) {
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const backupEntry = zip.file('backup.json');
    if (!backupEntry) {
      throw new Error('El archivo ZIP no contiene backup.json.');
    }
    const rawJson = JSON.parse(await backupEntry.async('string')) as unknown;
    payload = validateBackupPayload(rawJson);

    const locEntry = zip.file('locations.json');
    if (locEntry) {
      try {
        const parsedLoc = JSON.parse(await locEntry.async('string')) as Record<
          string,
          string
        >;
        for (const [k, v] of Object.entries(parsedLoc)) {
          if (typeof v === 'string') locationsMap.set(k, v);
        }
      } catch {
        // Ignorar locations corruptas
      }
    }

    for (const [path, entry] of Object.entries(zip.files)) {
      if (!entry.dir && path.startsWith('files/') && path.endsWith('.bin')) {
        const bookId = path.slice('files/'.length, -'.bin'.length);
        const buf = await entry.async('arraybuffer');
        binaryMap.set(bookId, buf);
      }
    }
  } else {
    const rawText = await file.text();
    const rawJson = JSON.parse(rawText) as unknown;
    payload = validateBackupPayload(rawJson);
  }

  let booksAdded = 0;
  let booksUpdated = 0;
  let collectionsImported = 0;
  let bookmarksImported = 0;
  let highlightsImported = 0;
  let sessionsImported = 0;

  const idRemap = new Map<string, string>();

  await db.transaction(
    'rw',
    [
      db.collections,
      db.books,
      db.bookFiles,
      db.bookmarks,
      db.highlights,
      db.readingSessions,
    ],
    async () => {
      for (const col of payload.collections) {
        const existingCol = await db.collections.get(col.id);
        if (!existingCol) {
          await db.collections.put(col);
          collectionsImported += 1;
        }
      }

      for (const incomingBook of payload.books) {
        const existingById = await db.books.get(incomingBook.id);
        const existingByFingerprint =
          existingById ??
          (await db.books
            .where('fingerprint')
            .equals(incomingBook.fingerprint)
            .first());

        if (existingByFingerprint) {
          const targetId = existingByFingerprint.id;
          idRemap.set(incomingBook.id, targetId);

          const mergedCollections = Array.from(
            new Set([
              ...(existingByFingerprint.collectionIds ?? []),
              ...(incomingBook.collectionIds ?? []),
            ]),
          );
          const keepIncomingProgress =
            (incomingBook.lastReadAt ?? 0) >
            (existingByFingerprint.lastReadAt ?? 0);

          await db.books.update(targetId, {
            title: incomingBook.title || existingByFingerprint.title,
            author: incomingBook.author || existingByFingerprint.author,
            publisher: incomingBook.publisher ?? existingByFingerprint.publisher,
            language: incomingBook.language ?? existingByFingerprint.language,
            description:
              incomingBook.description ?? existingByFingerprint.description,
            coverDataUrl:
              incomingBook.coverDataUrl ?? existingByFingerprint.coverDataUrl,
            isFavorite:
              existingByFingerprint.isFavorite || incomingBook.isFavorite,
            statusOverride:
              incomingBook.statusOverride !== undefined
                ? incomingBook.statusOverride
                : existingByFingerprint.statusOverride,
            collectionIds: mergedCollections,
            lastCfi: keepIncomingProgress
              ? incomingBook.lastCfi
              : existingByFingerprint.lastCfi,
            progress: keepIncomingProgress
              ? incomingBook.progress
              : existingByFingerprint.progress,
            currentChapter: keepIncomingProgress
              ? incomingBook.currentChapter
              : existingByFingerprint.currentChapter,
            lastReadAt: Math.max(
              incomingBook.lastReadAt ?? 0,
              existingByFingerprint.lastReadAt ?? 0,
            ) || null,
          });

          const bin = binaryMap.get(incomingBook.id);
          if (bin) {
            const existingFile = await db.bookFiles.get(targetId);
            if (!existingFile) {
              await db.bookFiles.put({
                bookId: targetId,
                data: bin,
                locationsJson: locationsMap.get(incomingBook.id) ?? null,
              });
            }
          }
          booksUpdated += 1;
        } else {
          const bin = binaryMap.get(incomingBook.id);
          if (bin) {
            idRemap.set(incomingBook.id, incomingBook.id);
            await db.books.put(incomingBook);
            await db.bookFiles.put({
              bookId: incomingBook.id,
              data: bin,
              locationsJson: locationsMap.get(incomingBook.id) ?? null,
            });
            booksAdded += 1;
          }
        }
      }

      for (const bm of payload.bookmarks) {
        const resolvedBookId = idRemap.get(bm.bookId);
        if (!resolvedBookId) continue;
        const dup = await db.bookmarks
          .where('[bookId+cfi]')
          .equals([resolvedBookId, bm.cfi])
          .first();
        if (!dup) {
          await db.bookmarks.put({ ...bm, bookId: resolvedBookId });
          bookmarksImported += 1;
        }
      }

      for (const hl of payload.highlights) {
        const resolvedBookId = idRemap.get(hl.bookId);
        if (!resolvedBookId) continue;
        const dup = await db.highlights
          .where('[bookId+cfiRange]')
          .equals([resolvedBookId, hl.cfiRange])
          .first();
        if (!dup) {
          await db.highlights.put({ ...hl, bookId: resolvedBookId });
          highlightsImported += 1;
        } else if (hl.updatedAt > dup.updatedAt) {
          await db.highlights.update(dup.id, {
            color: hl.color,
            note: hl.note,
            updatedAt: hl.updatedAt,
          });
        }
      }

      for (const ses of payload.readingSessions) {
        const resolvedBookId = idRemap.get(ses.bookId) ?? ses.bookId;
        const existingSes = await db.readingSessions.get(ses.id);
        if (!existingSes) {
          await db.readingSessions.put({ ...ses, bookId: resolvedBookId });
          sessionsImported += 1;
        } else if (ses.durationSeconds > existingSes.durationSeconds) {
          await db.readingSessions.update(ses.id, {
            durationSeconds: ses.durationSeconds,
            updatedAt: Math.max(ses.updatedAt, existingSes.updatedAt),
          });
        }
      }
    },
  );

  let settingsRestored = false;
  if (payload.readerSettings) {
    try {
      const currentRaw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
      const current = currentRaw ? JSON.parse(currentRaw) : {};
      window.localStorage.setItem(
        SETTINGS_STORAGE_KEY,
        JSON.stringify({ ...current, ...payload.readerSettings }),
      );
      settingsRestored = true;
    } catch {
      settingsRestored = false;
    }
  }

  return {
    booksAdded,
    booksUpdated,
    collectionsImported,
    bookmarksImported,
    highlightsImported,
    sessionsImported,
    settingsRestored,
  };
}
