import type { Collection, Difficulty, GeoItem, LngLat, ModeDef, ModeType, Subcategory } from '../types';
import type { Grade } from '../srs/scheduler';
import type { Rng } from '../lib/random';

export interface ChoiceOption {
  id: string;
  label: string;
  /** Elemento cuya silueta se dibuja como opción. */
  silhouetteOf?: string;
  itemId?: string;
}

export type QuestionBody =
  | { kind: 'choice'; options: ChoiceOption[]; correctId: string; display: 'text' | 'silhouette' }
  | { kind: 'text'; accepted: string[]; canonical: string; rivals: string[]; hint?: string }
  | { kind: 'map-feature'; targetIds: string[]; lineId?: string }
  | { kind: 'map-point'; target: LngLat; tolerance: { perfect: number; ok: number } }
  | { kind: 'map-multi'; targetIds: string[] }
  | { kind: 'match'; left: { id: string; label: string }[]; right: ChoiceOption[]; pairs: Record<string, string> }
  | { kind: 'order'; items: { id: string; label: string; value: number; display: string }[]; ascending: boolean; criterion: string };

export interface Question {
  id: string;
  mode: ModeType;
  skill: string;
  collectionId: string;
  /** Elementos cuyo progreso se actualiza con esta pregunta. */
  itemIds: string[];
  prompt: string;
  subprompt?: string;
  /** Elemento resaltado en el mapa (modo reconocimiento). */
  focusItemId?: string;
  /** Elemento cuya silueta se muestra como enunciado. */
  silhouetteOf?: string;
  /** Si la pregunta se responde sobre el mapa. */
  usesMap: boolean;
  /** Elemento cuya ubicación real se muestra al corregir. */
  revealItemId?: string;
  /** Elementos extra que se muestran al corregir (vecinos, opciones…). */
  revealItemIds?: string[];
  body: QuestionBody;
  explanation: string;
  facts: string[];
  isRetry?: boolean;
}

export interface Outcome {
  correct: boolean;
  /** 0-1: 1 respuesta exacta; menor si fue aproximada o con errores leves. */
  quality: number;
  perItem?: Record<string, boolean>;
  given?: string;
  clickPoint?: LngLat;
  distanceKm?: number;
  chosenFeatureId?: string;
  feedback?: string;
}

export interface AnsweredQuestion {
  question: Question;
  outcome: Outcome;
  ms: number;
  grades: Record<string, Grade>;
}

export interface GenContext {
  sub: Subcategory;
  mode: ModeDef;
  collection: Collection;
  /** Elementos que entran en juego (tras filtros y nivel). */
  pool: GeoItem[];
  /** Todos los elementos de la colección (para distractores si el conjunto es pequeño). */
  all: GeoItem[];
  difficulty: Difficulty;
  names: Record<string, [string, string]>;
  rng: Rng;
  /** Elementos con geometría disponible en la capa (para siluetas y localización). */
  hasShape: (item: GeoItem) => boolean;
}
