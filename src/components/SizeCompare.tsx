// Comparador de tamaños reales. Cada silueta se proyecta con una proyección acimutal
// equivalente de Lambert centrada en su propio territorio y todas comparten la misma escala:
// las superficies dibujadas son proporcionales a las reales, sin la distorsión de Mercator.
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { geoAzimuthalEqualArea, geoPath } from 'd3-geo';
import type { Feature, Geometry } from 'geojson';
import { loadLayer } from '../data/loader';
import { areaKm2, centroidOf, mainBody, rewindForD3 } from '../lib/geo';

export interface SizeShape {
  id: string;
  name: string;
  layer: string;
  shape: string;
  color: string;
  outline?: boolean;
}

interface Drawn extends SizeShape {
  d: string;
  /** Parte de la superficie de la geometría que se dibuja (si se omiten territorios lejanos). */
  share: number;
}

const SIZE = 600;

async function project(shapes: SizeShape[]): Promise<Drawn[]> {
  const features: { s: SizeShape; feature: Feature; share: number; center: [number, number] }[] = [];
  for (const s of shapes) {
    const fc = await loadLayer(s.layer);
    const f = fc.features.find((x) => x.properties.id === s.shape);
    if (!f) continue;
    const full = f.geometry as Geometry;
    const main = mainBody(full, 1.6);
    const share = areaKm2(main) / Math.max(areaKm2(full), 1);
    const geometry = rewindForD3(main);
    features.push({ s, feature: { type: 'Feature', geometry, properties: {} }, share, center: centroidOf(geometry) });
  }
  // Escala común: la del territorio más extenso, para que quepa.
  let maxExtent = 0;
  for (const x of features) {
    const p = geoAzimuthalEqualArea().rotate([-x.center[0], -x.center[1]]).scale(1).translate([0, 0]);
    const [[x0, y0], [x1, y1]] = geoPath(p).bounds(x.feature);
    maxExtent = Math.max(maxExtent, x1 - x0, y1 - y0);
  }
  const scale = (SIZE * 0.86) / Math.max(maxExtent, 1e-9);
  return features.map((x) => {
    const p = geoAzimuthalEqualArea()
      .rotate([-x.center[0], -x.center[1]])
      .scale(scale)
      .translate([SIZE / 2, SIZE / 2]);
    return { ...x.s, d: geoPath(p)(x.feature) ?? '', share: x.share };
  });
}

export function SizeCompare({ shapes, className }: { shapes: SizeShape[]; className?: string }) {
  const [drawn, setDrawn] = useState<Drawn[]>([]);
  const [offsets, setOffsets] = useState<Record<string, [number, number]>>({});
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; x: number; y: number; ox: number; oy: number } | null>(null);
  const key = shapes.map((s) => s.id).join('|');

  useEffect(() => {
    let cancelled = false;
    project(shapes).then((d) => {
      if (!cancelled) {
        setDrawn(d);
        setOffsets({});
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const toSvg = (e: RPointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * SIZE, ((e.clientY - r.top) / r.height) * SIZE];
  };
  const onDown = (id: string) => (e: RPointerEvent<SVGGElement>) => {
    const [x, y] = toSvg(e);
    const [ox, oy] = offsets[id] ?? [0, 0];
    drag.current = { id, x, y, ox, oy };
    (e.target as Element).setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: RPointerEvent<SVGSVGElement>) => {
    if (!drag.current) return;
    const [x, y] = toSvg(e);
    const d = drag.current;
    setOffsets((o) => ({ ...o, [d.id]: [d.ox + x - d.x, d.oy + y - d.y] }));
  };
  const onUp = () => {
    drag.current = null;
  };

  return (
    <div className={className}>
      <svg
        ref={svg}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className="h-auto w-full touch-none select-none"
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        role="img"
        aria-label={`Comparación de superficies a la misma escala: ${drawn.map((d) => d.name).join(', ')}`}
      >
        <defs>
          <pattern id="sc-grid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M40 0H0V40" fill="none" stroke="var(--color-rule)" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width={SIZE} height={SIZE} fill="url(#sc-grid)" />
        {drawn.map((s) => {
          const [dx, dy] = offsets[s.id] ?? [0, 0];
          return (
            <g key={s.id} transform={`translate(${dx} ${dy})`} onPointerDown={onDown(s.id)} className="cursor-grab active:cursor-grabbing">
              <path
                d={s.d}
                fill={s.outline ? 'var(--color-ink)' : s.color}
                fillOpacity={s.outline ? 0.08 : 0.32}
                stroke={s.outline ? 'var(--color-ink)' : s.color}
                strokeWidth={2}
                strokeDasharray={s.outline ? '6 4' : undefined}
                fillRule="evenodd"
                vectorEffect="non-scaling-stroke"
              />
            </g>
          );
        })}
      </svg>
      {drawn.some((d) => d.share < 0.97) && (
        <p className="mt-1 text-[0.8rem] text-ink-soft">
          Se dibuja el territorio principal:{' '}
          {drawn
            .filter((d) => d.share < 0.97)
            .map((d) => `${d.name} (${Math.round(d.share * 100)} % de su superficie)`)
            .join(', ')}
          .
        </p>
      )}
    </div>
  );
}
