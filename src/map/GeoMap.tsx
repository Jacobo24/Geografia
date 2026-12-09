// Mapa interactivo (MapLibre GL) que funciona sin conexión: no usa teselas, solo las capas
// GeoJSON/TopoJSON de la aplicación. Admite polígonos, líneas y puntos, estados visuales por
// elemento (resaltado, acierto, fallo…), colores de dominio y marcas de corrección.
import { useEffect, useMemo, useRef, useState } from 'react';
import { addProtocol, LngLat as MLLngLat, Map as MLMap, NavigationControl, setWorkerUrl, type ExpressionSpecification, type GeoJSONSource, type StyleSpecification } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import type { FeatureCollection, Point, LineString, Geometry } from 'geojson';
import type { BBox, Collection, GeoItem, LngLat } from '../types';
import { loadLayer } from '../data/loader';
import { DARK, LIGHT, ST, type MapPalette, type StCode } from './palette';
import { useSettings } from '../state/settings';

export interface MapPick {
  lngLat: LngLat;
  /** Elementos de la colección bajo el dedo (más cercano primero). */
  itemIds: string[];
  /** Geometrías tocadas (ids de la capa). */
  shapeIds: string[];
}

export interface GeoMapProps {
  collection?: Collection;
  items?: GeoItem[];
  states?: Record<string, StCode>;
  /** Estados por geometría (id de la capa; «line:id» para la capa de líneas). */
  shapeStates?: Record<string, StCode>;
  mastery?: Record<string, number>;
  labels?: boolean;
  marks?: { click?: LngLat; target?: LngLat };
  fit?: { bbox: BBox; key: string; maxZoom?: number; padding?: number };
  interactive?: boolean;
  onPick?: (pick: MapPick) => void;
  accent?: string;
  className?: string;
  /** Muestra el mapa de países de fondo (por defecto, sí). */
  showBase?: boolean;
}

// MapLibre 6 carga su worker desde un fichero aparte: se publica como recurso de Vite.
setWorkerUrl(workerUrl);

// Tipografías del mapa. Por defecto, ficheros .pbf; para alojamientos que no sirven .pbf, se
// pueden publicar como JSON con el binario en base64 (compilando con VITE_GLYPHS_AS_JSON=1).
const FONTS_URL = new URL(`${import.meta.env.BASE_URL}fonts/`, location.href).href;
const GLYPHS_AS_JSON = import.meta.env.VITE_GLYPHS_AS_JSON === '1';
if (GLYPHS_AS_JSON) {
  addProtocol('glyphjson', async (params) => {
    const path = decodeURIComponent(params.url.replace('glyphjson://', ''));
    const res = await fetch(`${FONTS_URL}${path}.json`);
    if (!res.ok) throw new Error(`Glifos no disponibles: ${path}`);
    const bin = atob((await res.json()) as string);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { data: bytes.buffer };
  });
}

const ADMIN_LAYERS = new Set(['mundo-paises', 'mundo-continentes', 'eeuu-estados', 'espana-ccaa', 'espana-provincias', 'espana-municipios', 'espana-islas', 'galicia-provincias', 'galicia-comarcas', 'galicia-concellos']);
const HYDRO = /rios|mares|golfos|estrechos|lagos|rias|cascadas/;
const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };

function graticule(step = 15): FeatureCollection<LineString> {
  const features: FeatureCollection<LineString>['features'] = [];
  for (let lon = -180; lon <= 180; lon += step) {
    features.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: Array.from({ length: 33 }, (_, i) => [lon, -80 + i * 5]) } });
  }
  for (let lat = -75; lat <= 75; lat += step) {
    features.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: Array.from({ length: 73 }, (_, i) => [-180 + i * 5, lat]) } });
  }
  return { type: 'FeatureCollection', features };
}

const st = (n: number): ExpressionSpecification => ['==', ['coalesce', ['feature-state', 'st'], 0], n];

function fillColor(p: MapPalette, admin: boolean, accent: string): ExpressionSpecification {
  return [
    'case',
    st(ST.focus),
    p.focus,
    st(ST.correct),
    p.ok,
    st(ST.reveal),
    p.ok,
    st(ST.wrong),
    p.bad,
    st(ST.selected),
    p.selected,
    ['>=', ['coalesce', ['feature-state', 'm'], -1], 0],
    ['match', ['coalesce', ['feature-state', 'm'], 0], 0, p.mastery[0], 1, p.mastery[1], 2, p.mastery[2], 3, p.mastery[3], p.mastery[4]],
    ['==', ['coalesce', ['get', 'g'], 1], 0],
    p.landInactive,
    st(ST.dim),
    p.landInactive,
    admin ? p.land : accent,
  ];
}

