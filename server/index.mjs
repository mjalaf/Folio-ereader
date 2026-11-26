import http from 'node:http';
import path from 'node:path';
import { Readable } from 'node:stream';
import {
  createTokenProvider,
  isSupportedDriveBookName,
  loadServiceAccount,
} from './driveAuth.mjs';

const PORT = Number(process.env.PORT || 3001);
const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const MAX_UPLOAD_BYTES = 250 * 1024 * 1024; // 250 MB

const SA_PATH = process.env.GOOGLE_SERVICE_ACCOUNT_PATH
  ? path.resolve(process.env.GOOGLE_SERVICE_ACCOUNT_PATH)
  : path.resolve('secrets/google-sa.json');

let serviceAccount = null;
let serviceAccountError = null;
let getAccessToken = null;

try {
  serviceAccount = loadServiceAccount(SA_PATH);
  if (serviceAccount) {
    getAccessToken = createTokenProvider(serviceAccount);
  }
} catch (err) {
  serviceAccountError =
    err instanceof Error ? err.message : 'Error cargando cuenta de servicio.';
}

class HttpError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function escapeDriveQueryValue(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function driveApiFetch(url, token, init = {}) {
  const headers = new Headers(init.headers || {});
  headers.set('Authorization', `Bearer ${token}`);

  const response = await fetch(url, {
    ...init,
    headers,
  });

  if (!response.ok) {
    let message = `Error HTTP ${response.status}`;
    let reasons = [];
    try {
      const payload = await response.json();
      if (payload?.error?.message) {
        message = payload.error.message;
      }
      if (Array.isArray(payload?.error?.errors)) {
        reasons = payload.error.errors.map((e) => e?.reason).filter(Boolean);
      }
    } catch {
      // Mantener mensaje por defecto
    }

    const isQuotaError =
      response.status === 403 &&
      (reasons.includes('storageQuotaExceeded') ||
        /storage quota|storageQuotaExceeded/i.test(message));

    if (isQuotaError) {
      throw new HttpError(
        403,
        'Las cuentas de servicio no tienen almacenamiento propio en cuentas Gmail gratuitas. Sube tus libros desde Google Drive a la carpeta compartida (o usa una Unidad compartida de Google Workspace) y pulsa Actualizar.',
      );
    }

    throw new HttpError(response.status, `Google Drive: ${message}`);
  }

  return response;
}

async function listFoldersHandler(token, parentId, searchQuery) {
  const cleanSearch = (searchQuery || '').trim();
  const cleanParent = (parentId || 'shared').trim();
  const folders = [];
  const seen = new Set();

  // En la raíz "shared", incluir también Unidades compartidas si la cuenta pertenece a alguna
  if (!cleanSearch && (!cleanParent || cleanParent === 'shared')) {
    try {
      const driveParams = new URLSearchParams({
        pageSize: '50',
        fields: 'drives(id,name)',
      });
      const driveRes = await driveApiFetch(
        `${DRIVE_API_BASE}/drives?${driveParams}`,
        token,
      );
      const driveData = await driveRes.json();
      for (const sd of driveData.drives ?? []) {
        if (!sd?.id || seen.has(sd.id)) continue;
        seen.add(sd.id);
        folders.push({
          id: sd.id,
          name: `${sd.name} (Unidad compartida)`,
        });
      }
    } catch {
      // Ignorar si no hay acceso a Unidades compartidas
    }
  }

  const conditions = [
    "mimeType = 'application/vnd.google-apps.folder'",
    'trashed = false',
  ];

  if (cleanSearch) {
    conditions.push(`name contains '${escapeDriveQueryValue(cleanSearch)}'`);
  } else if (!cleanParent || cleanParent === 'shared') {
    conditions.push('sharedWithMe = true');
  } else {
    conditions.push(`'${escapeDriveQueryValue(cleanParent)}' in parents`);
  }

  const params = new URLSearchParams({
    q: conditions.join(' and '),
    fields: 'files(id,name)',
    orderBy: 'name_natural',
    pageSize: '100',
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true',
  });

  const res = await driveApiFetch(`${DRIVE_API_BASE}/files?${params}`, token);
  const data = await res.json();
  for (const f of data.files ?? []) {
    if (!f?.id || seen.has(f.id)) continue;
    seen.add(f.id);
    folders.push({ id: f.id, name: f.name });
  }

  return folders;
}

async function getFolderInfoHandler(token, folderId) {
  const params = new URLSearchParams({
    fields: 'id,name,mimeType,trashed',
    supportsAllDrives: 'true',
  });
  const res = await driveApiFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(folderId)}?${params}`,
    token,
  );
  const data = await res.json();
  if (data.trashed) {
    throw new HttpError(400, 'La carpeta seleccionada está en la papelera de Drive.');
  }
  if (data.mimeType !== 'application/vnd.google-apps.folder') {
    throw new HttpError(400, 'El ID o enlace indicado no corresponde a una carpeta.');
  }
  return { id: data.id, name: data.name };
}

async function getFileInfoHandler(token, fileId) {
  const params = new URLSearchParams({
    fields: 'id,name,size,modifiedTime,mimeType,trashed',
    supportsAllDrives: 'true',
  });
  const res = await driveApiFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?${params}`,
    token,
  );
  const data = await res.json();
  if (!data?.id || data.trashed) {
    throw new HttpError(
      404,
      'El archivo solicitado no existe o está en la papelera de Drive.',
    );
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

async function listFolderBooksHandler(token, rootFolderId, maxDepth = 8) {
  const files = [];
  const folders = [];
  const visitedFolders = new Set([rootFolderId]);
  const queue = [{ id: rootFolderId, path: [], depth: 0 }];

  while (queue.length > 0) {
    const current = queue.shift();
    const safeFolder = escapeDriveQueryValue(current.id);
    const q = `'${safeFolder}' in parents and trashed = false`;
    let pageToken;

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

      const res = await driveApiFetch(`${DRIVE_API_BASE}/files?${params}`, token);
      const data = await res.json();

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

async function createDriveFolderServer(token, name, parentId) {
  const params = new URLSearchParams({
    fields: 'id,name',
    supportsAllDrives: 'true',
  });
  const res = await driveApiFetch(`${DRIVE_API_BASE}/files?${params}`, token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: String(name || '').trim() || 'Folio',
      mimeType: 'application/vnd.google-apps.folder',
      parents: [parentId],
    }),
  });
  return await res.json();
}

