import { getCloudBookDisplayMeta } from './cloudTree';
import {
  downloadDriveFileBuffer,
  downloadServerDriveFileBuffer,
  fetchServerDriveStatus,
  getDriveFileInfo,
  getServerDriveFileInfo,
  getStoredAccessToken,
} from './googleDrive';
import { convertTextOrMarkdownToEpub } from './textToEpub';
import type {
  BookFileRecord,
  BookFormat,
  BookRecord,
  DriveFileItem,
} from '../types/epub';

export const CLOUD_BOOK_PREFIX = 'cloud:';
const CLOUD_PROGRESS_STORAGE_KEY = 'folio:cloud-progress:v1';
const MAX_CACHED_CLOUD_BOOKS = 4;

export interface CloudProgressEntry {
  driveFileId: string;
  fileName?: string;
  title?: string;
  format?: BookFormat;
  lastCfi: string | null;
  progress: number;
  currentChapter: string | null;
  lastReadAt: number;
}

export interface CloudBookSession {
  book: BookRecord;
  file: BookFileRecord;
  rawBuffer: ArrayBuffer;
  driveFile: DriveFileItem;
  isCloudOnly: true;
  savedLocalBookId?: string;
}

const sessionCache = new Map<string, CloudBookSession>();

/** Detecta el formato soportado a partir de la extensión del archivo. */
export function detectBookFormat(fileName: string): BookFormat | null {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.epub')) return 'epub';
  if (lower.endsWith('.pdf')) return 'pdf';
  if (lower.endsWith('.cbz')) return 'cbz';
  if (lower.endsWith('.txt')) return 'txt';
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'md';
  return null;
}

/** Construye el identificador virtual de lectura en la nube para un archivo de Drive. */
export function makeCloudBookId(driveFileId: string): string {
  return `${CLOUD_BOOK_PREFIX}${driveFileId}`;
}

/** Indica si un identificador corresponde a una sesión de lectura en la nube. */
export function isCloudBookId(bookId: string): boolean {
  return bookId.startsWith(CLOUD_BOOK_PREFIX);
}

/** Extrae el ID real de Google Drive a partir de un identificador virtual `cloud:<id>`. */
export function extractDriveFileId(bookId: string): string {
  return isCloudBookId(bookId)
    ? bookId.slice(CLOUD_BOOK_PREFIX.length)
    : bookId;
}

function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function writeAllCloudProgress(map: Record<string, CloudProgressEntry>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CLOUD_PROGRESS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignorar errores de cuota o acceso a localStorage
  }
}

/** Carga todo el historial ligero de progreso de libros leídos desde la nube. */
export function loadAllCloudProgress(): Record<string, CloudProgressEntry> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(CLOUD_PROGRESS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const result: Record<string, CloudProgressEntry> = {};
    for (const [id, entry] of Object.entries(
      parsed as Record<string, Partial<CloudProgressEntry>>,
    )) {
      if (!id || !entry || typeof entry !== 'object') continue;
      result[id] = {
        driveFileId: entry.driveFileId || id,
        fileName: typeof entry.fileName === 'string' ? entry.fileName : undefined,
        title: typeof entry.title === 'string' ? entry.title : undefined,
        format: entry.format,
        lastCfi: typeof entry.lastCfi === 'string' ? entry.lastCfi : null,
        progress:
          typeof entry.progress === 'number' ? clampProgress(entry.progress) : 0,
        currentChapter:
          typeof entry.currentChapter === 'string' ? entry.currentChapter : null,
        lastReadAt:
          typeof entry.lastReadAt === 'number' ? entry.lastReadAt : Date.now(),
      };
    }
    return result;
  } catch {
    return {};
  }
}

/** Obtiene el progreso guardado para un archivo específico de Google Drive. */
export function getCloudProgress(
  driveFileId: string,
): CloudProgressEntry | null {
  const all = loadAllCloudProgress();
  return all[driveFileId] ?? null;
}

