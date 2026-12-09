// Normalización de nombres y corrección tolerante de respuestas escritas.

const ARTICLES = new Set(['el', 'la', 'los', 'las', 'o', 'a', 'os', 'as', 'the', 'l', 'le', 'les']);
const GENERIC = new Set([
  'rio',
  'mar',
  'oceano',
  'lago',
  'golfo',
  'bahia',
  'estrecho',
  'canal',
  'cabo',
  'isla',
  'islas',
  'illa',
  'illas',
  'monte',
  'montes',
  'pico',
  'sierra',
  'serra',
  'cordillera',
  'desierto',
  'peninsula',
  'ria',
  'praia',
  'playa',
  'de',
  'del',
  'da',
  'do',
  'dos',
  'das',
  'y',
  'e',
]);

/** Minúsculas, sin tildes ni signos, espacios simples. */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’'`´.]/g, '')
    .replace(/[^a-z0-9ñç]+/g, ' ')
    .trim();
}

/** Forma «nuclear»: sin artículos iniciales ni palabras genéricas («el río Nilo» → «nilo»). */
export function core(text: string): string {
  const words = normalize(text).split(' ').filter(Boolean);
  while (words.length > 1 && ARTICLES.has(words[0])) words.shift();
  const meaningful = words.filter((w) => !GENERIC.has(w) && !ARTICLES.has(w));
  return (meaningful.length ? meaningful : words).join(' ');
}

/** Distancia de Damerau-Levenshtein (transposiciones de letras adyacentes incluidas). */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => {
    const row = new Array<number>(b.length + 1).fill(0);
    row[0] = i;
    return row;
  });
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

/** Errores tolerados según la longitud de la palabra. */
export function allowedErrors(length: number): number {
  if (length <= 3) return 0;
  if (length <= 6) return 1;
  if (length <= 11) return 2;
  return 3;
}

export interface MatchResult {
  correct: boolean;
  /** 1 = exacta (salvo tildes y mayúsculas); menor si se aceptó con errores. */
  quality: number;
  matched?: string;
  /** Si la respuesta corresponde a otra opción válida del conjunto (p. ej. «Austria» por «Australia»). */
  confusedWith?: string;
}

/**
 * Comprueba una respuesta escrita. `accepted` son las formas válidas; `rivals` son otros
 * nombres del mismo conjunto: si la respuesta se parece más a un rival, se da por errónea.
 */
export function matchAnswer(input: string, accepted: string[], rivals: string[] = []): MatchResult {
  const given = normalize(input);
  if (!given) return { correct: false, quality: 0 };
  const givenCore = core(input);
  let best = { dist: Infinity, target: '' };
  for (const a of accepted) {
    for (const [x, y] of [
      [given, normalize(a)],
      [givenCore, core(a)],
    ]) {
      if (!y) continue;
      const dist = editDistance(x, y);
      if (dist < best.dist) best = { dist, target: a };
    }
  }
  const acceptedCores = new Set(accepted.map(core));
  for (const r of rivals) {
    if (acceptedCores.has(core(r))) continue;
    const rd = Math.min(editDistance(given, normalize(r)), editDistance(givenCore, core(r)));
    // Solo cuenta como confusión si la respuesta valdría para el rival (p. ej. «Austria» por «Australia»).
    if (rd === 0 || (rd < best.dist && rd <= allowedErrors(core(r).length))) return { correct: false, quality: 0, confusedWith: r };
  }
  const len = core(best.target || accepted[0]).length;
  if (best.dist === 0) return { correct: true, quality: 1, matched: best.target };
  if (best.dist <= allowedErrors(len)) {
    return { correct: true, quality: Math.max(0.5, 1 - best.dist / Math.max(len, 1)), matched: best.target };
  }
  return { correct: false, quality: 0 };
}

export function capitalize(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/** Une una lista en español: «A, B y C». */
export function joinEs(list: string[], conj = 'y'): string {
  if (list.length <= 1) return list.join('');
  return `${list.slice(0, -1).join(', ')} ${conj} ${list[list.length - 1]}`;
}

/** Artículo «este/esta» según género. */
export const thisWord = (gender: 'm' | 'f') => (gender === 'f' ? 'esta' : 'este');
