import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  BookFileRecord,
  BookRecord,
  BookmarkRecord,
  CollectionRecord,
  DriveFileItem,
  HighlightRecord,
} from '../../types/epub';

// Mock de IndexedDB (Dexie) en memoria para probar repository + cloudReader sin tocar disco
const {
  booksStore,
  bookFilesStore,
  bookmarksStore,
  highlightsStore,
  collectionsStore,
  mockParseEpubMetadata,
} = vi.hoisted(() => ({
  booksStore: new Map<string, BookRecord>(),
  bookFilesStore: new Map<string, BookFileRecord>(),
  bookmarksStore: new Map<string, BookmarkRecord>(),
  highlightsStore: new Map<string, HighlightRecord>(),
  collectionsStore: new Map<string, CollectionRecord>(),
  mockParseEpubMetadata: vi.fn(),
}));

vi.mock('../epubParser', () => ({
  parseEpubMetadata: mockParseEpubMetadata,
}));

vi.mock('../../db/database', () => {
  const makeTable = <T extends Record<string, unknown>>(
    store: Map<string, T>,
    keyField: keyof T,
  ) => ({
    async get(key: string) {
      return store.get(key);
    },
    async put(item: T) {
      store.set(String(item[keyField]), item);
      return item[keyField];
    },
    async update(key: string, patch: Partial<T>) {
      const existing = store.get(key);
      if (!existing) return 0;
      store.set(key, { ...existing, ...patch });
      return 1;
    },
    async delete(key: string) {
      store.delete(key);
    },
    async toArray() {
      return Array.from(store.values());
    },
    async count() {
      return store.size;
    },
    where(indexExpr: string) {
      return {
        equals(val: unknown) {
          const matches = (item: T) => {
            if (indexExpr === '[bookId+cfi]' && Array.isArray(val)) {
              return item.bookId === val[0] && item.cfi === val[1];
            }
            if (indexExpr === '[bookId+cfiRange]' && Array.isArray(val)) {
              return item.bookId === val[0] && item.cfiRange === val[1];
            }
            return item[indexExpr as keyof T] === val;
          };
          return {
            async first() {
              for (const item of store.values()) {
                if (matches(item)) return item;
              }
              return undefined;
            },
            async toArray() {
              return Array.from(store.values()).filter(matches);
            },
            async delete() {
              for (const [k, item] of Array.from(store.entries())) {
                if (matches(item)) store.delete(k);
              }
            },
          };
        },
      };
    },
    async bulkDelete(keys: string[]) {
      for (const k of keys) store.delete(k);
    },
  });

  return {
    db: {
      books: makeTable(booksStore as unknown as Map<string, Record<string, unknown>>, 'id'),
      bookFiles: makeTable(bookFilesStore as unknown as Map<string, Record<string, unknown>>, 'bookId'),
      bookmarks: makeTable(bookmarksStore as unknown as Map<string, Record<string, unknown>>, 'id'),
      highlights: makeTable(highlightsStore as unknown as Map<string, Record<string, unknown>>, 'id'),
      collections: makeTable(collectionsStore as unknown as Map<string, Record<string, unknown>>, 'id'),
      async transaction(...args: unknown[]) {
        const fn = args[args.length - 1] as () => Promise<unknown>;
        return await fn();
      },
    },
  };
});

import {
  clearCloudProgress,
  clearCloudSessions,
  extractDriveFileId,
  getCloudProgress,
  getCloudSession,
  isCloudBookId,
  loadAllCloudProgress,
  makeCloudBookId,
  openCloudFileInMemory,
  resolveCloudSessionById,
  saveCloudProgress,
} from '../cloudReader';
import {
  addBookmark,
  addHighlight,
  getBookWithFile,
  markBookOpened,
  saveBookLocations,
  saveCloudSessionToLocalLibrary,
  updateBookProgress,
} from '../../db/repository';