async function ensureDriveFolderPathServer(token, rootFolderId, pathSegments) {
  let currentParentId = rootFolderId;
  const cleanSegments = pathSegments.map((s) => String(s).trim()).filter(Boolean);

  for (const segment of cleanSegments) {
    const safeParent = escapeDriveQueryValue(currentParentId);
    const safeName = escapeDriveQueryValue(segment);
    const q = `mimeType = 'application/vnd.google-apps.folder' and trashed = false and '${safeParent}' in parents and name = '${safeName}'`;
    const params = new URLSearchParams({
      q,
      fields: 'files(id,name)',
      pageSize: '1',
      includeItemsFromAllDrives: 'true',
      supportsAllDrives: 'true',
    });

    const res = await driveApiFetch(`${DRIVE_API_BASE}/files?${params}`, token);
    const data = await res.json();
    const existing = data.files?.[0];

    if (existing?.id) {
      currentParentId = existing.id;
    } else {
      const created = await createDriveFolderServer(token, segment, currentParentId);
      currentParentId = created.id;
    }
  }

  return currentParentId;
}

async function readRequestBuffer(req, maxBytes = MAX_UPLOAD_BYTES) {
  const chunks = [];
  let total = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new HttpError(
        413,
        'El archivo supera el límite máximo permitido de 250 MB.',
      );
    }
    chunks.push(buf);
  }

  return Buffer.concat(chunks);
}

