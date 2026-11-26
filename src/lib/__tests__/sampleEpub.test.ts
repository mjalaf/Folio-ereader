import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { createSampleEpubBuffer } from '../sampleEpub';

describe('createSampleEpubBuffer', () => {
  it('genera un archivo EPUB válido con estructura OPF, NAV y capítulos', async () => {
    const sample = await createSampleEpubBuffer();

    expect(sample.name).toBe('Don-Quijote-Muestra.epub');
    expect(sample.isSample).toBe(true);
    expect(sample.buffer.byteLength).toBeGreaterThan(2000);

    const zip = await JSZip.loadAsync(sample.buffer);
    const mimetype = await zip.file('mimetype')?.async('string');
    const container = await zip.file('META-INF/container.xml')?.async('string');
    const opf = await zip.file('OEBPS/content.opf')?.async('string');
    const nav = await zip.file('OEBPS/nav.xhtml')?.async('string');
    const ch4 = await zip.file('OEBPS/ch04.xhtml')?.async('string');

    expect(mimetype).toBe('application/epub+zip');
    expect(container).toContain('OEBPS/content.opf');
    expect(opf).toContain('Don Quijote de la Mancha');
    expect(opf).toContain('Miguel de Cervantes Saavedra');
    expect(nav).toContain('ch01.xhtml');
    expect(nav).toContain('ch04.xhtml');
    expect(ch4).toContain('molinos de viento');
    expect(zip.file('OEBPS/cover.svg')).toBeTruthy();
  });
});
