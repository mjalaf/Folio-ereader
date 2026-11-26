import type { BookRecord, HighlightRecord } from '../types/epub';
import { HIGHLIGHT_COLORS } from './epubThemes';
import { formatDateTime } from './formatters';

function getSafeFileBase(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9áéíóúñü]+/gi, '-')
      .replace(/^-+|-+$/g, '') || 'notas-libro'
  );
}

function triggerTextDownload(
  content: string,
  fileName: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatNotesAsMarkdown(
  book: Pick<BookRecord, 'title' | 'author'>,
  highlights: HighlightRecord[],
): string {
  const lines: string[] = [
    `# Notas y resaltados — ${book.title}`,
    `**Autor:** ${book.author}`,
    `**Exportado:** ${formatDateTime(Date.now())}`,
    '',
    '---',
    '',
  ];

  if (highlights.length === 0) {
    lines.push('_No hay resaltados ni notas guardadas para este libro._');
    return lines.join('\n');
  }

  const colorLabels = new Map(HIGHLIGHT_COLORS.map((c) => [c.id, c.label]));
  const ordered = [...highlights].sort((a, b) => a.createdAt - b.createdAt);

  for (const item of ordered) {
    const colorName = colorLabels.get(item.color) ?? item.color;
    lines.push(`## ${item.chapterTitle}`);
    lines.push(`*Color: ${colorName} · ${formatDateTime(item.createdAt)}*`);
    lines.push('');
    lines.push(`> ${item.text.replace(/\n+/g, '\n> ')}`);
    lines.push('');
    if (item.note.trim()) {
      lines.push(`**Nota:** ${item.note.trim()}`);
      lines.push('');
    }
    lines.push('---');
    lines.push('');
  }

  return lines.join('\n');
}

export function formatNotesAsObsidian(
  book: Pick<BookRecord, 'title' | 'author'>,
  highlights: HighlightRecord[],
): string {
  const escYaml = (v: string) => `"${v.replace(/"/g, '\\"')}"`;
  const exportedDate = new Date().toISOString().slice(0, 10);

  const lines: string[] = [
    '---',
    `title: ${escYaml(book.title)}`,
    `author: ${escYaml(book.author)}`,
    `exported: ${exportedDate}`,
    'tags:',
    '  - lectura',
    '  - folio',
    '---',
    '',
    `# ${book.title}`,
    `> *${book.author}*`,
    '',
  ];

  if (highlights.length === 0) {
    lines.push('_No hay resaltados ni notas guardadas para este libro._');
    return lines.join('\n');
  }

  const colorLabels = new Map(HIGHLIGHT_COLORS.map((c) => [c.id, c.label]));
  const ordered = [...highlights].sort((a, b) => a.createdAt - b.createdAt);

  for (const item of ordered) {
    const colorName = colorLabels.get(item.color) ?? item.color;
    const tag = colorName.toLowerCase();
    lines.push(`> [!quote] ${item.chapterTitle} (#${tag})`);
    for (const qLine of item.text.split('\n')) {
      lines.push(`> ${qLine}`);
    }
    lines.push('');
    if (item.note.trim()) {
      lines.push('> [!note] Nota personal');
      for (const nLine of item.note.trim().split('\n')) {
        lines.push(`> ${nLine}`);
      }
      lines.push('');
    }
  }

  return lines.join('\n');
}

function escapeCsvCell(value: string): string {
  const escaped = value.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function formatNotesAsAnkiCsv(
  book: Pick<BookRecord, 'title' | 'author'>,
  highlights: HighlightRecord[],
): string {
  const lines: string[] = ['Frente,Reverso,Etiquetas'];
  const bookTag = getSafeFileBase(book.title);
  const colorLabels = new Map(HIGHLIGHT_COLORS.map((c) => [c.id, c.label]));
  const ordered = [...highlights].sort((a, b) => a.createdAt - b.createdAt);

  for (const item of ordered) {
    const front = `${item.text}\n\n(${book.title} — ${item.chapterTitle})`;
    const back = item.note.trim()
      ? item.note.trim()
      : `${book.author} · ${item.chapterTitle}`;
    const colorTag = (colorLabels.get(item.color) ?? item.color).toLowerCase();
    const tags = `folio ${bookTag} ${colorTag}`;

    lines.push(
      [
        escapeCsvCell(front),
        escapeCsvCell(back),
        escapeCsvCell(tags),
      ].join(','),
    );
  }

  return lines.join('\n');
}

export function downloadNotesMarkdown(
  book: Pick<BookRecord, 'title' | 'author'>,
  highlights: HighlightRecord[],
): void {
  triggerTextDownload(
    formatNotesAsMarkdown(book, highlights),
    `${getSafeFileBase(book.title)}-notas.md`,
    'text/markdown;charset=utf-8',
  );
}

export function downloadNotesObsidian(
  book: Pick<BookRecord, 'title' | 'author'>,
  highlights: HighlightRecord[],
): void {
  triggerTextDownload(
    formatNotesAsObsidian(book, highlights),
    `${getSafeFileBase(book.title)}-obsidian.md`,
    'text/markdown;charset=utf-8',
  );
}

export function downloadNotesAnkiCsv(
  book: Pick<BookRecord, 'title' | 'author'>,
  highlights: HighlightRecord[],
): void {
  const csvWithBom = `\uFEFF${formatNotesAsAnkiCsv(book, highlights)}`;
  triggerTextDownload(
    csvWithBom,
    `${getSafeFileBase(book.title)}-anki.csv`,
    'text/csv;charset=utf-8',
  );
}