async function uploadBookHandler(token, folderId, uploadName, mimeType, buffer, pathSegments) {
  const targetFolderId =
    pathSegments.length > 0
      ? await ensureDriveFolderPathServer(token, folderId, pathSegments)
      : folderId;

  const boundary = `folio_sa_boundary_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const metadataJson = JSON.stringify({
    name: uploadName,
    parents: [targetFolderId],
  });

  const prePart =
    `--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    `${metadataJson}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${mimeType}\r\n\r\n`;
  const postPart = `\r\n--${boundary}--`;

  const multipartBody = Buffer.concat([
    Buffer.from(prePart, 'utf8'),
    buffer,
    Buffer.from(postPart, 'utf8'),
  ]);

  const params = new URLSearchParams({
    uploadType: 'multipart',
    fields: 'id,name,size,modifiedTime,mimeType',
    supportsAllDrives: 'true',
  });

  const res = await driveApiFetch(`${DRIVE_UPLOAD_BASE}/files?${params}`, token, {
    method: 'POST',
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartBody,
  });

  const created = await res.json();
  return {
    id: created.id,
    name: created.name,
    size: Number(created.size ?? buffer.length) || buffer.length,
    modifiedTime: created.modifiedTime ?? new Date().toISOString(),
    mimeType: created.mimeType ?? mimeType,
    relativePath: pathSegments,
  };
}

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = reqUrl.pathname;

    if (req.method === 'GET' && pathname === '/api/drive/status') {
      sendJson(res, 200, {
        configured: Boolean(serviceAccount),
        mode: 'service_account',
        clientEmail: serviceAccount?.clientEmail ?? null,
        projectId: serviceAccount?.projectId ?? null,
        ...(serviceAccountError ? { error: serviceAccountError } : {}),
      });
      return;
    }

    if (!pathname.startsWith('/api/drive/')) {
      sendJson(res, 404, { error: 'Ruta no encontrada.' });
      return;
    }

    if (!serviceAccount || !getAccessToken) {
      sendJson(res, 503, {
        error:
          serviceAccountError ||
          'La cuenta de servicio de Google Drive no está configurada en el servidor.',
      });
      return;
    }

    const token = await getAccessToken();

    if (req.method === 'GET' && pathname === '/api/drive/folders') {
      const parentId = reqUrl.searchParams.get('parentId') || 'shared';
      const searchQuery = reqUrl.searchParams.get('q') || '';
      const files = await listFoldersHandler(token, parentId, searchQuery);
      sendJson(res, 200, { files });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/drive/folder-info') {
      const folderId = reqUrl.searchParams.get('folderId') || '';
      if (!folderId.trim()) {
        throw new HttpError(400, 'Falta el parámetro folderId.');
      }
      const info = await getFolderInfoHandler(token, folderId.trim());
      sendJson(res, 200, info);
      return;
    }

    if (req.method === 'GET' && pathname === '/api/drive/file-info') {
      const fileId = (reqUrl.searchParams.get('fileId') || '').trim();
      if (!/^[a-zA-Z0-9_-]{5,}$/.test(fileId)) {
        throw new HttpError(400, 'ID de archivo de Google Drive inválido.');
      }
      const info = await getFileInfoHandler(token, fileId);
      sendJson(res, 200, info);
      return;
    }

    if (req.method === 'GET' && pathname === '/api/drive/books') {
      const folderId = reqUrl.searchParams.get('folderId') || '';
      if (!folderId.trim()) {
        throw new HttpError(400, 'Falta el parámetro folderId.');
      }
      const result = await listFolderBooksHandler(token, folderId.trim());
      sendJson(res, 200, result);
      return;
    }

    if (req.method === 'GET' && pathname.startsWith('/api/drive/download/')) {
      const rawId = pathname.slice('/api/drive/download/'.length);
      const fileId = decodeURIComponent(rawId).trim();
      if (!/^[a-zA-Z0-9_-]{5,}$/.test(fileId)) {
        throw new HttpError(400, 'ID de archivo de Google Drive inválido.');
      }

      const params = new URLSearchParams({
        alt: 'media',
        supportsAllDrives: 'true',
      });
      const driveRes = await driveApiFetch(
        `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?${params}`,
        token,
      );

      res.writeHead(200, {
        'Content-Type':
          driveRes.headers.get('content-type') || 'application/octet-stream',
        'Cache-Control': 'no-store',
      });

      if (driveRes.body) {
        Readable.fromWeb(driveRes.body).pipe(res);
      } else {
        const buf = Buffer.from(await driveRes.arrayBuffer());
        res.end(buf);
      }
      return;
    }

    if (req.method === 'POST' && pathname === '/api/drive/upload') {
      const folderId = String(req.headers['x-folder-id'] || '').trim();
      const rawFileName = String(req.headers['x-file-name'] || '').trim();
      const mimeType = String(
        req.headers['x-mime-type'] || 'application/octet-stream',
      ).trim();
      const rawRelativePath = String(req.headers['x-relative-path'] || '').trim();

      if (!folderId || !rawFileName) {
        throw new HttpError(
          400,
          'Faltan cabeceras obligatorias x-folder-id o x-file-name.',
        );
      }

      const uploadName = decodeURIComponent(rawFileName);
      let pathSegments = [];
      if (rawRelativePath) {
        try {
          const parsedPath = JSON.parse(decodeURIComponent(rawRelativePath));
          if (Array.isArray(parsedPath)) {
            pathSegments = parsedPath.map((s) => String(s).trim()).filter(Boolean);
          }
        } catch {
          pathSegments = [];
        }
      }

      const buffer = await readRequestBuffer(req);
      const created = await uploadBookHandler(
        token,
        folderId,
        uploadName,
        mimeType,
        buffer,
        pathSegments,
      );
      sendJson(res, 200, created);
      return;
    }

    sendJson(res, 405, { error: 'Método o ruta no admitida.' });
  } catch (err) {
    const status =
      err instanceof HttpError && err.statusCode >= 400 && err.statusCode < 600
        ? err.statusCode
        : 500;
    const message =
      err instanceof Error ? err.message : 'Error interno en proxy de Google Drive.';
    if (!res.headersSent) {
      sendJson(res, status, { error: message });
    } else if (!res.writableEnded) {
      res.end();
    }
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(
    `Folio Drive API listening on :${PORT} (serviceAccount=${serviceAccount ? serviceAccount.clientEmail : 'not-configured'})`,
  );
});
