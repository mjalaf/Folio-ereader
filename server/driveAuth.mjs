import crypto from 'node:crypto';
import fs from 'node:fs';

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive';
const DEFAULT_TOKEN_URI = 'https://oauth2.googleapis.com/token';

/**
 * Comprueba si el nombre de archivo corresponde a un libro compatible con Folio.
 */
export function isSupportedDriveBookName(name) {
  const lower = String(name || '').toLowerCase();
  return (
    lower.endsWith('.epub') ||
    lower.endsWith('.pdf') ||
    lower.endsWith('.cbz') ||
    lower.endsWith('.txt') ||
    lower.endsWith('.md') ||
    lower.endsWith('.markdown')
  );
}

/**
 * Codifica texto o Buffer en Base64URL sin padding.
 */
export function base64UrlEncode(input) {
  return Buffer.from(input).toString('base64url');
}

/**
 * Lee y valida un archivo JSON de Service Account de Google Cloud.
 * Devuelve null si el archivo no existe. Nunca expone la clave privada en errores.
 */
export function loadServiceAccount(filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    return null;
  }

  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    throw new Error('El archivo JSON de la cuenta de servicio no es válido.');
  }

  if (
    !parsed ||
    parsed.type !== 'service_account' ||
    typeof parsed.client_email !== 'string' ||
    !parsed.client_email.trim() ||
    typeof parsed.private_key !== 'string' ||
    !parsed.private_key.includes('PRIVATE KEY')
  ) {
    throw new Error(
      'El archivo de credenciales no corresponde a una cuenta de servicio válida.',
    );
  }

  return {
    clientEmail: parsed.client_email.trim(),
    privateKey: parsed.private_key,
    projectId:
      typeof parsed.project_id === 'string' ? parsed.project_id.trim() : null,
    tokenUri:
      typeof parsed.token_uri === 'string' && parsed.token_uri.trim()
        ? parsed.token_uri.trim()
        : DEFAULT_TOKEN_URI,
  };
}

/**
 * Genera y firma un JWT RS256 para el flujo OAuth2 JWT Bearer de Google.
 */
export function createSignedJwt(
  sa,
  scope = DRIVE_SCOPE,
  nowSec = Math.floor(Date.now() / 1000),
) {
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: sa.clientEmail,
      scope,
      aud: sa.tokenUri || DEFAULT_TOKEN_URI,
      iat: nowSec,
      exp: nowSec + 3600,
    }),
  );

  const signingInput = `${header}.${payload}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign(sa.privateKey).toString('base64url');

  return `${signingInput}.${signature}`;
}

/**
 * Crea un proveedor de tokens OAuth con caché en memoria y renovación anticipada.
 */
export function createTokenProvider(sa, fetchImpl = fetch) {
  let cachedToken = null;
  let expiresAt = 0;
  let inFlightPromise = null;

  return async function getAccessToken() {
    if (cachedToken && Date.now() < expiresAt - 120_000) {
      return cachedToken;
    }

    if (inFlightPromise) {
      return await inFlightPromise;
    }

    inFlightPromise = (async () => {
      const assertion = createSignedJwt(sa);
      const tokenUrl = sa.tokenUri || DEFAULT_TOKEN_URI;
      const body = new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      });

      const response = await fetchImpl(tokenUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
      });

      if (!response.ok) {
        let detail = `Error HTTP ${response.status} al obtener token de Google.`;
        try {
          const errPayload = await response.json();
          if (errPayload?.error_description) {
            detail = errPayload.error_description;
          } else if (errPayload?.error) {
            detail = String(errPayload.error);
          }
        } catch {
          // Usar detalle HTTP por defecto
        }
        throw new Error(detail);
      }

      const data = await response.json();
      if (!data?.access_token) {
        throw new Error('Google OAuth no devolvió access_token.');
      }

      const expiresInSec = Math.max(120, Number(data.expires_in ?? 3600) || 3600);
      cachedToken = data.access_token;
      expiresAt = Date.now() + expiresInSec * 1000;
      return cachedToken;
    })();

    try {
      return await inFlightPromise;
    } finally {
      inFlightPromise = null;
    }
  };
}
