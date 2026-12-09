// Colores del mapa en modo claro y oscuro (carta náutica de día y de noche).
export interface MapPalette {
  sea: string;
  graticule: string;
  land: string;
  landInactive: string;
  border: string;
  themeFill: string;
  themeLine: string;
  water: string;
  focus: string;
  ok: string;
  bad: string;
  selected: string;
  label: string;
  labelHalo: string;
  point: string;
  pointStroke: string;
  mastery: [string, string, string, string, string];
}

export const LIGHT: MapPalette = {
  sea: '#cfe5ef',
  graticule: '#b7d3e1',
  land: '#efe4c3',
  landInactive: '#e3dcc8',
  border: '#a99b78',
  themeFill: '#e7d8ad',
  themeLine: '#8f7f59',
  water: '#2f7fb8',
  focus: '#a3166f',
  ok: '#23805f',
  bad: '#c43c32',
  selected: '#d9861f',
  label: '#12324a',
  labelHalo: 'rgba(244,248,249,0.92)',
  point: '#12324a',
  pointStroke: '#f4f8f9',
  mastery: ['#efe4c3', '#d877ac', '#bd4a8f', '#951464', '#560c3e'],
};

export const DARK: MapPalette = {
  sea: '#0f2a3c',
  graticule: '#173a52',
  land: '#2a3439',
  landInactive: '#232b30',
  border: '#56656f',
  themeFill: '#38434a',
  themeLine: '#7d8d97',
  water: '#5fb0e6',
  focus: '#ea7cc0',
  ok: '#4cc497',
  bad: '#f0776c',
  selected: '#e8a548',
  label: '#e2edf2',
  labelHalo: 'rgba(11,26,38,0.9)',
  point: '#e2edf2',
  pointStroke: '#0b1a26',
  mastery: ['#2a3439', '#9a3d79', '#bb5394', '#db77b2', '#f6acd8'],
};

/** Estados visuales de una geometría (se guardan como feature-state «st»). */
export const ST = {
  normal: 0,
  focus: 1,
  correct: 2,
  wrong: 3,
  selected: 4,
  reveal: 5,
  dim: 6,
} as const;
export type StCode = (typeof ST)[keyof typeof ST];
