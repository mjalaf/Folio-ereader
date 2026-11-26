import { describe, expect, it } from 'vitest';
import {
  computeReadingStats,
  deriveBookStatus,
  estimateMinutesRemaining,
  formatReadingEta,
  getLocalDateKey,
} from '../stats';
import type { BookRecord, ReadingSessionRecord } from '../../types/epub';

function makeBook(overrides: Partial<BookRecord> = {}): BookRecord {
  return {
    id: 'b1',
    fingerprint: 'fp1',
    title: 'Libro',
    author: 'Autor',
    fileName: 'libro.epub',
    fileSize: 1000,
    addedAt: 1000,
    lastReadAt: null,
    lastCfi: null,
    progress: 0,
    currentChapter: null,
    ...overrides,
  };
}

describe('stats', () => {
  it('deriva estados respetando statusOverride y umbrales de progreso', () => {
    expect(deriveBookStatus(makeBook({ progress: 0 }))).toBe('unread');
    expect(deriveBookStatus(makeBook({ progress: 0.45 }))).toBe('reading');
    expect(deriveBookStatus(makeBook({ progress: 0.99 }))).toBe('finished');
    expect(
      deriveBookStatus(makeBook({ progress: 0.99, statusOverride: 'reading' })),
    ).toBe('reading');
  });

  it('calcula racha, minutos del día e historial de 14 días', () => {
    const now = new Date(2026, 10, 20, 18, 0, 0); // 2026-11-20
    const d0 = getLocalDateKey(now);
    const d1 = getLocalDateKey(new Date(2026, 10, 19));
    const d2 = getLocalDateKey(new Date(2026, 10, 18));

    const sessions: ReadingSessionRecord[] = [
      { id: '1', bookId: 'b1', dateKey: d0, durationSeconds: 600, startedAt: 1, updatedAt: 1 },
      { id: '2', bookId: 'b1', dateKey: d1, durationSeconds: 900, startedAt: 1, updatedAt: 1 },
      { id: '3', bookId: 'b1', dateKey: d2, durationSeconds: 1200, startedAt: 1, updatedAt: 1 },
    ];
    const books = [
      makeBook({ id: 'b1', progress: 0.4 }),
      makeBook({ id: 'b2', progress: 1 }),
    ];

    const stats = computeReadingStats(books, sessions, 20, now);

    expect(stats.todayMinutes).toBe(10);
    expect(stats.weekMinutes).toBe(45);
    expect(stats.totalMinutes).toBe(45);
    expect(stats.currentStreak).toBe(3);
    expect(stats.longestStreak).toBe(3);
    expect(stats.goalProgress).toBeCloseTo(0.5);
    expect(stats.counts).toEqual({ total: 2, unread: 0, reading: 1, finished: 1 });
    expect(stats.dailyHistory).toHaveLength(14);
    expect(stats.dailyHistory[13].minutes).toBe(10);
  });

  it('estima y formatea el tiempo restante de lectura', () => {
    expect(estimateMinutesRemaining(1100, 220)).toBe(5);
    expect(formatReadingEta(5)).toBe('~5 min');
    expect(formatReadingEta(75)).toBe('~1 h 15 min');
  });
});
