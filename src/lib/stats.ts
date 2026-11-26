import type {
  BookRecord,
  ReadingSessionRecord,
  ReadingStatus,
} from '../types/epub';

export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addDays(date: Date, delta: number): Date {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  copy.setDate(copy.getDate() + delta);
  return copy;
}

export function deriveBookStatus(book: BookRecord): ReadingStatus {
  if (
    book.statusOverride === 'unread' ||
    book.statusOverride === 'reading' ||
    book.statusOverride === 'finished'
  ) {
    return book.statusOverride;
  }
  if (book.progress >= 0.98) return 'finished';
  if (book.progress > 0 || book.lastReadAt !== null) return 'reading';
  return 'unread';
}

export interface DailyReadingBar {
  dateKey: string;
  label: string;
  minutes: number;
}

export interface ReadingStatsSummary {
  todayMinutes: number;
  weekMinutes: number;
  totalMinutes: number;
  currentStreak: number;
  longestStreak: number;
  goalProgress: number;
  counts: {
    total: number;
    unread: number;
    reading: number;
    finished: number;
  };
  dailyHistory: DailyReadingBar[];
}

export function computeReadingStats(
  books: BookRecord[],
  sessions: ReadingSessionRecord[],
  dailyGoalMinutes: number,
  now: Date = new Date(),
): ReadingStatsSummary {
  const secondsByDay = new Map<string, number>();
  let totalSeconds = 0;

  for (const session of sessions) {
    const secs = Math.max(0, session.durationSeconds || 0);
    if (secs <= 0) continue;
    totalSeconds += secs;
    secondsByDay.set(
      session.dateKey,
      (secondsByDay.get(session.dateKey) ?? 0) + secs,
    );
  }

  const todayKey = getLocalDateKey(now);
  const todaySeconds = secondsByDay.get(todayKey) ?? 0;

  let weekSeconds = 0;
  for (let i = 0; i < 7; i += 1) {
    const key = getLocalDateKey(addDays(now, -i));
    weekSeconds += secondsByDay.get(key) ?? 0;
  }

  // Racha actual: cuenta días consecutivos con lectura desde hoy (o desde ayer si hoy aún no empieza)
  let currentStreak = 0;
  let streakCursor =
    todaySeconds >= 30 ? new Date(now.getFullYear(), now.getMonth(), now.getDate()) : addDays(now, -1);

  while ((secondsByDay.get(getLocalDateKey(streakCursor)) ?? 0) >= 30) {
    currentStreak += 1;
    streakCursor = addDays(streakCursor, -1);
  }

  // Racha más larga histórica
  const activeDays = Array.from(secondsByDay.entries())
    .filter(([, secs]) => secs >= 30)
    .map(([key]) => key)
    .sort();

  let longestStreak = 0;
  let run = 0;
  let prevTime: number | null = null;

  for (const key of activeDays) {
    const [y, m, d] = key.split('-').map(Number);
    const time = new Date(y, m - 1, d).getTime();
    if (prevTime !== null && Math.round((time - prevTime) / 86400000) === 1) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longestStreak) longestStreak = run;
    prevTime = time;
  }

  const dailyHistory: DailyReadingBar[] = [];
  const shortDayFmt = new Intl.DateTimeFormat('es', { weekday: 'short' });
  for (let i = 13; i >= 0; i -= 1) {
    const date = addDays(now, -i);
    const key = getLocalDateKey(date);
    const secs = secondsByDay.get(key) ?? 0;
    dailyHistory.push({
      dateKey: key,
      label: shortDayFmt.format(date).replace('.', ''),
      minutes: Math.round(secs / 60),
    });
  }

  const counts = {
    total: books.length,
    unread: 0,
    reading: 0,
    finished: 0,
  };
  for (const book of books) {
    const st = deriveBookStatus(book);
    counts[st] += 1;
  }

  const todayMinutes = Math.round(todaySeconds / 60);
  const weekMinutes = Math.round(weekSeconds / 60);
  const totalMinutes = Math.round(totalSeconds / 60);
  const goalProgress = Math.min(
    1,
    todaySeconds / 60 / Math.max(1, dailyGoalMinutes),
  );

  return {
    todayMinutes,
    weekMinutes,
    totalMinutes,
    currentStreak,
    longestStreak,
    goalProgress,
    counts,
    dailyHistory,
  };
}

export function countWordsInText(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function estimateMinutesRemaining(
  remainingWords: number,
  wpm: number,
): number {
  if (remainingWords <= 0) return 0;
  const speed = Math.max(80, wpm);
  return Math.max(1, Math.round(remainingWords / speed));
}

export function formatReadingEta(minutes: number): string {
  if (minutes <= 0) return '0 min';
  if (minutes < 60) return `~${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem > 0 ? `~${hours} h ${rem} min` : `~${hours} h`;
}
