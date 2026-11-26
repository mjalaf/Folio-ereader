export interface ServiceAccountCredentials {
  clientEmail: string;
  privateKey: string;
  projectId: string | null;
  tokenUri: string;
}

export const DRIVE_SCOPE: string;

export function isSupportedDriveBookName(name: string): boolean;

export function base64UrlEncode(input: string | Uint8Array): string;

export function loadServiceAccount(
  filePath: string,
): ServiceAccountCredentials | null;

export function createSignedJwt(
  sa: ServiceAccountCredentials,
  scope?: string,
  nowSec?: number,
): string;

export function createTokenProvider(
  sa: ServiceAccountCredentials,
  fetchImpl?: typeof fetch,
): () => Promise<string>;
