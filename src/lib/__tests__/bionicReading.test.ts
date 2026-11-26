import { describe, expect, it } from 'vitest';
import { applyBionicReading, removeBionicReading } from '../bionicReading';

describe('bionicReading', () => {
  it('aplica negrita de fijación respetando acentos y omitiendo bloques <code>', () => {
    const doc = document.implementation.createHTMLDocument('Test');
    doc.body.innerHTML =
      '<p>En un lugar de la Mancha.</p><pre><code>const x = 1;</code></pre>';

    applyBionicReading(doc);

    const p = doc.body.querySelector('p')!;
    const bolds = Array.from(p.querySelectorAll('b.folio-bionic')).map(
      (b) => b.textContent,
    );
    expect(bolds.length).toBeGreaterThan(0);
    expect(bolds).toContain('Man');
    expect(p.textContent).toBe('En un lugar de la Mancha.');

    const code = doc.body.querySelector('code')!;
    expect(code.querySelector('b.folio-bionic')).toBeNull();
    expect(code.textContent).toBe('const x = 1;');
  });

  it('revierte exactamente el DOM al estado original', () => {
    const doc = document.implementation.createHTMLDocument('Test');
    doc.body.innerHTML = '<p>Aventura de los molinos de viento.</p>';
    const originalHtml = doc.body.innerHTML;

    applyBionicReading(doc);
    expect(doc.body.querySelectorAll('[data-folio-bionic-wrap]').length).toBe(1);

    removeBionicReading(doc);
    expect(doc.body.querySelectorAll('[data-folio-bionic-wrap]').length).toBe(0);
    expect(doc.body.innerHTML).toBe(originalHtml);
  });
});
