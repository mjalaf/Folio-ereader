import { getUploadMetaForBook } from './googleDrive';
import type {
  BookRecord,
  DriveFileItem,
  DriveFolderItem,
} from '../types/epub';

export interface CloudFolderEntry {
  name: string;
  fullPath: string[];
  bookCount: number;
  subfolderCount: number;
}

function makePathKey(segments: string[]): string {
  return segments.map((s) => s.trim().toLowerCase()).join('\u0000');
}

/** Compara dos rutas de carpeta ignorando mayúsculas/minúsculas. */
export function pathsEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i].trim().toLowerCase() !== b[i].trim().toLowerCase()) {
      return false;
    }
  }
  return true;
}

/** Comprueba si una ruta comienza con un prefijo dado. */
export function pathStartsWith(path: string[], prefix: string[]): boolean {
  if (prefix.length > path.length) return false;
  for (let i = 0; i < prefix.length; i += 1) {
    if (path[i].trim().toLowerCase() !== prefix[i].trim().toLowerCase()) {
      return false;
    }
  }
  return true;
}

/**
 * Calcula las subcarpetas directas en currentPath combinando carpetas explícitas
 * devueltas por Drive e inferidas de relativePath en los archivos.
 */
export function getCloudSubfoldersAtPath(
  files: DriveFileItem[],
  folders: DriveFolderItem[],
  currentPath: string[],
  locale = 'es',
): CloudFolderEntry[] {
  const folderPathMap = new Map<string, string[]>();

  const registerPath = (segments: string[]) => {
    for (let i = 1; i <= segments.length; i += 1) {
      const slice = segments.slice(0, i);
      const key = makePathKey(slice);
      if (!folderPathMap.has(key)) {
        folderPathMap.set(key, slice);
      }
    }
  };

  for (const folder of folders) {
    if (folder.relativePath.length > 0) {
      registerPath(folder.relativePath);
    }
  }
  for (const file of files) {
    if (file.relativePath && file.relativePath.length > 0) {
      registerPath(file.relativePath);
    }
  }

  const allPaths = Array.from(folderPathMap.values());
  const directChildren = allPaths.filter(
    (p) =>
      p.length === currentPath.length + 1 && pathStartsWith(p, currentPath),
  );

  const entries: CloudFolderEntry[] = directChildren.map((childPath) => {
    let bookCount = 0;
    for (const file of files) {
      if (pathStartsWith(file.relativePath ?? [], childPath)) {
        bookCount += 1;
      }
    }

    let subfolderCount = 0;
    for (const candidate of allPaths) {
      if (
        candidate.length === childPath.length + 1 &&
        pathStartsWith(candidate, childPath)
      ) {
        subfolderCount += 1;
      }
    }

    return {
      name: childPath[childPath.length - 1],
      fullPath: childPath,
      bookCount,
      subfolderCount,
    };
  });

  entries.sort((a, b) =>
    a.name.localeCompare(b.name, locale, { sensitivity: 'base' }),
  );
  return entries;
}

/** Filtra los libros en la nube visibles en currentPath según inclusión de subcarpetas y búsqueda. */
export function getCloudBooksAtPath(
  files: DriveFileItem[],
  currentPath: string[],
  includeSubfolders: boolean,
  searchQuery = '',
): DriveFileItem[] {
  const q = searchQuery.trim().toLowerCase();

  return files.filter((file) => {
    const filePath = file.relativePath ?? [];
    const matchesFolder = includeSubfolders
      ? currentPath.length === 0 || pathStartsWith(filePath, currentPath)
      : pathsEqual(filePath, currentPath);

    if (!matchesFolder) return false;
    if (!q) return true;

    const pathText = filePath.join(' / ').toLowerCase();
    return file.name.toLowerCase().includes(q) || pathText.includes(q);
  });
}

/** Extrae un título legible y la etiqueta de formato a partir del nombre del archivo. */
export function getCloudBookDisplayMeta(fileName: string): {
  title: string;
  format: string;
} {
  const match = fileName.match(/^(.*)\.(epub|pdf|cbz|txt|markdown|md)$/i);
  if (!match) {
    return {
      title: fileName.replace(/_/g, ' ').trim() || fileName,
      format: 'LIBRO',
    };
  }

  const rawStem = match[1].replace(/_/g, ' ').trim();
  const ext = match[2].toLowerCase();
  return {
    title: rawStem || fileName,
    format: ext === 'markdown' ? 'MD' : ext.toUpperCase(),
  };
}

/** Construye un buscador rápido para cruzar archivos de Drive con libros ya descargados localmente. */
export function createLocalBookMatcher(localBooks: BookRecord[]) {
  const byDriveId = new Map<string, BookRecord>();
  const byLowerName = new Map<string, BookRecord>();

  for (const book of localBooks) {
    if (book.driveFileId) {
      byDriveId.set(book.driveFileId, book);
    }
    byLowerName.set(book.fileName.toLowerCase(), book);
    const uploadName = getUploadMetaForBook(book).uploadName.toLowerCase();
    if (!byLowerName.has(uploadName)) {
      byLowerName.set(uploadName, book);
    }
  }

  return (file: DriveFileItem): BookRecord | null =>
    byDriveId.get(file.id) ?? byLowerName.get(file.name.toLowerCase()) ?? null;
}