describe('cloudReader', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    clearCloudSessions();
    booksStore.clear();
    bookFilesStore.clear();
    bookmarksStore.clear();
    highlightsStore.clear();
    collectionsStore.clear();
    mockParseEpubMetadata.mockReset();
    mockParseEpubMetadata.mockResolvedValue({
      fingerprint: 'epub-fp-1',
      title: 'Clean Architecture',
      author: 'Robert Martin',
      coverDataUrl: null,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('construye, detecta y extrae identificadores cloud:<id>', () => {
    const id = makeCloudBookId('abc123XYZ');
    expect(id).toBe('cloud:abc123XYZ');
    expect(isCloudBookId(id)).toBe(true);
    expect(isCloudBookId('regular-uuid-1')).toBe(false);
    expect(extractDriveFileId(id)).toBe('abc123XYZ');
  });

  it('persiste y consulta progreso ligero en localStorage sin guardar archivos', () => {
    saveCloudProgress('drive-file-1', {
      fileName: 'Design_Patterns.epub',
      title: 'Design Patterns',
      format: 'epub',
      lastCfi: 'epubcfi(/6/4!/4/2)',
      progress: 0.42,
      currentChapter: 'Capítulo 3',
      lastReadAt: 1700000000000,
    });

    const entry = getCloudProgress('drive-file-1');
    expect(entry).not.toBeNull();
    expect(entry?.progress).toBe(0.42);
    expect(entry?.currentChapter).toBe('Capítulo 3');
    expect(loadAllCloudProgress()['drive-file-1']?.fileName).toBe(
      'Design_Patterns.epub',
    );

    clearCloudProgress('drive-file-1');
    expect(getCloudProgress('drive-file-1')).toBeNull();
  });

  it('abre libros desde Google Drive en RAM sin escribir en db.books ni db.bookFiles y reutiliza caché', async () => {
    const fakeBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4]).buffer;
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(fakeBytes, {
        status: 200,
        headers: { 'Content-Type': 'application/epub+zip' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    saveCloudProgress('drv-99', {
      lastCfi: 'epubcfi(/6/8!/2/1)',
      progress: 0.35,
      currentChapter: 'Cap. 4',
    });

    const driveFile: DriveFileItem = {
      id: 'drv-99',
      name: 'Domain_Driven_Design.epub',
      size: 8,
      modifiedTime: '2026-11-21T00:00:00Z',
      mimeType: 'application/epub+zip',
      relativePath: ['IT', 'Arquitectura'],
    };

    const session1 = await openCloudFileInMemory(driveFile, { mode: 'server' });
    expect(session1.isCloudOnly).toBe(true);
    expect(session1.book.id).toBe('cloud:drv-99');
    expect(session1.book.title).toBe('Domain Driven Design');
    expect(session1.book.progress).toBe(0.35);
    expect(session1.book.lastCfi).toBe('epubcfi(/6/8!/2/1)');
    expect(session1.file.data.byteLength).toBe(8);

    // No se debe haber escrito absolutamente nada en IndexedDB local
    expect(booksStore.size).toBe(0);
    expect(bookFilesStore.size).toBe(0);

    // Segundo acceso usa la sesión LRU en RAM sin volver a descargar
    const session2 = await openCloudFileInMemory(driveFile, { mode: 'server' });
    expect(session2).toBe(session1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('convierte Markdown de la nube a EPUB en RAM preservando el buffer original', async () => {
    const mdContent = '# Guía TypeScript\n\nContenido de prueba en Markdown.';
    const rawBytes = new TextEncoder().encode(mdContent);
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(rawBytes, {
        status: 200,
        headers: { 'Content-Type': 'text/markdown' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const session = await openCloudFileInMemory(
      {
        id: 'drv-md-1',
        name: 'guia_ts.md',
        size: rawBytes.byteLength,
        modifiedTime: '2026-11-21T00:00:00Z',
        mimeType: 'text/markdown',
      },
      { mode: 'server' },
    );

    expect(session.book.format).toBe('md');
    expect(session.book.title).toBe('Guía TypeScript');
    expect(session.file.data.byteLength).toBeGreaterThan(rawBytes.byteLength);
    expect(session.rawBuffer.byteLength).toBe(rawBytes.byteLength);
    expect(booksStore.size).toBe(0);
    expect(bookFilesStore.size).toBe(0);
  });

  it('enruta getBookWithFile, updateBookProgress, markBookOpened y saveBookLocations en modo nube y migra al guardar offline', async () => {
    const epubBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 10, 20, 30]).buffer;
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(epubBytes, {
          status: 200,
          headers: { 'Content-Type': 'application/epub+zip' },
        }),
      ),
    );

    const driveFile: DriveFileItem = {
      id: 'drv-mig-1',
      name: 'Clean_Architecture.epub',
      size: 7,
      modifiedTime: '2026-11-21T00:00:00Z',
      mimeType: 'application/epub+zip',
      relativePath: ['IT', 'Programación'],
    };

    const session = await openCloudFileInMemory(driveFile, { mode: 'server' });
    const cloudBookId = session.book.id;

    const loaded = await getBookWithFile(cloudBookId);
    expect(loaded?.book.id).toBe(cloudBookId);

    await markBookOpened(cloudBookId);
    await updateBookProgress(cloudBookId, {
      lastCfi: 'epubcfi(/6/12!/4/2)',
      progress: 0.68,
      currentChapter: 'Capítulo 7',
    });
    await saveBookLocations(cloudBookId, '["loc1","loc2"]');

    expect(booksStore.size).toBe(0);
    expect(bookFilesStore.size).toBe(0);
    expect(getCloudSession(cloudBookId)?.file.locationsJson).toBe(
      '["loc1","loc2"]',
    );
    expect(getCloudProgress('drv-mig-1')?.progress).toBe(0.68);

    // Marcadores y notas creados durante lectura en la nube
    await addBookmark({
      bookId: cloudBookId,
      cfi: 'epubcfi(/6/12!/4/2)',
      chapterTitle: 'Capítulo 7',
      excerpt: 'SOLID principles',
      progress: 0.68,
    });
    await addHighlight({
      bookId: cloudBookId,
      cfiRange: 'epubcfi(/6/12!/4/2,/1:0,/1:10)',
      text: 'Dependency Rule',
      note: 'Muy importante',
      color: 'yellow',
      chapterTitle: 'Capítulo 7',
    });

    // Ahora el usuario elige Guardar offline desde el lector
    const savedLocal = await saveCloudSessionToLocalLibrary(cloudBookId);
    expect(booksStore.size).toBe(1);
    expect(bookFilesStore.size).toBe(1);
    expect(collectionsStore.size).toBe(2); // IT -> Programación
    expect(savedLocal.driveFileId).toBe('drv-mig-1');
    expect(savedLocal.progress).toBe(0.68);
    expect(savedLocal.lastCfi).toBe('epubcfi(/6/12!/4/2)');

    // Verifica que marcadores y resaltados también migraron al libro local
    const localBookmarks = Array.from(bookmarksStore.values()).filter(
      (b) => b.bookId === savedLocal.id,
    );
    const localHighlights = Array.from(highlightsStore.values()).filter(
      (h) => h.bookId === savedLocal.id,
    );
    expect(localBookmarks).toHaveLength(1);
    expect(localHighlights).toHaveLength(1);
    expect(localHighlights[0].note).toBe('Muy importante');

    // Seguir leyendo en la misma pestaña sigue sincronizando el registro local recién creado
    await updateBookProgress(cloudBookId, {
      lastCfi: 'epubcfi(/6/14!/2/1)',
      progress: 0.75,
      currentChapter: 'Capítulo 8',
    });
    expect(booksStore.get(savedLocal.id)?.progress).toBe(0.75);
  });

  it('recupera una sesión en la nube al recargar usando /api/drive/status, /api/drive/file-info y descarga', async () => {
    const epubBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 99]).buffer;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/drive/status') {
        return new Response(
          JSON.stringify({
            configured: true,
            mode: 'service_account',
            clientEmail: 'sa@example.iam.gserviceaccount.com',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.startsWith('/api/drive/file-info')) {
        return new Response(
          JSON.stringify({
            id: 'drv-reload-1',
            name: 'Pragmatic_Programmer.epub',
            size: 5,
            modifiedTime: '2026-11-21T00:00:00Z',
            mimeType: 'application/epub+zip',
            relativePath: [],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url === '/api/drive/download/drv-reload-1') {
        return new Response(epubBytes, {
          status: 200,
          headers: { 'Content-Type': 'application/epub+zip' },
        });
      }
      return new Response('Not found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const session = await resolveCloudSessionById('drv-reload-1');
    expect(session.book.id).toBe('cloud:drv-reload-1');
    expect(session.book.title).toBe('Pragmatic Programmer');
    expect(booksStore.size).toBe(0);
    expect(bookFilesStore.size).toBe(0);
  });
});
