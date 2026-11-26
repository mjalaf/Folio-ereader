import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BookRecord, DriveFileItem } from '../../types/epub';
import {
  clearStoredAccessToken,
  computeDriveSyncDiff,
  DriveAuthError,
  ensureDriveFolderPath,
  extractDriveFolderId,
  getUploadMetaForBook,
  isOriginSupportedByGoogleOAuth,
  listDriveFolderBooks,
  uploadBookToDrive,
} from '../googleDrive';

function makeLocalBook(overrides: Partial<BookRecord> = {}): BookRecord {
  return {
    id: 'local-1',
    fingerprint: 'fp-1',
    title: 'Libro Local',
    author: 'Autora',
    fileName: 'libro-local.epub',
    fileSize: 1024,
    addedAt: 1000,
    lastReadAt: null,
    lastCfi: null,
    progress: 0,
    currentChapter: null,
    format: 'epub',
    ...overrides,
  };
}

describe('googleDrive', () => {
  beforeEach(() => {
    clearStoredAccessToken();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('extrae IDs de carpetas desde URLs completas o IDs directos', () => {
    expect(
      extractDriveFolderId(
        'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz?usp=sharing',
      ),
    ).toBe('1AbCdEfGhIjKlMnOpQrStUvWxYz');

    expect(
      extractDriveFolderId(
        'https://drive.google.com/drive/u/0/folders/1XYZ_9876543210abc',
      ),
    ).toBe('1XYZ_9876543210abc');

    expect(extractDriveFolderId('1AbCdEfGhIjKlMnOpQr')).toBe(
      '1AbCdEfGhIjKlMnOpQr',
    );
    expect(extractDriveFolderId('no-valido / ruta')).toBeNull();
  });

  it('valida orígenes compatibles con Google OAuth', () => {
    expect(isOriginSupportedByGoogleOAuth('http://localhost:5173')).toBe(true);
    expect(isOriginSupportedByGoogleOAuth('https://folio.midominio.com')).toBe(
      true,
    );
    expect(isOriginSupportedByGoogleOAuth('http://192.168.1.100:8085')).toBe(
      false,
    );
  });

  it('calcula diferencias bidireccionales por driveFileId y nombre, excluyendo muestras', () => {
    const driveFiles: DriveFileItem[] = [
      {
        id: 'drive-1',
        name: 'en-drive.epub',
        size: 5000,
        modifiedTime: '2026-11-20T00:00:00Z',
        mimeType: 'application/epub+zip',
      },
      {
        id: 'drive-2',
        name: 'Ya-Sincronizado.PDF',
        size: 8000,
        modifiedTime: '2026-11-20T00:00:00Z',
        mimeType: 'application/pdf',
      },
      {
        id: 'drive-3',
        name: 'notas.epub',
        size: 3000,
        modifiedTime: '2026-11-20T00:00:00Z',
        mimeType: 'application/epub+zip',
      },
    ];

    const localBooks: BookRecord[] = [
      makeLocalBook({
        id: 'b-sync',
        fileName: 'ya-sincronizado.pdf',
        format: 'pdf',
      }),
      makeLocalBook({
        id: 'b-md',
        fileName: 'notas.md',
        format: 'md',
        driveFileId: 'drive-3',
      }),
      makeLocalBook({
        id: 'b-only-local',
        fileName: 'pendiente.epub',
        format: 'epub',
      }),
      makeLocalBook({
        id: 'b-sample',
        fileName: 'Don-Quijote-Muestra.epub',
        isSample: true,
      }),
    ];

    const diff = computeDriveSyncDiff(driveFiles, localBooks);

    expect(diff.toDownload.map((f) => f.id)).toEqual(['drive-1']);
    expect(diff.toUpload.map((b) => b.id)).toEqual(['b-only-local']);
    expect(diff.synced.map((s) => s.local.id)).toEqual(['b-sync', 'b-md']);
  });

  it('asigna extensión .epub al subir libros convertidos desde .txt o .md', () => {
    const mdBook = makeLocalBook({ fileName: 'ensayo.md', format: 'md' });
    expect(getUploadMetaForBook(mdBook)).toEqual({
      uploadName: 'ensayo.epub',
      mimeType: 'application/epub+zip',
    });
  });

  it('pagina resultados y filtra formatos soportados al listar carpeta de Drive', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            nextPageToken: 'page-2',
            files: [
              { id: '1', name: 'libro1.epub', size: '1200' },
              { id: '2', name: 'portada.jpg', size: '300' },
            ],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            files: [{ id: '3', name: 'comic.cbz', size: '4500' }],
          }),
          { status: 200 },
        ),
      );

    const files = await listDriveFolderBooks('tok-123', 'folder-abc');

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(files.map((f) => f.name)).toEqual(['libro1.epub', 'comic.cbz']);
  });

  it('lanza DriveAuthError en respuestas 401 al subir un libro', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('Unauthorized', { status: 401 }),
    );

    const buf = new Uint8Array([1, 2, 3]).buffer;
    await expect(
      uploadBookToDrive(
        'expired-tok',
        'folder-abc',
        'test.epub',
        'application/epub+zip',
        buf,
      ),
    ).rejects.toBeInstanceOf(DriveAuthError);
  });

  it('recorre subcarpetas recursivamente en Drive y guarda relativePath', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            files: [
              { id: 'root-book', name: 'general.epub', size: '500' },
              {
                id: 'dir-it',
                name: 'IT',
                mimeType: 'application/vnd.google-apps.folder',
              },
            ],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            files: [
              {
                id: 'dir-prog',
                name: 'Programación',
                mimeType: 'application/vnd.google-apps.folder',
              },
              { id: 'img-skip', name: 'apuntes.png', size: '200' },
            ],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            files: [
              {
                id: 'prog-book',
                name: 'clean-code.pdf',
                size: '9000',
                mimeType: 'application/pdf',
              },
            ],
          }),
          { status: 200 },
        ),
      );

    const files = await listDriveFolderBooks('tok-123', 'drive-root');

    expect(fetchSpy).toHaveBeenCalledTimes(3);
    expect(files.map((f) => ({ name: f.name, path: f.relativePath }))).toEqual([
      { name: 'general.epub', path: [] },
      { name: 'clean-code.pdf', path: ['IT', 'Programación'] },
    ]);
  });

  it('reutiliza carpetas existentes, crea las faltantes en secuencia y usa caché', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      // 1) Buscar "IT" -> existe
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ files: [{ id: 'it-id', name: 'IT' }] }),
          { status: 200 },
        ),
      )
      // 2) Buscar "Programación" en it-id -> no existe
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ files: [] }), { status: 200 }),
      )
      // 3) Crear "Programación" en it-id
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ id: 'prog-id', name: 'Programación' }),
          { status: 200 },
        ),
      );

    const cache = new Map<string, string>();
    const firstId = await ensureDriveFolderPath(
      'tok-123',
      'drive-root',
      ['IT', 'Programación'],
      cache,
    );
    const secondId = await ensureDriveFolderPath(
      'tok-123',
      'drive-root',
      ['IT', 'Programación'],
      cache,
    );

    expect(firstId).toBe('prog-id');
    expect(secondId).toBe('prog-id');
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });
});