function buildStyle(p: MapPalette): StyleSpecification {
  return {
    version: 8,
    // URL absoluta (MapLibre la usa desde sus workers), válida también con base relativa.
    glyphs: GLYPHS_AS_JSON ? 'glyphjson://{fontstack}/{range}' : `${FONTS_URL}{fontstack}/{range}.pbf`,
    sources: {
      graticule: { type: 'geojson', data: graticule() },
      base: { type: 'geojson', data: EMPTY, promoteId: 'id' },
      theme: { type: 'geojson', data: EMPTY, promoteId: 'id' },
      themeLine: { type: 'geojson', data: EMPTY, promoteId: 'id' },
      hits: { type: 'geojson', data: EMPTY, promoteId: 'id' },
      points: { type: 'geojson', data: EMPTY, promoteId: 'id' },
      labels: { type: 'geojson', data: EMPTY },
      marks: { type: 'geojson', data: EMPTY },
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': p.sea } },
      { id: 'graticule', type: 'line', source: 'graticule', paint: { 'line-color': p.graticule, 'line-width': 0.6 } },
      { id: 'base-fill', type: 'fill', source: 'base', paint: { 'fill-color': p.land } },
      { id: 'base-line', type: 'line', source: 'base', paint: { 'line-color': p.border, 'line-width': 0.5 } },
      { id: 'theme-fill', type: 'fill', source: 'theme', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': p.land } },
      { id: 'theme-outline', type: 'line', source: 'theme', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'line-color': p.border, 'line-width': 0.7 } },
      {
        id: 'theme-lines',
        type: 'line',
        source: 'theme',
        filter: ['==', ['geometry-type'], 'LineString'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': p.water, 'line-width': 1.6 },
      },
      {
        id: 'theme-line2',
        type: 'line',
        source: 'themeLine',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': p.water, 'line-width': 2 },
      },
      {
        id: 'hits',
        type: 'circle',
        source: 'hits',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], -1, 2.5, 2, 4.5, 4, 8],
          'circle-color': p.land,
          'circle-stroke-color': p.border,
          'circle-stroke-width': 0.8,
          'circle-opacity': ['interpolate', ['linear'], ['zoom'], 5, 1, 6.5, 0],
          'circle-stroke-opacity': ['interpolate', ['linear'], ['zoom'], 5, 1, 6.5, 0],
        },
      },
      { id: 'points', type: 'circle', source: 'points', paint: { 'circle-radius': 5, 'circle-color': p.point, 'circle-stroke-color': p.pointStroke, 'circle-stroke-width': 1.5 } },
      { id: 'marks-line', type: 'line', source: 'marks', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': p.focus, 'line-width': 2, 'line-dasharray': [2, 1.5] } },
      {
        id: 'marks-points',
        type: 'circle',
        source: 'marks',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-radius': 8,
          'circle-color': ['match', ['get', 'kind'], 'target', p.ok, p.focus],
          'circle-stroke-color': p.pointStroke,
          'circle-stroke-width': 2.5,
        },
      },
      {
        id: 'labels',
        type: 'symbol',
        source: 'labels',
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['match', ['get', 'hydro'], 1, ['literal', ['Noto Sans Italic']], ['literal', ['Noto Sans Medium']]],
          'text-size': ['interpolate', ['linear'], ['zoom'], 1, 10, 5, 13, 8, 15],
          'text-max-width': 8,
          'text-variable-anchor': ['center', 'top', 'bottom'],
          'text-radial-offset': 0.6,
          'text-optional': true,
          'symbol-sort-key': ['get', 'rank'],
        },
        paint: { 'text-color': p.label, 'text-halo-color': p.labelHalo, 'text-halo-width': 1.6 },
      },
    ],
  };
}

