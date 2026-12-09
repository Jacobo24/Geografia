// Formato de números y valores para la interfaz (es-ES).
import type { DataValue, FieldDef, GeoItem } from '../types';

export const CONTINENT_NAMES: Record<string, string> = {
  africa: 'África',
  america: 'América',
  asia: 'Asia',
  europa: 'Europa',
  oceania: 'Oceanía',
  antartida: 'Antártida',
};

const nf = new Intl.NumberFormat('es-ES');
const nf1 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });

export function formatNumber(n: number): string {
  return Math.abs(n) >= 100 ? nf.format(Math.round(n)) : nf1.format(n);
}

/** «48,8 millones», «1250 millones», «9,1 mil» para leer magnitudes de un vistazo. */
export function formatCompact(n: number, unit?: string): string {
  const abs = Math.abs(n);
  let text: string;
  if (abs >= 1e9) text = `${nf1.format(n / 1e9)} mil millones`;
  else if (abs >= 1e6) text = `${nf1.format(n / 1e6)} millones`;
  else if (abs >= 1e4) text = `${nf.format(Math.round(n / 1e3))} mil`;
  else text = formatNumber(n);
  return unit ? `${text} ${unit}` : text;
}

export function formatValue(value: DataValue | undefined, field: FieldDef, item?: GeoItem): string {
  if (value === null || value === undefined || value === '') return '—';
  if (field.type === 'number' && typeof value === 'number') {
    const unit = field.unit ? ` ${field.unit}` : '';
    const prefix = field.approx ? '≈ ' : '';
    return `${prefix}${formatNumber(value)}${unit}`;
  }
  if (field.type === 'year') return String(value);
  if (field.type === 'bool') return value ? 'Sí' : 'No';
  if (field.type === 'continent') return CONTINENT_NAMES[String(value)] ?? String(value);
  if (Array.isArray(value)) return value.join(', ');
  void item;
  return String(value);
}

/** Lee un campo: primero en item.data y, si no, en el propio elemento (continent, region…). */
export function fieldValue(item: GeoItem, key: string): DataValue | undefined {
  if (key === 'name') return item.name;
  if (key in item.data) return item.data[key];
  const top = (item as unknown as Record<string, unknown>)[key];
  return top as DataValue | undefined;
}

/** Texto de un campo para enunciados y opciones. */
export function fieldText(item: GeoItem, key: string, names?: Record<string, [string, string]>): string | null {
  const v = fieldValue(item, key);
  if (v === null || v === undefined || v === '') return null;
  if (key === 'continent') return CONTINENT_NAMES[String(v)] ?? String(v);
  if (Array.isArray(v)) {
    const parts = v.map((x) => (names && typeof x === 'string' && names[x] ? names[x][0] : String(x)));
    return parts.length ? parts.join(', ') : null;
  }
  if (typeof v === 'number') return formatNumber(v);
  if (typeof v === 'boolean') return v ? 'Sí' : 'No';
  return String(v);
}

export function plural(n: number, one: string, many: string): string {
  return `${formatNumber(n)} ${n === 1 ? one : many}`;
}

export function formatDuration(ms: number): string {
  const min = Math.round(ms / 60000);
  if (min < 1) return 'menos de 1 min';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Duración corta como reloj: «4:07» o «1:02:15». */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

export function formatPercent(x: number): string {
  return `${Math.round(x * 100)} %`;
}
