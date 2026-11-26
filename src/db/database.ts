import Dexie, { type Table } from 'dexie';
import type {
  BookFileRecord,
  BookRecord,
  BookmarkRecord,
  CollectionRecord,
  HighlightRecord,
  ReadingSessionRecord,
} from '../types/epub';

class FolioDatabase extends Dexie {
  books!: Table<BookRecord, string>;
  bookFiles!: Table<BookFileRecord, string>;
  bookmarks!: Table<BookmarkRecord, string>;
  highlights!: Table<HighlightRecord, string>;
  collections!: Table<CollectionRecord, string>;
  readingSessions!: Table<ReadingSessionRecord, string>;

  constructor() {
    super('FolioEpubDB');

    this.version(1).stores({
      books: '&id, fingerprint, title, author, lastReadAt, addedAt',
      bookFiles: '&bookId',
      bookmarks: '&id, bookId, createdAt, [bookId+cfi]',
      highlights: '&id, bookId, createdAt, [bookId+cfiRange]',
    });

    this.version(2).stores({
      books: '&id, fingerprint, title, author, lastReadAt, addedAt, format, isFavorite',
      bookFiles: '&bookId',
      bookmarks: '&id, bookId, createdAt, [bookId+cfi]',
      highlights: '&id, bookId, createdAt, [bookId+cfiRange]',
      collections: '&id, name, createdAt',
      readingSessions: '&id, bookId, dateKey, startedAt',
    });

    this.version(3).stores({
      books: '&id, fingerprint, title, author, lastReadAt, addedAt, format, isFavorite',
      bookFiles: '&bookId',
      bookmarks: '&id, bookId, createdAt, [bookId+cfi]',
      highlights: '&id, bookId, createdAt, [bookId+cfiRange]',
      collections: '&id, name, parentId, createdAt',
      readingSessions: '&id, bookId, dateKey, startedAt',
    });
  }
}

export const db = new FolioDatabase();
