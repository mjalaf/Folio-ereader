export type ReaderTheme = 'light' | 'sepia' | 'dark' | 'night';

export type ReadingFlow = 'paginated' | 'scrolled';

export type SpreadMode = 'none' | 'auto';

export type FontFamilyId =
  | 'original'
  | 'literata'
  | 'lora'
  | 'merriweather'
  | 'inter'
  | 'atkinson';

export type MarginSize = 'narrow' | 'medium' | 'wide';

export type TextAlignMode = 'original' | 'left' | 'justify';

export type HighlightColor = 'yellow' | 'green' | 'blue' | 'pink';

export type LibrarySortBy = 'recent' | 'title' | 'author' | 'progress';

export type BookFormat = 'epub' | 'pdf' | 'cbz' | 'txt' | 'md';

export type ReadingStatus = 'unread' | 'reading' | 'finished';

export type SleepTimerMode = 'off' | '10m' | '15m' | '30m' | '60m' | 'chapter';

export type PageTranslationMode = 'replace' | 'bilingual';

export type UiLanguage = 'es' | 'en' | 'pt';

export interface ReaderSettings {
  theme: ReaderTheme;
  flow: ReadingFlow;
  spread: SpreadMode;
  fontFamily: FontFamilyId;
  fontSize: number; // porcentaje: 75..200
  lineHeight: number; // 1.35 | 1.65 | 1.95
  margin: MarginSize;
  textAlign: TextAlignMode;
  ttsRate: number; // 0.75..2
  ttsPitch: number; // 0.8..1.2
  ttsVoiceURI: string | null;
  bionicReading: boolean;
  focusRuler: boolean;
  dailyGoalMinutes: number; // 5..180
  readingWpm: number; // 100..500
  translateTargetLang: string;
  pageTranslateMode: PageTranslationMode;
  pageTranslateAuto: boolean;
}

export interface BookRecord {
  id: string;
  fingerprint: string;
  title: string;
  author: string;
  publisher?: string;
  language?: string;
  description?: string;
  coverDataUrl?: string | null;
  fileName: string;
  fileSize: number;
  addedAt: number;
  lastReadAt: number | null;
  lastCfi: string | null;
  progress: number; // 0..1
  currentChapter: string | null;
  isSample?: boolean;
  format?: BookFormat;
  isFavorite?: boolean;
  statusOverride?: ReadingStatus | null;
  collectionIds?: string[];
  wordCount?: number;
  pageCount?: number;
  driveFileId?: string | null;
}

export interface GoogleDriveConfig {
  clientId: string;
  folderId: string | null;
  folderName: string | null;
}

export interface DriveFileItem {
  id: string;
  name: string;
  size: number;
  modifiedTime: string;
  mimeType: string;
  relativePath?: string[];
}

export interface DriveFolderItem {
  id: string;
  name: string;
  relativePath: string[];
}

export interface DriveFolderScanResult {
  files: DriveFileItem[];
  folders: DriveFolderItem[];
}

export interface BookFileRecord {
  bookId: string;
  data: ArrayBuffer;
  locationsJson?: string | null;
}

export interface BookmarkRecord {
  id: string;
  bookId: string;
  cfi: string;
  chapterTitle: string;
  excerpt: string;
  progress: number; // 0..1
  createdAt: number;
}

export interface HighlightRecord {
  id: string;
  bookId: string;
  cfiRange: string;
  text: string;
  note: string;
  color: HighlightColor;
  chapterTitle: string;
  createdAt: number;
  updatedAt: number;
}

export interface CollectionRecord {
  id: string;
  name: string;
  color: string;
  parentId?: string | null;
  createdAt: number;
}

export interface ReadingSessionRecord {
  id: string;
  bookId: string;
  dateKey: string; // YYYY-MM-DD local
  durationSeconds: number;
  startedAt: number;
  updatedAt: number;
}

export interface TocItem {
  id: string;
  href: string;
  label: string;
  subitems: TocItem[];
}

export interface SearchResult {
  id: string;
  cfi: string;
  excerpt: string;
  chapterTitle: string;
}

export interface TtsSegment {
  id: string;
  text: string;
  element: Element | null;
  blockIndex: number;
}

export interface TtsWordRange {
  start: number;
  end: number;
}

export interface FootnotePopoverState {
  title?: string;
  text: string;
  href?: string;
  x: number;
  y: number;
}

export interface LightboxImageState {
  src: string;
  alt: string;
  caption?: string;
}

export interface BackupImportSummary {
  booksAdded: number;
  booksUpdated: number;
  collectionsImported: number;
  bookmarksImported: number;
  highlightsImported: number;
  sessionsImported: number;
  settingsRestored: boolean;
}

export type SelectionPopoverState =
  | {
      mode: 'create';
      cfiRange: string;
      text: string;
      x: number;
      y: number;
      placement: 'top' | 'bottom';
    }
  | {
      mode: 'edit';
      highlight: HighlightRecord;
      x: number;
      y: number;
      placement: 'top' | 'bottom';
    };
