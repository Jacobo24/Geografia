// Descripción de cada modalidad para la interfaz.
import type { ModeDef, ModeType } from '../types';

export interface ModeInfo {
  title: string;
  description: string;
  icon: string; // nombre de icono (lucide)
  /** Modalidad de estudio (sin puntuación) o de juego. */
  study?: boolean;
  /** Pantalla propia (no es una partida de preguntas). */
  tool?: boolean;
}

export const MODE_INFO: Record<ModeType, ModeInfo> = {
  learn: { title: 'Aprender', description: 'Fichas con los datos de cada elemento y su ubicación.', icon: 'BookOpen', study: true, tool: true },
  explore: { title: 'Explorar el mapa', description: 'Mapa libre, sin preguntas ni tiempo. Toca para ver la ficha.', icon: 'Map', study: true, tool: true },
  locate: { title: 'Localizar en el mapa', description: 'Te damos un nombre y lo señalas en el mapa.', icon: 'Crosshair' },
  identify: { title: 'Reconocer en el mapa', description: 'Resaltamos un elemento y dices cuál es.', icon: 'ScanSearch' },
  quiz: { title: 'Test', description: 'Preguntas con varias opciones parecidas.', icon: 'ListChecks' },
  write: { title: 'Escritura', description: 'Escribe la respuesta sin opciones. Se toleran tildes y pequeños errores.', icon: 'Keyboard' },
  match: { title: 'Asociación', description: 'Relaciona cada elemento con su pareja.', icon: 'Link2' },
  compare: { title: 'Comparación', description: 'Elige cuál tiene más de algo.', icon: 'Scale' },
  order: { title: 'Ordenación', description: 'Arrastra para ordenar de mayor a menor.', icon: 'ArrowDownUp' },
  range: { title: 'Intervalos', description: 'Elige el intervalo en el que está la cifra.', icon: 'Ruler' },
  silhouette: { title: 'Silueta', description: 'Reconoce el territorio por su forma.', icon: 'Shapes' },
  'silhouette-pick': { title: 'Elige la silueta', description: 'Te damos un nombre y eliges su forma.', icon: 'Grid2x2' },
  neighbors: { title: 'Vecinos', description: 'Qué países limitan con cada país.', icon: 'Network' },
  highest: { title: 'Techos', description: 'La montaña más alta de cada país o continente.', icon: 'Mountain' },
  size: { title: 'Tamaño real', description: 'Superpón siluetas a la misma escala para comparar superficies.', icon: 'Maximize2', study: true, tool: true },
};

export function modeTitle(mode: ModeDef): string {
  if (mode.title) return mode.title;
  const base = MODE_INFO[mode.type].title;
  if ((mode.type === 'compare' || mode.type === 'order') && mode.label) return `${base}: ${mode.label}`;
  return base;
}

export function modeKey(mode: ModeDef, index: number): string {
  return `${mode.type}-${index}`;
}

export const GAME_MODES: ModeType[] = ['locate', 'identify', 'quiz', 'write', 'match', 'compare', 'order', 'range', 'silhouette', 'silhouette-pick', 'neighbors', 'highest'];
