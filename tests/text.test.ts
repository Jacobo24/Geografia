import { describe, expect, it } from 'vitest';
import { core, editDistance, joinEs, matchAnswer, normalize } from '../src/lib/text';

describe('normalización', () => {
  it('quita tildes, mayúsculas y signos', () => {
    expect(normalize('  Bogotá, D.C. ')).toBe('bogota dc');
    expect(normalize('Nur-Sultán')).toBe('nur sultan');
    // La eñe también se simplifica: «Coruna» se acepta como «Coruña».
    expect(normalize('A Coruña')).toBe('a coruna');
  });

  it('obtiene la forma nuclear sin artículos ni palabras genéricas', () => {
    expect(core('el río Nilo')).toBe('nilo');
    expect(core('Mar Mediterráneo')).toBe('mediterraneo');
    expect(core('La Haya')).toBe('haya');
    expect(core('Ría de Arousa')).toBe('arousa');
  });
});

describe('distancia de edición', () => {
  it('cuenta inserciones, borrados, sustituciones y trasposiciones', () => {
    expect(editDistance('lisboa', 'lisboa')).toBe(0);
    expect(editDistance('lisboa', 'lisbo')).toBe(1);
    expect(editDistance('lisboa', 'lsiboa')).toBe(1);
    expect(editDistance('kiev', 'kyiv')).toBe(2);
  });
});

describe('corrección tolerante de respuestas escritas', () => {
  it('acepta tildes, mayúsculas y artículos', () => {
    expect(matchAnswer('bogota', ['Bogotá']).correct).toBe(true);
    expect(matchAnswer('BOGOTÁ', ['Bogotá']).quality).toBe(1);
    expect(matchAnswer('rio nilo', ['Nilo']).correct).toBe(true);
    expect(matchAnswer('el Amazonas', ['Amazonas']).correct).toBe(true);
  });

  it('acepta errores leves según la longitud y baja la calidad', () => {
    const r = matchAnswer('Kuala Lumpu', ['Kuala Lumpur']);
    expect(r.correct).toBe(true);
    expect(r.quality).toBeLessThan(1);
    expect(matchAnswer('Uagadugu', ['Uagadugú']).correct).toBe(true);
  });

  it('no acepta respuestas demasiado distintas ni vacías', () => {
    expect(matchAnswer('Madrid', ['Lisboa']).correct).toBe(false);
    expect(matchAnswer('', ['Lisboa']).correct).toBe(false);
    expect(matchAnswer('Roma', ['Riga']).correct).toBe(false);
  });

  it('acepta variantes válidas (alias)', () => {
    expect(matchAnswer('Huang He', ['Amarillo', 'Huang He']).correct).toBe(true);
  });

  it('detecta la confusión con otro elemento parecido del conjunto', () => {
    const r = matchAnswer('Austria', ['Australia'], ['Austria', 'Alemania']);
    expect(r.correct).toBe(false);
    expect(r.confusedWith).toBe('Austria');
  });

  it('no inventa confusiones con rivales lejanos', () => {
    const r = matchAnswer('Francia', ['Bagdad'], ['Abuya', 'Ammán']);
    expect(r.correct).toBe(false);
    expect(r.confusedWith).toBeUndefined();
  });
});

describe('utilidades de texto', () => {
  it('une listas en español', () => {
    expect(joinEs(['a'])).toBe('a');
    expect(joinEs(['a', 'b', 'c'])).toBe('a, b y c');
  });
});