/** Guarda o actualiza en localStorage el progreso ligero de un libro leído desde la nube. */
export function saveCloudProgress(
  driveFileId: string,
  patch: Partial<Omit<CloudProgressEntry, 'driveFileId'>>,
): CloudProgressEntry {
  const all = loadAllCloudProgress();
  const prev = all[driveFileId];
  const next: CloudProgressEntry = {
    driveFileId,
    fileName: patch.fileName ?? prev?.fileName,
    title: patch.title ?? prev?.title,
    format: patch.format ?? prev?.format,
    lastCfi: patch.lastCfi !== undefined ? patch.lastCfi : (prev?.lastCfi ?? null),
    progress:
      patch.progress !== undefined
        ? clampProgress(patch.progress)
        : (prev?.progress ?? 0),
    currentChapter:
      patch.currentChapter !== undefined
        ? patch.currentChapter
        : (prev?.currentChapter ?? null),
    lastReadAt: patch.lastReadAt ?? prev?.lastReadAt ?? Date.now(),
  };
  all[driveFileId] = next;
  writeAllCloudProgress(all);
  return next;
}

/** Elimina el progreso en la nube guardado para un archivo de Google Drive. */
export function clearCloudProgress(driveFileId: string): void {
  const all = loadAllCloudProgress();
  if (!(driveFileId in all)) return;
  delete all[driveFileId];
  writeAllCloudProgress(all);
}

/** Recupera una sesión en memoria (refrescando su prioridad LRU). */
export function getCloudSession(bookId: string): CloudBookSession | null {
  const existing = sessionCache.get(bookId);
  if (!existing) return null;
  sessionCache.delete(bookId);
  sessionCache.set(bookId, existing);
  return existing;
}

/** Registra una sesión en memoria respetando el límite LRU. */
export function setCloudSession(session: CloudBookSession): void {
  const key = session.book.id;
  if (sessionCache.has(key)) {
    sessionCache.delete(key);
  }
  while (sessionCache.size >= MAX_CACHED_CLOUD_BOOKS) {
    const oldestKey = sessionCache.keys().next().value;
    if (oldestKey === undefined) break;
    sessionCache.delete(oldestKey);
  }
  sessionCache.set(key, session);
}

/** Actualiza el progreso en la sesión activa en memoria. */
export function updateCloudSessionProgress(
  bookId: string,
  patch: {
    lastCfi?: string | null;
    progress?: number;
    currentChapter?: string | null;
    lastReadAt?: number;
  },
): void {
  const existing = sessionCache.get(bookId);
  if (!existing) return;
  existing.book = {
    ...existing.book,
    ...(patch.lastCfi !== undefined ? { lastCfi: patch.lastCfi } : {}),
    ...(patch.progress !== undefined
      ? { progress: clampProgress(patch.progress) }
      : {}),
    ...(patch.currentChapter !== undefined
      ? { currentChapter: patch.currentChapter }
      : {}),
    lastReadAt: patch.lastReadAt ?? Date.now(),
  };
}

/** Cachea en memoria las ubicaciones EPUB generadas para agilizar el progreso. */
export function updateCloudSessionLocations(
  bookId: string,
  locationsJson: string,
): void {
  const existing = sessionCache.get(bookId);
  if (!existing) return;
  existing.file = {
    ...existing.file,
    locationsJson,
  };
}

/** Vincula el ID local cuando una sesión en la nube se guarda offline en IndexedDB. */
export function markCloudSessionSavedLocal(
  bookId: string,
  localBookId: string,
): void {
  const existing = sessionCache.get(bookId);
  if (!existing) return;
  existing.savedLocalBookId = localBookId;
  existing.book = {
    ...existing.book,
    driveFileId: existing.driveFile.id,
  };
}

/** Limpia todas las sesiones en la nube almacenadas en memoria RAM. */
export function clearCloudSessions(): void {
  sessionCache.clear();
}

/**
 * Descarga el archivo desde Google Drive directamente a memoria RAM sin guardarlo
 * en IndexedDB (`db.books` / `db.bookFiles`), preparando una sesión lista para leer.
 */
