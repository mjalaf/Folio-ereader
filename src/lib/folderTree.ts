import type { BookRecord, CollectionRecord } from '../types/epub';

export interface FolderTreeNode {
  folder: CollectionRecord;
  depth: number;
  path: CollectionRecord[];
  pathLabel: string;
  children: FolderTreeNode[];
}

function compareFoldersByName(a: CollectionRecord, b: CollectionRecord): number {
  return a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });
}

/** Normaliza parentId: convierte valores vacíos o referencias huérfanas en raíz (null). */
export function normalizeParentId(
  parentId: string | null | undefined,
  validIds?: Set<string>,
): string | null {
  if (!parentId) return null;
  if (validIds && !validIds.has(parentId)) return null;
  return parentId;
}

/** Divide una ruta como "IT / Programación / Rust" en segmentos limpios. */
export function parseFolderPathInput(input: string): string[] {
  return input
    .split(/[/\\]+/)
    .map((segment) => segment.trim())
    .filter(Boolean);
}

/** Construye un árbol jerárquico ordenado alfabéticamente a partir de carpetas planas. */
export function buildFolderTree(collections: CollectionRecord[]): FolderTreeNode[] {
  const validIds = new Set(collections.map((c) => c.id));
  const childrenByParent = new Map<string | null, CollectionRecord[]>();

  for (const col of collections) {
    const parentKey = normalizeParentId(col.parentId, validIds);
    const list = childrenByParent.get(parentKey);
    if (list) {
      list.push(col);
    } else {
      childrenByParent.set(parentKey, [col]);
    }
  }

  for (const list of childrenByParent.values()) {
    list.sort(compareFoldersByName);
  }

  const visited = new Set<string>();

  function buildNodes(
    parentKey: string | null,
    depth: number,
    ancestors: CollectionRecord[],
  ): FolderTreeNode[] {
    const list = childrenByParent.get(parentKey) ?? [];
    const result: FolderTreeNode[] = [];

    for (const folder of list) {
      if (visited.has(folder.id)) continue;
      visited.add(folder.id);

      const path = [...ancestors, folder];
      const pathLabel = path.map((c) => c.name).join(' / ');
      const children = buildNodes(folder.id, depth + 1, path);

      result.push({
        folder,
        depth,
        path,
        pathLabel,
        children,
      });
    }

    return result;
  }

  return buildNodes(null, 0, []);
}

/** Aplana un árbol de carpetas en orden pre-order (padre antes que hijos). */
export function flattenFolderTree(nodes: FolderTreeNode[]): FolderTreeNode[] {
  const flat: FolderTreeNode[] = [];

  function walk(items: FolderTreeNode[]): void {
    for (const node of items) {
      flat.push(node);
      if (node.children.length > 0) {
        walk(node.children);
      }
    }
  }

  walk(nodes);
  return flat;
}

/** Devuelve la ruta de ancestros [raíz, ..., carpeta] hasta folderId. */
export function getFolderPath(
  collections: CollectionRecord[],
  folderId: string,
): CollectionRecord[] {
  const byId = new Map(collections.map((c) => [c.id, c]));
  const path: CollectionRecord[] = [];
  const visited = new Set<string>();

  let current: CollectionRecord | undefined = byId.get(folderId);
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    path.unshift(current);
    const nextParentId = current.parentId ?? null;
    current = nextParentId ? byId.get(nextParentId) : undefined;
  }

  return path;
}

/** Formatea la ruta legible de una carpeta, p. ej. "IT / Programación". */
export function formatFolderPath(
  collections: CollectionRecord[],
  folderId: string,
  separator = ' / ',
): string {
  return getFolderPath(collections, folderId)
    .map((c) => c.name)
    .join(separator);
}

/** Devuelve las subcarpetas directas de parentId (null = nivel raíz). */
export function getChildFolders(
  collections: CollectionRecord[],
  parentId: string | null,
): CollectionRecord[] {
  const validIds = new Set(collections.map((c) => c.id));
  const targetParent = parentId ?? null;

  return collections
    .filter((c) => {
      const normalized = normalizeParentId(c.parentId, validIds);
      return normalized === targetParent;
    })
    .sort(compareFoldersByName);
}

/** Devuelve [folderId, ...todosLosIdsDescendientes] de forma segura ante ciclos. */
export function getDescendantFolderIds(
  collections: CollectionRecord[],
  folderId: string,
): string[] {
  const childrenByParent = new Map<string, string[]>();
  for (const col of collections) {
    if (!col.parentId) continue;
    const list = childrenByParent.get(col.parentId);
    if (list) {
      list.push(col.id);
    } else {
      childrenByParent.set(col.parentId, [col.id]);
    }
  }

  const result: string[] = [folderId];
  const visited = new Set<string>([folderId]);
  const queue: string[] = [folderId];

  while (queue.length > 0) {
    const currentId = queue.shift()!;
    const children = childrenByParent.get(currentId) ?? [];
    for (const childId of children) {
      if (visited.has(childId)) continue;
      visited.add(childId);
      result.push(childId);
      queue.push(childId);
    }
  }

  return result;
}

/** Evita mover una carpeta dentro de sí misma o de cualquiera de sus subcarpetas. */
export function wouldCreateCycle(
  collections: CollectionRecord[],
  folderId: string,
  newParentId: string | null,
): boolean {
  if (!newParentId) return false;
  if (newParentId === folderId) return true;
  const descendants = getDescendantFolderIds(collections, folderId);
  return descendants.includes(newParentId);
}

/** Cuenta libros únicos pertenecientes a una carpeta (opcionalmente incluyendo subcarpetas). */
export function countBooksInFolder(
  books: BookRecord[],
  collections: CollectionRecord[],
  folderId: string,
  includeDescendants = true,
): number {
  const targetIds = new Set(
    includeDescendants ? getDescendantFolderIds(collections, folderId) : [folderId],
  );
  let count = 0;
  for (const book of books) {
    if (book.collectionIds?.some((id) => targetIds.has(id))) {
      count += 1;
    }
  }
  return count;
}