function applyPalette(map: MLMap, p: MapPalette, admin: boolean, accent: string) {
  map.setPaintProperty('bg', 'background-color', p.sea);
  map.setPaintProperty('graticule', 'line-color', p.graticule);
  map.setPaintProperty('base-fill', 'fill-color', p.land);
  map.setPaintProperty('base-line', 'line-color', p.border);
  map.setPaintProperty('theme-fill', 'fill-color', fillColor(p, admin, accent));
  map.setPaintProperty(
    'theme-fill',
    'fill-opacity',
    admin
      ? 1
      : ([
          'case',
          st(ST.dim),
          0.1,
          ['>', ['coalesce', ['feature-state', 'st'], 0], 0],
          0.9,
          ['>=', ['coalesce', ['feature-state', 'm'], -1], 0],
          0.85,
          0.35,
        ] as ExpressionSpecification),
  );
  map.setPaintProperty('theme-outline', 'line-color', [
    'case',
    st(ST.focus),
    p.focus,
    st(ST.correct),
    p.ok,
    st(ST.reveal),
    p.ok,
    st(ST.wrong),
    p.bad,
    admin ? p.border : accent,
  ]);
  const active: ExpressionSpecification = ['all', ['>', ['coalesce', ['feature-state', 'st'], 0], 0], ['!=', ['coalesce', ['feature-state', 'st'], 0], ST.dim]];
  map.setPaintProperty('theme-outline', 'line-width', ['case', active, 2.2, admin ? 0.7 : 0.9]);
  const lineColor: ExpressionSpecification = ['case', st(ST.focus), p.focus, st(ST.correct), p.ok, st(ST.reveal), p.ok, st(ST.wrong), p.bad, p.water];
  const lineWidth: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 1, ['case', active, 4, 1.4], 6, ['case', active, 7, 2.6]];
  for (const id of ['theme-lines', 'theme-line2']) {
    map.setPaintProperty(id, 'line-color', lineColor);
    map.setPaintProperty(id, 'line-width', lineWidth);
    map.setPaintProperty(id, 'line-opacity', ['case', st(ST.dim), 0.3, 1]);
  }
  const pointColor: ExpressionSpecification = ['case', st(ST.focus), p.focus, st(ST.correct), p.ok, st(ST.reveal), p.ok, st(ST.wrong), p.bad, st(ST.selected), p.selected, st(ST.dim), p.landInactive, p.point];
  map.setPaintProperty('points', 'circle-color', pointColor);
  map.setPaintProperty('points', 'circle-radius', ['case', ['>', ['coalesce', ['feature-state', 'st'], 0], 0], 9, ['match', ['get', 'tier'], 1, 6, 5]]);
  map.setPaintProperty('points', 'circle-stroke-color', p.pointStroke);
  map.setPaintProperty('hits', 'circle-color', fillColor(p, true, accent));
  map.setPaintProperty('hits', 'circle-stroke-color', p.border);
  map.setPaintProperty('marks-line', 'line-color', p.focus);
  map.setPaintProperty('marks-points', 'circle-color', ['match', ['get', 'kind'], 'target', p.ok, p.focus]);
  map.setPaintProperty('marks-points', 'circle-stroke-color', p.pointStroke);
  map.setPaintProperty('labels', 'text-color', p.label);
  map.setPaintProperty('labels', 'text-halo-color', p.labelHalo);
}

function shapeList(item: GeoItem): string[] {
  if (!item.shape) return [];
  return Array.isArray(item.shape) ? item.shape : [item.shape];
}