export async function openCloudFileInMemory(
  file: DriveFileItem,
  options: {
    mode: 'server' | 'oauth';
    oauthToken?: string | null;
    signal?: AbortSignal;
  },
): Promise<CloudBookSession> {
  const cloudBookId = makeCloudBookId(file.id);
  const cached = getCloudSession(cloudBookId);
  if (cached) {
    if (file.relativePath && file.relativePath.length > 0 && !cached.driveFile.relativePath?.length) {
      cached.driveFile = { ...cached.driveFile, relativePath: file.relativePath };
    }
    const saved = getCloudProgress(file.id);
    if (saved) {
      cached.book = {
        ...cached.book,
        lastCfi: saved.lastCfi ?? cached.book.lastCfi,
        progress:
          saved.lastCfi !== null ? saved.progress : cached.book.progress,
        currentChapter: saved.currentChapter ?? cached.book.currentChapter,
        lastReadAt: saved.lastReadAt ?? cached.book.lastReadAt,
      };
    }
    return cached;
  }

  const format = detectBookFormat(file.name);
  if (!format) {
    throw new Error(
      `Formato no compatible para "${file.name}". Usa .epub, .pdf, .cbz, .txt o .md.`,
    );
  }

  if (options.mode === 'oauth' && !options.oauthToken) {
    throw new Error('Tu sesión de Google Drive expiró. Conéctate de nuevo.');
  }

  const rawBuffer =
    options.mode === 'server'
      ? await downloadServerDriveFileBuffer(file.id, options.signal)
      : await downloadDriveFileBuffer(options.oauthToken!, file.id, options.signal);

  if (!rawBuffer || rawBuffer.byteLength === 0) {
    throw new Error(`El archivo "${file.name}" está vacío o no se pudo descargar.`);
  }

  let storedBuffer = rawBuffer;
  let title = getCloudBookDisplayMeta(file.name).title;
  let wordCount: number | undefined;

  if (format === 'txt' || format === 'md') {
    const rawText = new TextDecoder('utf-8').decode(rawBuffer);
    const converted = await convertTextOrMarkdownToEpub(rawText, file.name, format);
    storedBuffer = converted.buffer;
    title = converted.title;
    wordCount = converted.wordCount;
  }

  const savedProgress = getCloudProgress(file.id);
  const now = Date.now();
  const lastReadAt = savedProgress?.lastReadAt ?? now;

  const book: BookRecord = {
    id: cloudBookId,
    fingerprint: `cloud::${file.id}`,
    title,
    author: '',
    coverDataUrl: null,
    fileName: file.name,
    fileSize: storedBuffer.byteLength,
    addedAt: now,
    lastReadAt,
    lastCfi: savedProgress?.lastCfi ?? null,
    progress: savedProgress?.progress ?? 0,
    currentChapter: savedProgress?.currentChapter ?? null,
    isSample: false,
    format,
    isFavorite: false,
    statusOverride: null,
    collectionIds: [],
    wordCount,
    driveFileId: file.id,
  };

  const fileRecord: BookFileRecord = {
    bookId: cloudBookId,
    data: storedBuffer,
    locationsJson: null,
  };

  saveCloudProgress(file.id, {
    fileName: file.name,
    title,
    format,
    lastReadAt,
  });

  const session: CloudBookSession = {
    book,
    file: fileRecord,
    rawBuffer,
    driveFile: file,
    isCloudOnly: true,
  };

  setCloudSession(session);
  return session;
}

/**
 * Resuelve y recarga una sesión de lectura en la nube a partir del ID de Drive
 * (por ejemplo, al recargar la página en una URL `#/cloud/<driveFileId>`).
 */
export async function resolveCloudSessionById(
  driveFileId: string,
  fallbackName?: string | null,
  signal?: AbortSignal,
): Promise<CloudBookSession> {
  const existing = getCloudSession(makeCloudBookId(driveFileId));
  if (existing) {
    return existing;
  }

  const status = await fetchServerDriveStatus(signal);
  const oauthToken = getStoredAccessToken();

  const mode: 'server' | 'oauth' | null = status.configured
    ? 'server'
    : oauthToken
      ? 'oauth'
      : null;

  if (!mode) {
    throw new Error(
      'Google Drive no está conectado para abrir este libro desde la nube.',
    );
  }

  const saved = getCloudProgress(driveFileId);
  const knownName = fallbackName?.trim() || saved?.fileName;

  const driveFile: DriveFileItem = knownName
    ? {
        id: driveFileId,
        name: knownName,
        size: 0,
        modifiedTime: '',
        mimeType: 'application/octet-stream',
        relativePath: [],
      }
    : mode === 'server'
      ? await getServerDriveFileInfo(driveFileId, signal)
      : await getDriveFileInfo(oauthToken!, driveFileId, signal);

  return await openCloudFileInMemory(driveFile, {
    mode,
    oauthToken,
    signal,
  });
}
