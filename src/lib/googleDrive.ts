import type {
  BookRecord,
  DriveFileItem,
  DriveFolderItem,
  DriveFolderScanResult,
  GoogleDriveConfig,
} from '../types/epub';

const CONFIG_STORAGE_KEY = 'folio:gdrive-config:v1';
const TOKEN_STORAGE_KEY = 'folio:gdrive-token:v1';
const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive';

interface StoredToken {
  accessToken: string;
  expiresAt: number;
}

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GisGlobal {
  accounts?: {
    oauth2?: {
      initTokenClient: (cfg: {
        client_id: string;
        scope: string;
        callback: (resp: GisTokenResponse) => void;
        error_callback?: (err: { type?: string; message?: string }) => void;
      }) => {
        requestAccessToken: (opts?: { prompt?: string }) => void;
      };
    };
  };
}

export class DriveAuthError extends Error {
  constructor(message = 'La sesión de Google Drive expiró. Conéctate de nuevo.') {
    super(message);
    this.name = 'DriveAuthError';
  }
}

export function loadGoogleDriveConfig(): GoogleDriveConfig {
  const envClientId =
    typeof import.meta !== 'undefined' &&
    typeof import.meta.env?.VITE_GOOGLE_CLIENT_ID === 'string'
      ? import.meta.env.VITE_GOOGLE_CLIENT_ID
      : '';

  const defaults: GoogleDriveConfig = {
    clientId: envClientId,
    folderId: null,
    folderName: null,
  };

  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<GoogleDriveConfig>;
    return {
      clientId:
        typeof parsed.clientId === 'string' && parsed.clientId.trim()
          ? parsed.clientId.trim()
          : envClientId,
      folderId:
        typeof parsed.folderId === 'string' && parsed.folderId.trim()
          ? parsed.folderId.trim()
          : null,
      folderName:
        typeof parsed.folderName === 'string' && parsed.folderName.trim()
          ? parsed.folderName.trim()
          : null,
    };
  } catch {
    return defaults;
  }
}

export function saveGoogleDriveConfig(config: GoogleDriveConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignorar errores de cuota
  }
}

export function getStoredAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredToken>;
    if (
      typeof parsed.accessToken !== 'string' ||
      typeof parsed.expiresAt !== 'number'
    ) {
      return null;
    }
    if (Date.now() >= parsed.expiresAt - 60_000) {
      window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
      return null;
    }
    return parsed.accessToken;
  } catch {
    return null;
  }
}

export function saveStoredAccessToken(accessToken: string, expiresInSec = 3600): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: StoredToken = {
      accessToken,
      expiresAt: Date.now() + Math.max(120, expiresInSec) * 1000,
    };
    window.sessionStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignorar errores de almacenamiento
  }
}

export function clearStoredAccessToken(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignorar
  }
}

