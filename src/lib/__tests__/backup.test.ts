import { describe, expect, it } from 'vitest';
import { validateBackupPayload } from '../backup';

describe('validateBackupPayload', () => {
  it('valida un respaldo JSON v1 correcto y normaliza arreglos opcionales', () => {
    const payload = validateBackupPayload({
      schemaVersion: 1,
      exportedAt: 1700000000000,
      books: [{ id: 'b1', title: 'Prueba' }],
    });

    expect(payload.schemaVersion).toBe(1);
    expect(payload.books).toHaveLength(1);
    expect(payload.collections).toEqual([]);
    expect(payload.bookmarks).toEqual([]);
    expect(payload.highlights).toEqual([]);
    expect(payload.readingSessions).toEqual([]);
  });

  it('rechaza payloads inválidos o de versiones incompatibles', () => {
    expect(() => validateBackupPayload(null)).toThrow();
    expect(() => validateBackupPayload({ schemaVersion: 2, books: [] })).toThrow();
    expect(() => validateBackupPayload({ schemaVersion: 1 })).toThrow();
  });
});
