import { describe, expect, it } from 'vitest';
import { selectBestVoice, splitIntoSentences } from '../ttsEngine';

describe('splitIntoSentences', () => {
  it('divide párrafos en oraciones respetando abreviaturas en español', () => {
    const text =
      'El Sr. Quijana habló con el Dr. Pérez sobre pág. 12 del libro. ¡Qué aventura tan singular! ¿No lo crees?';
    const parts = splitIntoSentences(text);

    expect(parts).toEqual([
      'El Sr. Quijana habló con el Dr. Pérez sobre pág. 12 del libro.',
      '¡Qué aventura tan singular!',
      '¿No lo crees?',
    ]);
  });

  it('fragmenta oraciones muy largas por debajo de 220 caracteres', () => {
    const longClause =
      'En un lugar de la Mancha de cuyo nombre no quiero acordarme vivía un hidalgo de lanza en astillero, adarga antigua, rocín flaco y galgo corredor, que dedicaba todas sus horas libres a leer historias caballerescas hasta perder por completo el sueño, la razón y el sosiego cotidiano.';
    const parts = splitIntoSentences(longClause);

    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) {
      expect(part.length).toBeLessThanOrEqual(220);
    }
    expect(parts.join(' ')).toContain('rocín flaco');
    expect(parts.join(' ')).toContain('sosiego cotidiano.');
  });

  it('devuelve lista vacía para entradas vacías o solo espacios', () => {
    expect(splitIntoSentences('   \n\t  ')).toEqual([]);
  });
});

describe('selectBestVoice', () => {
  const makeVoice = (
    voiceURI: string,
    lang: string,
    localService = false,
    isDefault = false,
  ): SpeechSynthesisVoice =>
    ({
      voiceURI,
      name: voiceURI,
      lang,
      localService,
      default: isDefault,
    }) as SpeechSynthesisVoice;

  it('prioriza la voz preferida guardada cuando existe', () => {
    const voices = [
      makeVoice('en-us', 'en-US', true, true),
      makeVoice('es-es', 'es-ES', true, false),
    ];

    const selected = selectBestVoice(voices, 'es-es', 'en');
    expect(selected?.voiceURI).toBe('es-es');
  });

  it('elige el idioma del libro cuando no hay preferencia guardada', () => {
    const voices = [
      makeVoice('en-us', 'en-US', true, true),
      makeVoice('es-mx', 'es-MX', false, false),
      makeVoice('es-es', 'es-ES', true, false),
    ];

    const selected = selectBestVoice(voices, null, 'es-AR');
    expect(selected?.voiceURI).toBe('es-es');
  });

  it('usa español por defecto si el libro no especifica idioma', () => {
    const voices = [
      makeVoice('fr-fr', 'fr-FR', true, true),
      makeVoice('es-es', 'es-ES', false, false),
    ];

    const selected = selectBestVoice(voices, null);
    expect(selected?.voiceURI).toBe('es-es');
  });
});
