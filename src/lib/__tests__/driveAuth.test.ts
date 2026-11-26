// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  base64UrlEncode,
  createSignedJwt,
  createTokenProvider,
  DRIVE_SCOPE,
} from '../../../server/driveAuth.mjs';

function arrayBufferToPem(pkcs8: ArrayBuffer): string {
  const bytes = new Uint8Array(pkcs8);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  const base64 = btoa(binary);
  const lines = base64.match(/.{1,64}/g)?.join('\n') ?? base64;
  return `-----BEGIN PRIVATE KEY-----\n${lines}\n-----END PRIVATE KEY-----`;
}

function base64UrlToUint8Array(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const bytes = base64UrlToUint8Array(segment);
  return JSON.parse(new TextDecoder().decode(bytes)) as T;
}

describe('server/driveAuth', () => {
  it('firma un JWT RS256 válido verificable con la clave pública RSA', async () => {
    const keyPair = await crypto.subtle.generateKey(
      {
        name: 'RSASSA-PKCS1-v1_5',
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: 'SHA-256',
      },
      true,
      ['sign', 'verify'],
    );

    const pkcs8 = await crypto.subtle.exportKey('pkcs8', keyPair.privateKey);
    const pem = arrayBufferToPem(pkcs8);

    const jwt = createSignedJwt(
      {
        clientEmail: 'folio-drive@test-project.iam.gserviceaccount.com',
        privateKey: pem,
        projectId: 'test-project',
        tokenUri: 'https://oauth2.googleapis.com/token',
      },
      DRIVE_SCOPE,
      1_700_000_000,
    );

    const parts = jwt.split('.');
    expect(parts).toHaveLength(3);

    const header = decodeBase64UrlJson<{ alg: string; typ: string }>(parts[0]);
    const payload = decodeBase64UrlJson<{
      iss: string;
      scope: string;
      aud: string;
      iat: number;
      exp: number;
    }>(parts[1]);

    expect(header).toEqual({ alg: 'RS256', typ: 'JWT' });
    expect(payload).toEqual({
      iss: 'folio-drive@test-project.iam.gserviceaccount.com',
      scope: DRIVE_SCOPE,
      aud: 'https://oauth2.googleapis.com/token',
      iat: 1_700_000_000,
      exp: 1_700_003_600,
    });

    const sigBytes = base64UrlToUint8Array(parts[2]);
    const dataBytes = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const isValid = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      keyPair.publicKey,
      Uint8Array.from(sigBytes),
      Uint8Array.from(dataBytes),
    );
    expect(isValid).toBe(true);
    expect(base64UrlEncode('abc').includes('=')).toBe(false);
  });

  it('almacena en caché el token OAuth y lo renueva cuando expira', async () => {
    const keyPair = await crypto.subtle.generateKey(
      {
        name: 'RSASSA-PKCS1-v1_5',
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: 'SHA-256',
      },
      true,
      ['sign', 'verify'],
    );
    const pem = arrayBufferToPem(
      await crypto.subtle.exportKey('pkcs8', keyPair.privateKey),
    );

    let nowMs = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => nowMs);

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ access_token: 'tok-first', expires_in: 300 }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ access_token: 'tok-second', expires_in: 3600 }),
          { status: 200 },
        ),
      );

    const getToken = createTokenProvider(
      {
        clientEmail: 'folio-drive@test-project.iam.gserviceaccount.com',
        privateKey: pem,
        projectId: 'test-project',
        tokenUri: 'https://oauth2.googleapis.com/token',
      },
      fetchMock,
    );

    const t1 = await getToken();
    const t2 = await getToken();
    expect(t1).toBe('tok-first');
    expect(t2).toBe('tok-first');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Avanzar más allá de la ventana de renovación anticipada (120s antes de exp)
    nowMs += 200_000;
    const t3 = await getToken();
    expect(t3).toBe('tok-second');
    expect(fetchMock).toHaveBeenCalledTimes(2);

    vi.restoreAllMocks();
  });
});
