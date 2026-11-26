import { describe, expect, it } from 'vitest';
import type { DriveFileItem, DriveFolderItem } from '../../types/epub';
import {
  getCloudBookDisplayMeta,
  getCloudBooksAtPath,
  getCloudSubfoldersAtPath,
  pathStartsWith,
  pathsEqual,
} from '../cloudTree';

function df(id: string, name: string, relativePath: string[] = []): DriveFileItem {
  return {
    id,
    name,
    size: 2048,
    modifiedTime: '2026-11-21T00:00:00Z',
    mimeType: 'application/epub+zip',
    relativePath,
  };
}

function fld(id: string, name: string, relativePath: string[]): DriveFolderItem {
  return { id, name, relativePath };
}

describe('cloudTree', () => {
  it('compara rutas y prefijos sin distinguir mayúsculas', () => {
    expect(pathsEqual(['IT', 'Programación'], ['it', 'programación'])).toBe(
      true,
    );
    expect(
      pathStartsWith(['IT', 'Programación', 'TypeScript'], ['it', 'programación']),
    ).toBe(true);
    expect(pathStartsWith(['Novelas'], ['IT'])).toBe(false);
  });

  it('calcula subcarpetas directas incluyendo carpetas vacías y conteos totales', () => {
    const files: DriveFileItem[] = [
      df('1', 'root-book.epub', []),
      df('2', 'clean-code.pdf', ['IT', 'Programación']),
      df('3', 'refactoring.epub', ['IT', 'Programación', 'Arquitectura']),
      df('4', 'duna.epub', ['Ficción']),
    ];

    const folders: DriveFolderItem[] = [
      fld('f-it', 'IT', ['IT']),
      fld('f-prog', 'Programación', ['IT', 'Programación']),
      fld('f-empty', 'Redes', ['IT', 'Redes']), // carpeta vacía explícita
      fld('f-arq', 'Arquitectura', ['IT', 'Programación', 'Arquitectura']),
      fld('f-fic', 'Ficción', ['Ficción']),
    ];

    const rootSubfolders = getCloudSubfoldersAtPath(files, folders, [], 'es');
    expect(rootSubfolders).toEqual([
      {
        name: 'Ficción',
        fullPath: ['Ficción'],
        bookCount: 1,
        subfolderCount: 0,
      },
      {
        name: 'IT',
        fullPath: ['IT'],
        bookCount: 2,
        subfolderCount: 2,
      },
    ]);

    const itSubfolders = getCloudSubfoldersAtPath(files, folders, ['IT'], 'es');
    expect(itSubfolders).toEqual([
      {
        name: 'Programación',
        fullPath: ['IT', 'Programación'],
        bookCount: 2,
        subfolderCount: 1,
      },
      {
        name: 'Redes',
        fullPath: ['IT', 'Redes'],
        bookCount: 0,
        subfolderCount: 0,
      },
    ]);
  });

  it('filtra libros en la nube por nivel, subcarpetas y búsqueda', () => {
    const files: DriveFileItem[] = [
      df('1', 'intro.epub', []),
      df('2', 'clean_code.pdf', ['IT', 'Programación']),
      df('3', 'ddd.epub', ['IT']),
      df('4', 'historia.cbz', ['Historia']),
    ];

    expect(
      getCloudBooksAtPath(files, ['IT'], true).map((f) => f.id),
    ).toEqual(['2', '3']);
    expect(
      getCloudBooksAtPath(files, ['IT'], false).map((f) => f.id),
    ).toEqual(['3']);
    expect(
      getCloudBooksAtPath(files, [], true, 'clean').map((f) => f.id),
    ).toEqual(['2']);
  });

  it('extrae título legible y formato del nombre de archivo', () => {
    expect(getCloudBookDisplayMeta('Clean_Code_Robert_Martin.epub')).toEqual({
      title: 'Clean Code Robert Martin',
      format: 'EPUB',
    });
    expect(getCloudBookDisplayMeta('apuntes.markdown')).toEqual({
      title: 'apuntes',
      format: 'MD',
    });
  });
});
