// Azar reproducible en pruebas (se puede inyectar un generador).
export type Rng = () => number;

export const defaultRng: Rng = Math.random;

/** Generador determinista (mulberry32) para pruebas. */
export function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(arr: readonly T[], rng: Rng = defaultRng): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function pick<T>(arr: readonly T[], rng: Rng = defaultRng): T {
  return arr[Math.floor(rng() * arr.length)];
}

export function sample<T>(arr: readonly T[], n: number, rng: Rng = defaultRng): T[] {
  return shuffle(arr, rng).slice(0, n);
}

/** Muestreo ponderado sin reemplazo. */
export function weightedSample<T>(items: readonly T[], weight: (t: T) => number, n: number, rng: Rng = defaultRng): T[] {
  // Método de Efraimidis-Spirakis: clave = u^(1/w).
  return items
    .map((t) => ({ t, k: Math.pow(rng(), 1 / Math.max(weight(t), 1e-6)) }))
    .sort((a, b) => b.k - a.k)
    .slice(0, n)
    .map((x) => x.t);
}
