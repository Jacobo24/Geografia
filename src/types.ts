// Modelo de datos compartido por toda la aplicación. Los datos se generan con
// scripts/build-data.mjs (ver docs/ARQUITECTURA.md).

export type GeometryKind = 'polygon' | 'point' | 'line';
export type LngLat = [number, number];
export type BBox = [number, number, number, number];
export type Tier = 1 | 2 | 3;
export type DataValue = string | number | boolean | null | string[] | number[];

export interface GeoItem {
  id: string;
  name: string;
  aliases?: string[];
  tier: Tier;
  continent?: string;
  continents?: string[];
  region?: string;
  countries?: string[];
  point?: LngLat;
  bbox?: BBox;
  /** Identificador (o identificadores) de la geometría en la capa de la colección. */
  shape?: string | string[];
  /** Identificador de la geometría en la capa de líneas (colecciones mixtas). */
  line?: string;
  data: Record<string, DataValue | undefined>;
  note?: string;
  facts?: string[];
  src?: string[];
}

export type FieldType = 'text' | 'number' | 'refs' | 'list' | 'bool' | 'continent' | 'countries' | 'year';

export interface FieldDef {
  key: string;
  label: string;
  type: FieldType;
  unit?: string;
  year?: number;
  yearKey?: string;
  sourceKey?: string;
  source?: string;
  noteKey?: string;
  note?: string;
  approx?: boolean;
}

export interface Collection {
  id: string;
  title: string;
  noun: string;
  gender: 'm' | 'f';
  geometry: GeometryKind;
  layer?: string;
  lineLayer?: string;
  view: BBox;
  insetCanarias?: boolean;
  locationNote?: string;
  fields: FieldDef[];
  sources: string[];
  items: GeoItem[];
}

export interface QuestionTemplate {
  id: string;
  ask: string;
  prompt: string;
  pickFromList?: string;
}

export type ModeType =
  | 'learn'
  | 'explore'
  | 'locate'
  | 'identify'
  | 'quiz'
  | 'write'
  | 'match'
  | 'compare'
  | 'order'
  | 'range'
  | 'silhouette'
  | 'silhouette-pick'
  | 'neighbors'
  | 'highest'
  | 'size';

export interface ModeDef {
  type: ModeType;
  title?: string;
  questions?: string[];
  left?: string;
  right?: string;
  field?: string;
  label?: string;
  reference?: string;
  buckets?: number[];
  sortBy?: string;
  ascending?: boolean;
}

export interface FilterDef {
  key: 'continents' | 'region';
  label: string;
}

export interface ItemFilter {
  field: string;
  in?: string[];
  equals?: DataValue;
  min?: number;
  max?: number;
  nonEmpty?: boolean;
}

export interface Subcategory {
  id: string;
  title: string;
  description: string;
  group?: string;
  collection: string;
  skill: string;
  filters?: FilterDef[];
  itemFilter?: ItemFilter;
  optionalItems?: { label: string; filter: ItemFilter };
  questions?: QuestionTemplate[];
  modes: ModeDef[];
  /** Nº de elementos del tema (lo calcula scripts/build-data.mjs). */
  count?: number;
}

export interface Category {
  id: string;
  title: string;
  emoji: string;
  color: string;
  description: string;
  subcategories: Subcategory[];
}

export interface Catalog {
  categories: Category[];
}

export interface SourceInfo {
  title: string;
  url?: string;
  license?: string;
  note?: string;
}

export interface Manifest {
  generatedAt: string;
  collections: Record<string, { title: string; count: number; bytes: number; layer: string | null }>;
  layers: Record<string, { bytes: number }>;
}

export type Difficulty = 'principiante' | 'intermedio' | 'avanzado';