export function isOriginSupportedByGoogleOAuth(origin: string): boolean {
  if (!origin) return false;
  try {
    const url = new URL(origin);
    if (url.protocol === 'https:') return true;
    if (
      url.protocol === 'http:' &&
      (url.hostname === 'localhost' || url.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function extractDriveFolderId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // URL de Google Drive: /drive/folders/<ID> o /drive/u/0/folders/<ID>?usp=...
  const urlMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
  if (urlMatch) {
    return urlMatch[1];
  }

  // Parámetro ?id=<ID>
  const queryMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (queryMatch) {
    return queryMatch[1];
  }

  // ID directo (sin espacios ni barras)
  if (/^[a-zA-Z0-9_-]{10,}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

export function isSupportedDriveBookName(name: string): boolean {
  const lower = name.toLowerCase();
  return (
    lower.endsWith('.epub') ||
    lower.endsWith('.pdf') ||
    lower.endsWith('.cbz') ||
    lower.endsWith('.txt') ||
    lower.endsWith('.md') ||
    lower.endsWith('.markdown')
  );
}

export function getUploadMetaForBook(book: BookRecord): {
  uploadName: string;
  mimeType: string;
} {
  if (book.format === 'pdf') {
    return { uploadName: book.fileName, mimeType: 'application/pdf' };
  }
  if (book.format === 'cbz') {
    return {
      uploadName: book.fileName,
      mimeType: 'application/vnd.comicbook+zip',
    };
  }
  if (book.format === 'txt' || book.format === 'md') {
    const replaced = book.fileName.replace(/\.(txt|md|markdown)$/i, '.epub');
    const uploadName = replaced.toLowerCase().endsWith('.epub')
      ? replaced
      : `${replaced}.epub`;
    return { uploadName, mimeType: 'application/epub+zip' };
  }
  return { uploadName: book.fileName, mimeType: 'application/epub+zip' };
}

export interface DriveSyncDiff {
  toDownload: DriveFileItem[];
  toUpload: BookRecord[];
  synced: Array<{ drive: DriveFileItem; local: BookRecord }>;
}

export function computeDriveSyncDiff(
  driveFiles: DriveFileItem[],
  localBooks: BookRecord[],
): DriveSyncDiff {
  const byDriveId = new Map<string, BookRecord>();
  const byLowerName = new Map<string, BookRecord>();

  for (const book of localBooks) {
    if (book.driveFileId) {
      byDriveId.set(book.driveFileId, book);
    }
    byLowerName.set(book.fileName.toLowerCase(), book);
    const uploadName = getUploadMetaForBook(book).uploadName.toLowerCase();
    if (!byLowerName.has(uploadName)) {
      byLowerName.set(uploadName, book);
    }
  }

  const matchedLocalIds = new Set<string>();
  const toDownload: DriveFileItem[] = [];
  const synced: Array<{ drive: DriveFileItem; local: BookRecord }> = [];

  for (const file of driveFiles) {
    const match =
      byDriveId.get(file.id) ?? byLowerName.get(file.name.toLowerCase());
    if (match) {
      matchedLocalIds.add(match.id);
      synced.push({ drive: file, local: match });
    } else {
      toDownload.push(file);
    }
  }

  const toUpload = localBooks.filter(
    (book) => !book.isSample && !matchedLocalIds.has(book.id),
  );

  return { toDownload, toUpload, synced };
}

let gisLoadPromise: Promise<void> | null = null;

export function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Identity solo funciona en navegador.'));
  }
  const existingGis = (window as unknown as { google?: GisGlobal }).google;
  if (existingGis?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[src="${GIS_SCRIPT_URL}"]`,
    );
    if (existingScript) {
      existingScript.addEventListener('load', () => resolve(), { once: true });
      existingScript.addEventListener(
        'error',
        () => {
          gisLoadPromise = null;
          reject(new Error('No se pudo cargar Google Identity Services.'));
        },
        { once: true },
      );
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoadPromise = null;
      reject(
        new Error(
          'No se pudo cargar Google Identity Services. Revisa tu conexión.',
        ),
      );
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

export async function requestGoogleAccessToken(
  clientId: string,
  prompt: '' | 'consent' | 'select_account' = 'select_account',
): Promise<string> {
  const trimmedId = clientId.trim();
  if (!trimmedId) {
    throw new Error('Ingresa primero tu Client ID de Google Cloud.');
  }

  await loadGoogleIdentityScript();
  const gis = (window as unknown as { google?: GisGlobal }).google;
  const oauth2 = gis?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('Google Identity Services no está disponible en esta página.');
  }

  return await new Promise<string>((resolve, reject) => {
    const tokenClient = oauth2.initTokenClient({
      client_id: trimmedId,
      scope: DRIVE_SCOPE,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(
            new Error(
              resp.error_description ||
                resp.error ||
                'No se obtuvo autorización de Google Drive.',
            ),
          );
          return;
        }
        saveStoredAccessToken(resp.access_token, resp.expires_in ?? 3600);
        resolve(resp.access_token);
      },
      error_callback: (err) => {
        reject(
          new Error(
            err.message ||
              'Se cerró o canceló la ventana de autorización de Google.',
          ),
        );
      },
    });

    tokenClient.requestAccessToken({ prompt });
  });
}

async function driveFetch(
  url: string,
  token: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);

  const response = await fetch(url, {
    ...init,
    headers,
  });

  if (response.status === 401) {
    clearStoredAccessToken();
    throw new DriveAuthError();
  }

  if (!response.ok) {
    let detail = `Error HTTP ${response.status}`;
    try {
      const payload = (await response.json()) as {
        error?: { message?: string };
      };
      if (payload?.error?.message) {
        detail = payload.error.message;
      }
    } catch {
      // Usar mensaje HTTP por defecto
    }
    throw new Error(`Google Drive: ${detail}`);
  }

  return response;
}

export interface DriveFolderSummary {
  id: string;
  name: string;
}

export async function getDriveFolderInfo(
  token: string,
  folderId: string,
  signal?: AbortSignal,
): Promise<DriveFolderSummary> {
  const params = new URLSearchParams({
    fields: 'id,name,mimeType,trashed',
    supportsAllDrives: 'true',
  });
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(folderId)}?${params}`,
    token,
    { signal },
  );
  const data = (await res.json()) as {
    id: string;
    name: string;
    mimeType?: string;
    trashed?: boolean;
  };
  if (data.trashed) {
    throw new Error('La carpeta seleccionada está en la papelera de Drive.');
  }
  if (data.mimeType !== 'application/vnd.google-apps.folder') {
    throw new Error('El ID o enlace indicado no corresponde a una carpeta.');
  }
  return { id: data.id, name: data.name };
}

export async function getDriveFileInfo(
  token: string,
  fileId: string,
  signal?: AbortSignal,
): Promise<DriveFileItem> {
  const params = new URLSearchParams({
    fields: 'id,name,size,modifiedTime,mimeType,trashed',
    supportsAllDrives: 'true',
  });
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?${params}`,
    token,
    { signal },
  );
  const data = (await res.json()) as {
    id?: string;
    name?: string;
    size?: string | number;
    modifiedTime?: string;
    mimeType?: string;
    trashed?: boolean;
  };
  if (!data?.id || data.trashed || !data.name) {
    throw new Error('El archivo solicitado no existe o está en la papelera de Drive.');
  }
  return {
    id: data.id,
    name: data.name,
    size: Number(data.size ?? 0) || 0,
    modifiedTime: data.modifiedTime ?? '',
    mimeType: data.mimeType ?? 'application/octet-stream',
    relativePath: [],
  };
}

export async function listDriveSubfolders(
  token: string,
  parentId = 'root',
  searchQuery?: string,
  signal?: AbortSignal,
): Promise<DriveFolderSummary[]> {
  const conditions = [
    "mimeType = 'application/vnd.google-apps.folder'",
    'trashed = false',
  ];
  if (searchQuery?.trim()) {
    const escaped = searchQuery.trim().replace(/'/g, "\\'");
    conditions.push(`name contains '${escaped}'`);
  } else {
    const safeParent = parentId.replace(/'/g, "\\'");
    conditions.push(`'${safeParent}' in parents`);
  }

  const params = new URLSearchParams({
    q: conditions.join(' and '),
    fields: 'files(id,name)',
    orderBy: 'name_natural',
    pageSize: '100',
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true',
  });

  const res = await driveFetch(`${DRIVE_API_BASE}/files?${params}`, token, {
    signal,
  });
  const data = (await res.json()) as { files?: DriveFolderSummary[] };
  return data.files ?? [];
}

export async function createDriveFolder(
  token: string,
  name: string,
  parentId = 'root',
  signal?: AbortSignal,
): Promise<DriveFolderSummary> {
  const params = new URLSearchParams({
    fields: 'id,name',
    supportsAllDrives: 'true',
  });
  const res = await driveFetch(`${DRIVE_API_BASE}/files?${params}`, token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: name.trim() || 'Folio Libros',
      mimeType: 'application/vnd.google-apps.folder',
      parents: [parentId],
    }),
    signal,
  });
  return (await res.json()) as DriveFolderSummary;
}

/**
 * Encuentra o crea una ruta jerárquica de subcarpetas dentro de rootFolderId en Google Drive.
 */
export async function ensureDriveFolderPath(
  token: string,
  rootFolderId: string,
  pathSegments: string[],
  cache?: Map<string, string>,
  signal?: AbortSignal,
): Promise<string> {
  let currentParentId = rootFolderId;
  const cleanSegments = pathSegments.map((s) => s.trim()).filter(Boolean);

  for (const segment of cleanSegments) {
    const cacheKey = `${currentParentId}::${segment.toLocaleLowerCase('es')}`;
    const cachedId = cache?.get(cacheKey);
    if (cachedId) {
      currentParentId = cachedId;
      continue;
    }

    const safeParent = currentParentId.replace(/'/g, "\\'");
    const safeName = segment.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    const q = `mimeType = 'application/vnd.google-apps.folder' and trashed = false and '${safeParent}' in parents and name = '${safeName}'`;

    const params = new URLSearchParams({
      q,
      fields: 'files(id,name)',
      pageSize: '1',
      includeItemsFromAllDrives: 'true',
      supportsAllDrives: 'true',
    });

    const res = await driveFetch(`${DRIVE_API_BASE}/files?${params}`, token, {
      signal,
    });
    const data = (await res.json()) as { files?: DriveFolderSummary[] };
    const existing = data.files?.[0];

    if (existing?.id) {
      currentParentId = existing.id;
    } else {
      const created = await createDriveFolder(
        token,
        segment,
        currentParentId,
        signal,
      );
      currentParentId = created.id;
    }

    cache?.set(cacheKey, currentParentId);
  }

  return currentParentId;
}

export async function listDriveFolderContents(
  token: string,
  folderId: string,
  signal?: AbortSignal,
  options?: { maxDepth?: number },
): Promise<DriveFolderScanResult> {
  const maxDepth = options?.maxDepth ?? 8;
  const files: DriveFileItem[] = [];
  const folders: DriveFolderItem[] = [];
  const visitedFolders = new Set<string>([folderId]);
  const queue: Array<{ id: string; path: string[]; depth: number }> = [
    { id: folderId, path: [], depth: 0 },
  ];

  while (queue.length > 0) {
    const current = queue.shift()!;
    const safeFolder = current.id.replace(/'/g, "\\'");
    const q = `'${safeFolder}' in parents and trashed = false`;
    let pageToken: string | undefined;

    do {
      const params = new URLSearchParams({
        q,
        fields: 'nextPageToken,files(id,name,size,modifiedTime,mimeType)',
        orderBy: 'name_natural',
        pageSize: '100',
        includeItemsFromAllDrives: 'true',
        supportsAllDrives: 'true',
      });
      if (pageToken) {
        params.set('pageToken', pageToken);
      }

      const res = await driveFetch(`${DRIVE_API_BASE}/files?${params}`, token, {
        signal,
      });
      const data = (await res.json()) as {
        nextPageToken?: string;
        files?: Array<{
          id: string;
          name: string;
          size?: string | number;
          modifiedTime?: string;
          mimeType?: string;
        }>;
      };

      for (const raw of data.files ?? []) {
        if (raw.mimeType === 'application/vnd.google-apps.folder') {
          if (current.depth < maxDepth && !visitedFolders.has(raw.id)) {
            visitedFolders.add(raw.id);
            const nextPath = [...current.path, raw.name];
            folders.push({
              id: raw.id,
              name: raw.name,
              relativePath: nextPath,
            });
            queue.push({
              id: raw.id,
              path: nextPath,
              depth: current.depth + 1,
            });
          }
          continue;
        }

        if (!isSupportedDriveBookName(raw.name)) continue;
        files.push({
          id: raw.id,
          name: raw.name,
          size: Number(raw.size ?? 0) || 0,
          modifiedTime: raw.modifiedTime ?? '',
          mimeType: raw.mimeType ?? 'application/octet-stream',
          relativePath: current.path,
        });
      }

      pageToken = data.nextPageToken;
    } while (pageToken);
  }

  return { files, folders };
}

export async function listDriveFolderBooks(
  token: string,
  folderId: string,
  signal?: AbortSignal,
  options?: { maxDepth?: number },
): Promise<DriveFileItem[]> {
  const res = await listDriveFolderContents(token, folderId, signal, options);
  return res.files;
}

export async function downloadDriveFileBuffer(
  token: string,
  fileId: string,
  signal?: AbortSignal,
): Promise<ArrayBuffer> {
  const params = new URLSearchParams({
    alt: 'media',
    supportsAllDrives: 'true',
  });
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?${params}`,
    token,
    { signal },
  );
  return await res.arrayBuffer();
}

export async function uploadBookToDrive(
  token: string,
  folderId: string,
  uploadName: string,
  mimeType: string,
  buffer: ArrayBuffer,
  signal?: AbortSignal,
): Promise<DriveFileItem> {
  const boundary = `folio_boundary_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const metadataJson = JSON.stringify({
    name: uploadName,
    parents: [folderId],
  });

  const prePart =
    `--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    `${metadataJson}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${mimeType}\r\n\r\n`;
  const postPart = `\r\n--${boundary}--`;

  const body = new Blob([prePart, buffer, postPart], {
    type: `multipart/related; boundary=${boundary}`,
  });

  const params = new URLSearchParams({
    uploadType: 'multipart',
    fields: 'id,name,size,modifiedTime,mimeType',
    supportsAllDrives: 'true',
  });

  const res = await driveFetch(`${DRIVE_UPLOAD_BASE}/files?${params}`, token, {
    method: 'POST',
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
    signal,
  });

  const created = (await res.json()) as {
    id: string;
    name: string;
    size?: string | number;
    modifiedTime?: string;
    mimeType?: string;
  };

  return {
    id: created.id,
    name: created.name,
    size: Number(created.size ?? buffer.byteLength) || buffer.byteLength,
    modifiedTime: created.modifiedTime ?? new Date().toISOString(),
    mimeType: created.mimeType ?? mimeType,
  };
}

// --- Modo Cuenta de Servicio (proxy de servidor /api/drive/*) ---

export interface ServerDriveStatus {
  configured: boolean;
  mode: 'service_account';
  clientEmail: string | null;
  projectId?: string | null;
  error?: string;
}

async function parseServerApiError(
  response: Response,
  fallback: string,
): Promise<string> {
  try {
    const payload = (await response.json()) as { error?: string };
    if (payload?.error) return payload.error;
  } catch {
    // Usar mensaje por defecto
  }
  return `${fallback} (HTTP ${response.status})`;
}

export async function fetchServerDriveStatus(
  signal?: AbortSignal,
): Promise<ServerDriveStatus> {
  try {
    const res = await fetch('/api/drive/status', {
      cache: 'no-store',
      signal,
    });
    if (!res.ok) {
      return {
        configured: false,
        mode: 'service_account',
        clientEmail: null,
      };
    }
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      // p. ej. nginx sirviendo index.html en despliegue estático sin backend
      return {
        configured: false,
        mode: 'service_account',
        clientEmail: null,
      };
    }
    const data = (await res.json()) as Partial<ServerDriveStatus>;
    return {
      configured: Boolean(data.configured),
      mode: 'service_account',
      clientEmail: typeof data.clientEmail === 'string' ? data.clientEmail : null,
      projectId: typeof data.projectId === 'string' ? data.projectId : null,
      error: typeof data.error === 'string' ? data.error : undefined,
    };
  } catch {
    return {
      configured: false,
      mode: 'service_account',
      clientEmail: null,
    };
  }
}

export async function listServerDriveFolders(
  parentId = 'shared',
  searchQuery?: string,
  signal?: AbortSignal,
): Promise<DriveFolderSummary[]> {
  const params = new URLSearchParams({ parentId });
  if (searchQuery?.trim()) {
    params.set('q', searchQuery.trim());
  }
  const res = await fetch(`/api/drive/folders?${params}`, { signal });
  if (!res.ok) {
    throw new Error(
      await parseServerApiError(res, 'No se pudieron listar las carpetas'),
    );
  }
  const data = (await res.json()) as { files?: DriveFolderSummary[] };
  return data.files ?? [];
}

export async function getServerDriveFolderInfo(
  folderId: string,
  signal?: AbortSignal,
): Promise<DriveFolderSummary> {
  const params = new URLSearchParams({ folderId });
  const res = await fetch(`/api/drive/folder-info?${params}`, { signal });
  if (!res.ok) {
    throw new Error(
      await parseServerApiError(res, 'No se pudo consultar la carpeta'),
    );
  }
  return (await res.json()) as DriveFolderSummary;
}

export async function getServerDriveFileInfo(
  fileId: string,
  signal?: AbortSignal,
): Promise<DriveFileItem> {
  const params = new URLSearchParams({ fileId });
  const res = await fetch(`/api/drive/file-info?${params}`, { signal });
  if (!res.ok) {
    throw new Error(
      await parseServerApiError(res, 'No se pudo consultar el archivo en Drive'),
    );
  }
  return (await res.json()) as DriveFileItem;
}

export async function listServerDriveFolderContents(
  folderId: string,
  signal?: AbortSignal,
): Promise<DriveFolderScanResult> {
  const params = new URLSearchParams({ folderId });
  const res = await fetch(`/api/drive/books?${params}`, { signal });
  if (!res.ok) {
    throw new Error(
      await parseServerApiError(res, 'No se pudo listar el contenido de Drive'),
    );
  }
  const data = (await res.json()) as {
    files?: DriveFileItem[];
    folders?: DriveFolderItem[];
  };
  return {
    files: data.files ?? [],
    folders: data.folders ?? [],
  };
}

export async function listServerDriveFolderBooks(
  folderId: string,
  signal?: AbortSignal,
): Promise<DriveFileItem[]> {
  const res = await listServerDriveFolderContents(folderId, signal);
  return res.files;
}

export async function downloadServerDriveFileBuffer(
  fileId: string,
  signal?: AbortSignal,
): Promise<ArrayBuffer> {
  const res = await fetch(
    `/api/drive/download/${encodeURIComponent(fileId)}`,
    { signal },
  );
  if (!res.ok) {
    throw new Error(
      await parseServerApiError(res, 'No se pudo descargar el archivo'),
    );
  }
  return await res.arrayBuffer();
}

export async function uploadBookToServerDrive(
  folderId: string,
  uploadName: string,
  mimeType: string,
  buffer: ArrayBuffer,
  relativePath: string[] = [],
  signal?: AbortSignal,
): Promise<DriveFileItem> {
  const res = await fetch('/api/drive/upload', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/octet-stream',
      'x-folder-id': folderId,
      'x-file-name': encodeURIComponent(uploadName),
      'x-mime-type': mimeType,
      'x-relative-path': encodeURIComponent(JSON.stringify(relativePath)),
    },
    body: buffer,
    signal,
  });
  if (!res.ok) {
    throw new Error(
      await parseServerApiError(res, 'No se pudo subir el libro a Drive'),
    );
  }
  return (await res.json()) as DriveFileItem;
}
