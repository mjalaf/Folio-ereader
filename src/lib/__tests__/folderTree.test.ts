import { describe, expect, it } from 'vitest';
import type { BookRecord, CollectionRecord } from '../../types/epub';
import {
  buildFolderTree,
  countBooksInFolder,
  flattenFolderTree,
  formatFolderPath,
  getChildFolders,
  getDescendantFolderIds,
  getFolderPath,
  parseFolderPathInput,
  wouldCreateCycle,
} from '../folderTree';

function col(
  id: string,
  name: string,
  parentId: string | null = null,
): CollectionRecord {
  return {
    id,
    name,
    color: '#b45309',
    parentId,
    createdAt: 1000,
  };
}

function makeBook(id: string, collectionIds: string[] = []): BookRecord {
  return {
    id,
    fingerprint: `fp-${id}`,
    title: `Libro ${id}`,
    author: 'Autor',
    fileName: `${id}.epub`,
    fileSize: 100,
    addedAt: 1000,
    lastReadAt: null,
    lastCfi: null,
    progress: 0,
    currentChapter: null,
    collectionIds,
  };
}

describe('folderTree', () => {
  it('divide rutas con barras y espacios extra en segmentos limpios', () => {
    expect(parseFolderPathInput('  IT / Programación / TypeScript  ')).toEqual([
      'IT',
      'Programación',
      'TypeScript',
    ]);
    expect(parseFolderPathInput('Novelas\\Ciencia Ficción//')).toEqual([
      'Novelas',
      'Ciencia Ficción',
    ]);
    expect(parseFolderPathInput('  /  /  ')).toEqual([]);
  });

  it('construye y aplana el árbol ordenado alfabéticamente y rescata huérfanas a raíz', () => {
    const folders: CollectionRecord[] = [
      col('prog', 'Programación', 'it'),
      col('nov', 'Novelas', null),
      col('it', 'IT', null),
      col('ts', 'TypeScript', 'prog'),
      col('orphan', 'Sin padre existente', 'missing-id'),
    ];

    const tree = buildFolderTree(folders);
    expect(tree.map((n) => n.folder.id)).toEqual(['it', 'nov', 'orphan']);

    const flat = flattenFolderTree(tree);
    expect(
      flat.map((n) => ({
        id: n.folder.id,
        depth: n.depth,
        pathLabel: n.pathLabel,
      })),
    ).toEqual([
      { id: 'it', depth: 0, pathLabel: 'IT' },
      { id: 'prog', depth: 1, pathLabel: 'IT / Programación' },
      { id: 'ts', depth: 2, pathLabel: 'IT / Programación / TypeScript' },
      { id: 'nov', depth: 0, pathLabel: 'Novelas' },
      { id: 'orphan', depth: 0, pathLabel: 'Sin padre existente' },
    ]);
  });

  it('resuelve rutas completas, subcarpetas directas y descendientes', () => {
    const folders: CollectionRecord[] = [
      col('it', 'IT', null),
      col('prog', 'Programación', 'it'),
      col('db', 'Bases de datos', 'it'),
      col('rust', 'Rust', 'prog'),
    ];

    expect(getFolderPath(folders, 'rust').map((c) => c.id)).toEqual([
      'it',
      'prog',
      'rust',
    ]);
    expect(formatFolderPath(folders, 'rust')).toBe('IT / Programación / Rust');

    expect(getChildFolders(folders, 'it').map((c) => c.name)).toEqual([
      'Bases de datos',
      'Programación',
    ]);

    expect(getDescendantFolderIds(folders, 'it')).toEqual([
      'it',
      'prog',
      'db',
      'rust',
    ]);
  });

  it('detecta ciclos al mover carpetas y protege recorridos ante ciclos existentes', () => {
    const folders: CollectionRecord[] = [
      col('it', 'IT', null),
      col('prog', 'Programación', 'it'),
      col('rust', 'Rust', 'prog'),
      col('otros', 'Otros', null),
    ];

    expect(wouldCreateCycle(folders, 'it', 'it')).toBe(true);
    expect(wouldCreateCycle(folders, 'it', 'rust')).toBe(true);
    expect(wouldCreateCycle(folders, 'it', 'otros')).toBe(false);
    expect(wouldCreateCycle(folders, 'rust', null)).toBe(false);

    const cyclic: CollectionRecord[] = [
      col('a', 'A', 'b'),
      col('b', 'B', 'a'),
    ];
    expect(getDescendantFolderIds(cyclic, 'a')).toEqual(['a', 'b']);
    expect(getFolderPath(cyclic, 'a')).toHaveLength(2);
  });

  it('cuenta libros únicos con o sin descendientes', () => {
    const folders: CollectionRecord[] = [
      col('it', 'IT', null),
      col('prog', 'Programación', 'it'),
      col('rust', 'Rust', 'prog'),
      col('nov', 'Novelas', null),
    ];

    const books: BookRecord[] = [
      makeBook('1', ['it', 'rust']), // asignado tanto al padre como al nieto
      makeBook('2', ['prog']),
      makeBook('3', ['nov']),
      makeBook('4', []),
    ];

    expect(countBooksInFolder(books, folders, 'it', true)).toBe(2);
    expect(countBooksInFolder(books, folders, 'it', false)).toBe(1);
    expect(countBooksInFolder(books, folders, 'rust', true)).toBe(1);
    expect(countBooksInFolder(books, folders, 'nov', true)).toBe(1);
  });
});
