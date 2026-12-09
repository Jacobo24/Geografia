// Siluetas con proyección acimutal equivalente centrada en cada territorio: se conservan
// la forma y las proporciones, sin la distorsión de Mercator.
import { useEffect, useState } from 'react';
import { geoAzimuthalEqualArea, geoPath } from 'd3-geo';
import type { Feature, Geometry } from 'geojson';
import { loadLayer } from '../data/loader';
import { centroidOf, mainBody, rewindForD3 } from '../lib/geo';

const cache = new Map<string, string>();

export async function silhouettePath(layer: string, shape: string, size: number, pad = 8): Promise<string | null> {
  const key = `${layer}|${shape}|${size}|${pad}`;
  if (cache.has(key)) return cache.get(key)!;
  const fc = await loadLayer(layer);
  const f = fc.features.find((x) => x.properties.id === shape);
  if (!f) return null;
  const geometry = rewindForD3(mainBody(f.geometry as Geometry));
  const feature: Feature = { type: 'Feature', geometry, properties: {} };
  const [lon, lat] = centroidOf(geometry);
  const projection = geoAzimuthalEqualArea()
    .rotate([-lon, -lat])
    .fitExtent(
      [
        [pad, pad],
        [size - pad, size - pad],
      ],
      feature,
    );
  const d = geoPath(projection)(feature);
  if (d) cache.set(key, d);
  return d;
}

export function Silhouette({
  layer,
  shape,
  size = 200,
  className,
  title,
}: {
  layer: string;
  shape: string;
  size?: number;
  className?: string;
  title?: string;
}) {
  const [d, setD] = useState<string | null>(() => cache.get(`${layer}|${shape}|${size}|8`) ?? null);
  useEffect(() => {
    let cancelled = false;
    silhouettePath(layer, shape, size).then((p) => {
      if (!cancelled) setD(p);
    });
    return () => {
      cancelled = true;
    };
  }, [layer, shape, size]);
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className={className} role="img" aria-label={title ?? 'Silueta'}>
      {d ? <path d={d} fill="currentColor" fillRule="evenodd" stroke="currentColor" strokeWidth={0.6} strokeLinejoin="round" /> : null}
    </svg>
  );
}
