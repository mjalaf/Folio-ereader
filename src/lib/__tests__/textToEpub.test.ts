import ePub from 'epubjs';
import { describe, expect, it } from 'vitest';
import { convertTextOrMarkdownToEpub } from '../textToEpub';

describe('convertTextOrMarkdownToEpub', () => {
  it('convierte Markdown en un EPUB 3 válido navegable por epubjs', async () => {
    const md = `# Capítulo Uno\n\nTexto con **negrita** y *cursiva*.\n\n> Una cita clásica.\n\n## Capítulo Dos\n\n- Elemento uno\n- Elemento dos\n`;
    const result = await convertTextOrMarkdownToEpub(md, 'ensayo.md', 'md');

    expect(result.title).toBe('Capítulo Uno');
    expect(result.wordCount).toBeGreaterThan(10);

    const book = ePub();
    try {
      await book.open(result.buffer.slice(0), 'binary');
      await book.ready;
      const nav = await book.loaded.navigation;
      expect(nav.toc.length).toBe(2);
      expect(nav.toc[0].label.trim()).toBe('Capítulo Uno');
      expect(nav.toc[1].label.trim()).toBe('Capítulo Dos');
    } finally {
      book.destroy();
    }
  });

  it('convierte texto plano con capítulos detectados en EPUB válido', async () => {
    const txt = `Capítulo I\n\nPrimer párrafo del relato.\n\nCapítulo II\n\nSegundo párrafo del relato.`;
    const result = await convertTextOrMarkdownToEpub(txt, 'relato.txt', 'txt');

    const book = ePub();
    try {
      await book.open(result.buffer.slice(0), 'binary');
      await book.ready;
      const nav = await book.loaded.navigation;
      expect(nav.toc.length).toBe(2);
      expect(nav.toc[1].label.trim()).toBe('Capítulo II');
    } finally {
      book.destroy();
    }
  });
});