export function GeoMap({
  collection,
  items,
  states,
  shapeStates,
  mastery,
  labels = false,
  marks,
  fit,
  interactive = true,
  onPick,
  accent,
  className,
  showBase = true,
}: GeoMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const [ready, setReady] = useState(false);
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const projection = useSettings((s) => s.projection);
  const projectionRef = useRef(projection);
  projectionRef.current = projection;
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  const interactiveRef = useRef(interactive);
  interactiveRef.current = interactive;
  const prevStates = useRef<{ source: string; id: string }[]>([]);
  const shapeIndexRef = useRef<Map<string, string[]>>(new Map());
  const prevMastery = useRef<{ source: string; id: string }[]>([]);

  const shownItems = useMemo(() => items ?? collection?.items ?? [], [items, collection]);
  const admin = Boolean(collection?.layer && ADMIN_LAYERS.has(collection.layer));
  const palette = dark ? DARK : LIGHT;
  const accentColor = accent ?? palette.themeFill;

  // Índice geometría → elementos (una geometría puede pertenecer a varios elementos).
  const shapeIndex = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const it of collection?.items ?? []) {
      for (const s of shapeList(it)) m.set(s, [...(m.get(s) ?? []), it.id]);
      if (it.line) m.set(`line:${it.line}`, [...(m.get(`line:${it.line}`) ?? []), it.id]);
    }
    return m;
  }, [collection]);
  shapeIndexRef.current = shapeIndex;

  // Seguimiento del tema claro/oscuro.
  useEffect(() => {
    const obs = new MutationObserver(() => setDark(document.documentElement.classList.contains('dark')));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  // Creación del mapa.
  useEffect(() => {
    if (!containerRef.current) return;
    const map = new MLMap({
      container: containerRef.current,
      style: buildStyle(document.documentElement.classList.contains('dark') ? DARK : LIGHT),
      bounds: [
        [-170, -58],
        [190, 78],
      ],
      // Permite alejar hasta ver el mundo entero también en pantallas verticales.
      transformConstrain: (lngLat, zoom) => ({
        center: new MLLngLat(Math.max(-180, Math.min(180, lngLat.lng)), Math.max(-78, Math.min(82, lngLat.lat))),
        zoom: Math.max(-0.8, zoom),
      }),
      attributionControl: { compact: true, customAttribution: 'Natural Earth · IGN' },
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      renderWorldCopies: false,
      minZoom: -0.8,
      maxZoom: 13,
      fadeDuration: 0,
    });
    map.touchZoomRotate.disableRotation();
    map.addControl(new NavigationControl({ showCompass: false }), 'bottom-right');
    map.on('load', () => setReady(true));
    // Toque o clic: se detecta con eventos de puntero para que funcione igual con ratón,
    // dedo o lápiz (en algunos móviles MapLibre no emite «click» tras un toque).
    const pickAt = (x: number, y: number) => {
      if (!interactiveRef.current || !onPickRef.current) return;
      const has = (l: string) => Boolean(map.getLayer(l));
      // Polígonos y círculos de territorios pequeños: lo que está exactamente bajo el dedo.
      const exact = map.queryRenderedFeatures([x, y], { layers: ['hits', 'theme-fill'].filter(has) });
      // Líneas y puntos: con un margen para que sea fácil acertar con el dedo.
      const r = 12;
      const near = map.queryRenderedFeatures(
        [
          [x - r, y - r],
          [x + r, y + r],
        ],
        { layers: ['theme-lines', 'theme-line2', 'points'].filter(has) },
      );
      // Orden de preferencia: territorios diminutos, líneas (finas, se tocan a propósito) y polígonos.
      const shapeIds: string[] = [];
      for (const f of exact.filter((f) => f.layer.id === 'hits')) shapeIds.push(String(f.properties?.id));
      for (const f of near) {
        if (f.layer.id === 'theme-lines') shapeIds.push(String(f.properties?.id));
        if (f.layer.id === 'theme-line2') shapeIds.push(`line:${f.properties?.id}`);
      }
      for (const f of exact.filter((f) => f.layer.id === 'theme-fill')) if (f.properties?.g !== 0) shapeIds.push(String(f.properties?.id));
      const dist = (f: (typeof near)[number]) => {
        if (f.geometry.type !== 'Point') return Infinity;
        const p = map.project(f.geometry.coordinates as [number, number]);
        return Math.hypot(p.x - x, p.y - y);
      };
      const pointIds = near
        .filter((f) => f.layer.id === 'points')
        .sort((a, b) => dist(a) - dist(b))
        .map((f) => String(f.properties?.id));
      const uniqueShapes = [...new Set(shapeIds.filter((v) => v && v !== 'undefined'))];
      const fromShapes = uniqueShapes.flatMap((sid) => shapeIndexRef.current.get(sid) ?? []);
      const ll = map.unproject([x, y]);
      onPickRef.current({ lngLat: [ll.lng, ll.lat], itemIds: [...new Set([...pointIds, ...fromShapes])], shapeIds: uniqueShapes });
    };
    const surface = map.getCanvasContainer();
    let down: { x: number; y: number; t: number; id: number } | null = null;
    let pointers = 0;
    const onDown = (e: PointerEvent) => {
      pointers++;
      down = pointers === 1 && e.isPrimary ? { x: e.clientX, y: e.clientY, t: Date.now(), id: e.pointerId } : null;
    };
    const onUp = (e: PointerEvent) => {
      pointers = Math.max(0, pointers - 1);
      const d = down;
      down = null;
      if (!d || d.id !== e.pointerId || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const moved = Math.hypot(e.clientX - d.x, e.clientY - d.y);
      if (moved > 10 || Date.now() - d.t > 800) return;
      const rect = surface.getBoundingClientRect();
      pickAt(e.clientX - rect.left, e.clientY - rect.top);
    };
    const onCancel = () => {
      pointers = Math.max(0, pointers - 1);
      down = null;
    };
    surface.addEventListener('pointerdown', onDown);
    surface.addEventListener('pointerup', onUp);
    surface.addEventListener('pointercancel', onCancel);
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(containerRef.current);
    mapRef.current = map;
    return () => {
      ro.disconnect();
      surface.removeEventListener('pointerdown', onDown);
      surface.removeEventListener('pointerup', onUp);
      surface.removeEventListener('pointercancel', onCancel);
      map.remove();
      mapRef.current = null;
      setReady(false);
    };
  }, []);

  // Proyección (plano o globo).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    map.setProjection({ type: projection === 'globo' ? 'globe' : 'mercator' });
  }, [projection, ready]);

  // Colores.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    applyPalette(map, palette, admin, accentColor);
  }, [ready, palette, admin, accentColor]);

  // Capa de fondo (países del mundo).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    let cancelled = false;
    const hideBase = !showBase || collection?.layer === 'mundo-paises';
    map.setLayoutProperty('base-fill', 'visibility', hideBase ? 'none' : 'visible');
    map.setLayoutProperty('base-line', 'visibility', hideBase ? 'none' : 'visible');
    if (!hideBase) {
      loadLayer('mundo-paises').then((fc) => {
        if (!cancelled) (map.getSource('base') as GeoJSONSource).setData(fc);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [ready, showBase, collection?.layer]);

  // Capa temática de la colección y puntos.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    let cancelled = false;
    const themeSrc = map.getSource('theme') as GeoJSONSource;
    const lineSrc = map.getSource('themeLine') as GeoJSONSource;
    const pointSrc = map.getSource('points') as GeoJSONSource;
    const hitSrc = map.getSource('hits') as GeoJSONSource;
    themeSrc.setData(EMPTY);
    lineSrc.setData(EMPTY);
    hitSrc.setData(EMPTY);
    if (collection?.layer) {
      loadLayer(collection.layer).then((fc) => {
        if (cancelled) return;
        themeSrc.setData(fc);
        if (collection.geometry === 'polygon') {
          // Círculos táctiles para territorios diminutos (microestados, islas pequeñas).
          const small: FeatureCollection<Point> = { type: 'FeatureCollection', features: [] };
          for (const it of collection.items) {
            const b = it.bbox;
            if (!b || !it.point || typeof it.shape !== 'string') continue;
            const span = Math.max(b[2] - b[0], b[3] - b[1]);
            const tiny = collection.layer === 'mundo-paises' ? span < 0.9 : collection.layer?.startsWith('mundo') ? span < 0.6 : false;
            if (tiny) small.features.push({ type: 'Feature', properties: { id: it.shape }, geometry: { type: 'Point', coordinates: it.point } });
          }
          hitSrc.setData(small);
        }
      });
    }
    if (collection?.lineLayer) {
      loadLayer(collection.lineLayer).then((fc) => {
        if (!cancelled) lineSrc.setData(fc);
      });
    }
    const pts: FeatureCollection<Point> = { type: 'FeatureCollection', features: [] };
    if (collection?.geometry === 'point') {
      for (const it of shownItems) {
        if (it.point) pts.features.push({ type: 'Feature', properties: { id: it.id, tier: it.tier, name: it.name }, geometry: { type: 'Point', coordinates: it.point } });
      }
    }
    pointSrc.setData(pts);
    return () => {
      cancelled = true;
    };
  }, [ready, collection, shownItems]);

  // Etiquetas.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const src = map.getSource('labels') as GeoJSONSource;
    if (!labels) {
      src.setData(EMPTY);
      return;
    }
    const hydro = collection ? (HYDRO.test(collection.id) ? 1 : 0) : 0;
    src.setData({
      type: 'FeatureCollection',
      features: shownItems
        .filter((it) => it.point)
        .map((it) => ({ type: 'Feature', properties: { name: it.name, hydro, rank: it.tier }, geometry: { type: 'Point', coordinates: it.point! } as Geometry })),
    });
  }, [ready, labels, shownItems, collection]);

  // Estados visuales por elemento.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    for (const f of prevStates.current) map.removeFeatureState(f, 'st');
    const applied: { source: string; id: string }[] = [];
    const byId = new Map((collection?.items ?? []).map((i) => [i.id, i]));
    for (const [shapeId, code] of Object.entries(shapeStates ?? {})) {
      const t = shapeId.startsWith('line:') ? [{ source: 'themeLine', id: shapeId.slice(5) }] : [{ source: 'theme', id: shapeId }, { source: 'hits', id: shapeId }];
      for (const x of t) {
        map.setFeatureState(x, { st: code });
        applied.push(x);
      }
    }
    for (const [itemId, code] of Object.entries(states ?? {})) {
      const it = byId.get(itemId);
      if (!it) continue;
      const targets: { source: string; id: string }[] = [];
      if (collection?.geometry === 'point') targets.push({ source: 'points', id: it.id });
      for (const s of shapeList(it)) targets.push({ source: 'theme', id: s }, { source: 'hits', id: s });
      if (it.line) targets.push({ source: 'themeLine', id: it.line });
      if (collection?.geometry === 'line' && typeof it.shape === 'string') targets.push({ source: 'theme', id: it.shape });
      for (const t of targets) {
        map.setFeatureState(t, { st: code });
        applied.push(t);
      }
    }
    prevStates.current = applied;
  }, [ready, states, shapeStates, collection]);

  // Colores de dominio.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    for (const f of prevMastery.current) map.removeFeatureState(f, 'm');
    const applied: { source: string; id: string }[] = [];
    if (mastery) {
      const byId = new Map((collection?.items ?? []).map((i) => [i.id, i]));
      for (const [itemId, level] of Object.entries(mastery)) {
        const it = byId.get(itemId);
        if (!it) continue;
        for (const s of shapeList(it)) {
          for (const source of ['theme', 'hits']) {
            map.setFeatureState({ source, id: s }, { m: level });
            applied.push({ source, id: s });
          }
        }
      }
    }
    prevMastery.current = applied;
  }, [ready, mastery, collection]);

  // Marcas de corrección (dónde tocaste y dónde estaba).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const features: FeatureCollection['features'] = [];
    if (marks?.click) features.push({ type: 'Feature', properties: { kind: 'click' }, geometry: { type: 'Point', coordinates: marks.click } });
    if (marks?.target) features.push({ type: 'Feature', properties: { kind: 'target' }, geometry: { type: 'Point', coordinates: marks.target } });
    if (marks?.click && marks?.target) {
      features.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [marks.click, marks.target] } });
    }
    (map.getSource('marks') as GeoJSONSource).setData({ type: 'FeatureCollection', features });
  }, [ready, marks]);

  // Encuadre.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !fit) return;
    const [w, s, e, n] = fit.bbox;
    map.resize();
    const c = map.getContainer();
    const pad = fit.padding ?? Math.round(Math.min(c.clientWidth, c.clientHeight) * 0.05) + 4;
    const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 900;
    if (projectionRef.current === 'globo' && e - w > 120) {
      // En el globo, una vista mundial es el globo entero centrado en la zona.
      map.easeTo({ center: [(w + e) / 2, Math.max(-40, Math.min(50, (s + n) / 2))], zoom: Math.log2((0.45 * Math.min(c.clientWidth, c.clientHeight)) / 81.5), duration });
      return;
    }
    map.fitBounds(
      [
        [Math.max(-180, w), Math.max(-75, s)],
        [Math.min(190, e), Math.min(80, n)],
      ],
      { padding: pad, maxZoom: fit.maxZoom ?? 8, duration },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, fit?.key]);

  return (
    <div
      ref={containerRef}
      className={className ?? 'h-full w-full'}
      style={{ background: projection === 'globo' ? 'var(--color-paper-2)' : palette.sea }}
      role="application"
      aria-label="Mapa interactivo"
    />
  );
}

export { shapeList };
export type { StCode };
