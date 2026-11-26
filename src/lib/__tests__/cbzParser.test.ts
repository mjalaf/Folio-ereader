import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  isSupportedComicImage,
  loadCbzEntries,
  naturalSortCompare,
  parseCbzMetadata,
} from '../cbzParser';

describe('cbzParser', () => {
  it('ordena páginas numéricamente de forma natural y filtra basura macOS', () => {
    const names = ['p10.jpg', '__MACOSX/._p1.jpg', 'p2.jpg', '._hidden.png', 'p1.jpg'];
    const filtered = names.filter(isSupportedComicImage).sort(naturalSortCompare);

    expect(filtered).toEqual(['p1.jpg', 'p2.jpg', 'p10.jpg']);
  });

  it('extrae metadatos, cuenta páginas y carga blobs ordenados de un CBZ', async () => {
    const zip = new JSZip();
    const fakeImg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
    zip.file('02.jpg', fakeImg);
    zip.file('10.png', fakeImg);
    zip.file('01.jpg', fakeImg);
    zip.file('__MACOSX/._01.jpg', fakeImg);

    const buffer = await zip.generateAsync({ type: 'arraybuffer' });
    const meta = await parseCbzMetadata(buffer, 'Mi-Comic.cbz');

    expect(meta.title).toBe('Mi-Comic');
    expect(meta.pageCount).toBe(3);

    const pages = await loadCbzEntries(buffer);
    expect(pages.map((p) => p.name)).toEqual(['01.jpg', '02.jpg', '10.png']);
  });
});
