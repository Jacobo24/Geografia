// Colección de prueba con datos ficticios pero coherentes (no se usan en la aplicación).
import type { Collection, GeoItem, Subcategory, Tier } from '../src/types';

const raw: [string, string, string, number, number, Tier, [number, number], string[]][] = [
  ['ESP', 'España', 'Madrid', 49_000_000, 506_000, 1, [-3.7, 40.4], ['PRT', 'FRA', 'AND']],
  ['PRT', 'Portugal', 'Lisboa', 10_400_000, 92_000, 1, [-9.1, 38.7], ['ESP']],
  ['FRA', 'Francia', 'París', 68_000_000, 551_000, 1, [2.35, 48.85], ['ESP', 'AND', 'ITA', 'DEU', 'BEL']],
  ['AND', 'Andorra', 'Andorra la Vieja', 80_000, 468, 3, [1.52, 42.5], ['ESP', 'FRA']],
  ['ITA', 'Italia', 'Roma', 59_000_000, 301_000, 1, [12.5, 41.9], ['FRA']],
  ['DEU', 'Alemania', 'Berlín', 84_000_000, 357_000, 1, [13.4, 52.5], ['FRA', 'BEL']],
  ['BEL', 'Bélgica', 'Bruselas', 11_800_000, 30_500, 2, [4.35, 50.85], ['FRA', 'DEU']],
  ['AUT', 'Austria', 'Viena', 9_100_000, 83_900, 2, [16.37, 48.2], []],
  ['AUS', 'Australia', 'Canberra', 26_600_000, 7_692_000, 1, [149.1, -35.3], []],
  ['MAR', 'Marruecos', 'Rabat', 37_000_000, 446_000, 2, [-6.8, 34.0], []],
];

export function fixture(): { collection: Collection; sub: Subcategory; items: GeoItem[] } {
  const items: GeoItem[] = raw.map(([code, name, capital, population, area, tier, point, neighbors]) => ({
    id: `pais:${code}`,
    name,
    tier,
    continent: code === 'AUS' ? 'oceania' : code === 'MAR' ? 'africa' : 'europa',
    region: code === 'AUS' ? 'Australia y Nueva Zelanda' : code === 'MAR' ? 'África del Norte' : 'Europa',
    point,
    bbox: [point[0] - 1, point[1] - 1, point[0] + 1, point[1] + 1],
    shape: code,
    data: { capital, population, populationYear: 2025, populationSource: 'prueba', area, neighbors: neighbors.map((n) => `pais:${n}`) },
  }));
  const collection: Collection = {
    id: 'prueba',
    title: 'Países de prueba',
    noun: 'país',
    gender: 'm',
    geometry: 'polygon',
    layer: 'capa-prueba',
    view: [-20, 30, 30, 60],
    fields: [
      { key: 'capital', label: 'Capital', type: 'text' },
      { key: 'population', label: 'Población', type: 'number', unit: 'hab.', yearKey: 'populationYear', sourceKey: 'populationSource' },
      { key: 'area', label: 'Superficie', type: 'number', unit: 'km²' },
    ],
    sources: [],
    items,
  };
  const sub: Subcategory = {
    id: 'capitales',
    title: 'Capitales',
    description: '',
    collection: 'prueba',
    skill: 'prueba-capital',
    questions: [
      { id: 'capital', ask: 'capital', prompt: '¿Cuál es la capital de {name}?' },
      { id: 'pais', ask: 'name', prompt: '¿De qué país es capital {capital}?' },
    ],
    modes: [{ type: 'quiz' }],
  };
  return { collection, sub, items };
}

export const names: Record<string, [string, string]> = Object.fromEntries(raw.map(([code, name]) => [`pais:${code}`, [name, 'prueba'] as [string, string]]));
