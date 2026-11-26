import { describe, expect, it } from 'vitest';
import { formatProgressLabel, formatRelativeDate } from '../formatters';
import { translate, TRANSLATIONS } from '../i18n';

describe('i18n', () => {
  it('mantiene las mismas claves completas y no vacías en es, en y pt', () => {
    const esKeys = Object.keys(TRANSLATIONS.es).sort();
    const enKeys = Object.keys(TRANSLATIONS.en).sort();
    const ptKeys = Object.keys(TRANSLATIONS.pt).sort();

    expect(enKeys).toEqual(esKeys);
    expect(ptKeys).toEqual(esKeys);

    for (const lang of ['es', 'en', 'pt'] as const) {
      for (const key of esKeys) {
        const val = TRANSLATIONS[lang][key as keyof typeof TRANSLATIONS.es];
        expect(typeof val).toBe('string');
        expect(val.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('interpola variables correctamente según el idioma elegido', () => {
    expect(translate('es', 'cloud.downloadPendingBtn', { count: 4 })).toBe(
      'Descargar pendientes (4)',
    );
    expect(translate('en', 'cloud.downloadPendingBtn', { count: 4 })).toBe(
      'Download pending (4)',
    );
    expect(translate('pt', 'cloud.downloadPendingBtn', { count: 4 })).toBe(
      'Baixar pendentes (4)',
    );
  });

  it('formatea fechas y etiquetas de progreso según idioma', () => {
    expect(formatRelativeDate(null, 'es')).toBe('Sin abrir');
    expect(formatRelativeDate(null, 'en')).toBe('Unopened');
    expect(formatRelativeDate(null, 'pt')).toBe('Não aberto');

    expect(formatProgressLabel(0, 'en')).toBe('New');
    expect(formatProgressLabel(1, 'pt')).toBe('Lido');
  });
});
