import { describe, expect, it } from 'vitest';
import {
  formatNotesAsAnkiCsv,
  formatNotesAsMarkdown,
  formatNotesAsObsidian,
} from '../exportNotes';
import type { HighlightRecord } from '../../types/epub';

describe('formatNotesAsMarkdown', () => {
  it('formatea libro vacío con mensaje descriptivo', () => {
    const md = formatNotesAsMarkdown(
      { title: 'Libro de prueba', author: 'Autora' },
      [],
    );

    expect(md).toContain('# Notas y resaltados — Libro de prueba');
    expect(md).toContain('**Autor:** Autora');
    expect(md).toContain('No hay resaltados ni notas guardadas');
  });

  it('exporta resaltados ordenados cronológicamente con citas y notas', () => {
    const highlights: HighlightRecord[] = [
      {
        id: 'h2',
        bookId: 'b1',
        cfiRange: 'epubcfi(/6/4!/4/2,/1:0,/1:10)',
        text: 'Segunda cita importante.',
        note: 'Recordar este pasaje.',
        color: 'blue',
        chapterTitle: 'Capítulo II',
        createdAt: 2000,
        updatedAt: 2000,
      },
      {
        id: 'h1',
        bookId: 'b1',
        cfiRange: 'epubcfi(/6/2!/4/2,/1:0,/1:10)',
        text: 'Primera cita destacada.',
        note: '',
        color: 'yellow',
        chapterTitle: 'Capítulo I',
        createdAt: 1000,
        updatedAt: 1000,
      },
    ];

    const md = formatNotesAsMarkdown(
      { title: 'Don Quijote', author: 'Miguel de Cervantes' },
      highlights,
    );

    const firstIdx = md.indexOf('Primera cita destacada.');
    const secondIdx = md.indexOf('Segunda cita importante.');

    expect(firstIdx).toBeGreaterThan(-1);
    expect(secondIdx).toBeGreaterThan(firstIdx);
    expect(md).toContain('## Capítulo I');
    expect(md).toContain('Color: Amarillo');
    expect(md).toContain('## Capítulo II');
    expect(md).toContain('Color: Azul');
    expect(md).toContain('> Primera cita destacada.');
    expect(md).toContain('**Nota:** Recordar este pasaje.');
  });

  it('exporta notas en formato Obsidian con frontmatter y callouts', () => {
    const highlights: HighlightRecord[] = [
      {
        id: 'h1',
        bookId: 'b1',
        cfiRange: 'epubcfi(/6/2!/4/2)',
        text: 'Cita de prueba',
        note: 'Mi reflexión',
        color: 'green',
        chapterTitle: 'Capítulo I',
        createdAt: 1000,
        updatedAt: 1000,
      },
    ];

    const out = formatNotesAsObsidian(
      { title: 'Quijote', author: 'Cervantes' },
      highlights,
    );

    expect(out).toContain('title: "Quijote"');
    expect(out).toContain('> [!quote] Capítulo I (#verde)');
    expect(out).toContain('> [!note] Nota personal');
    expect(out).toContain('> Mi reflexión');
  });

  it('exporta tarjetas Anki CSV escapando comillas correctamente', () => {
    const highlights: HighlightRecord[] = [
      {
        id: 'h1',
        bookId: 'b1',
        cfiRange: 'epubcfi(/6/2!/4/2)',
        text: 'Dijo "hola" al mundo',
        note: 'Nota breve',
        color: 'pink',
        chapterTitle: 'Cap 1',
        createdAt: 1000,
        updatedAt: 1000,
      },
    ];

    const csv = formatNotesAsAnkiCsv(
      { title: 'Libro Demo', author: 'Autor' },
      highlights,
    );

    expect(csv.startsWith('Frente,Reverso,Etiquetas')).toBe(true);
    expect(csv).toContain('Dijo ""hola"" al mundo');
    expect(csv).toContain('"Nota breve"');
    expect(csv).toContain('"folio libro-demo rosa"');
  });
});
