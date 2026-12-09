// Gráficos sencillos en SVG: columnas (actividad diaria) y línea (evolución del acierto).
// Siguen las pautas de marcas finas, rejilla tenue, una sola escala, tooltip al pasar o
// enfocar y una tabla equivalente.
import { useEffect, useRef, useState, type ReactNode } from 'react';

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

function niceMax(v: number): number {
  if (v <= 5) return 5;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

export interface Datum {
  key: string;
  label: string;
  value: number;
  /** Texto del tooltip y de la tabla (además del valor). */
  detail?: string;
}

function Tooltip({ x, width, children }: { x: number; width: number; children: ReactNode }) {
  const w = 168;
  const left = Math.min(Math.max(0, x - w / 2), Math.max(0, width - w));
  return (
    <div className="pointer-events-none absolute top-0 z-10 rounded-[10px] border border-rule bg-paper px-2.5 py-1.5 text-[0.8rem] shadow-[var(--shadow-lift)]" style={{ left, width: w }}>
      {children}
    </div>
  );
}

export function ColumnChart({ data, height = 170, valueLabel, format = (n) => String(n) }: { data: Datum[]; height?: number; valueLabel: string; format?: (n: number) => string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const padL = 34;
  const padB = 22;
  const padT = 44;
  const plotW = Math.max(0, width - padL - 4);
  const plotH = height - padB - padT;
  const max = niceMax(Math.max(1, ...data.map((d) => d.value)));
  const band = data.length ? plotW / data.length : 0;
  const barW = Math.min(24, Math.max(2, band - 2));
  const ticks = [0, max / 2, max];
  const y = (v: number) => padT + plotH - (v / max) * plotH;
  const labelIdx = new Set([0, Math.floor((data.length - 1) / 2), data.length - 1]);

  return (
    <div ref={ref} className="relative">
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={`${valueLabel}: gráfico de columnas`}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={padL} x2={width - 4} y1={y(t)} y2={y(t)} stroke="var(--color-rule)" strokeWidth="1" />
              <text x={padL - 6} y={y(t)} textAnchor="end" dominantBaseline="middle" fontSize="11" fill="var(--color-ink-soft)" style={{ fontVariantNumeric: 'tabular-nums' }}>
                {format(t)}
              </text>
            </g>
          ))}
          {data.map((d, i) => {
            const x = padL + i * band + (band - barW) / 2;
            const h = Math.max(0, y(0) - y(d.value));
            const r = Math.min(4, h, barW / 2);
            return (
              <g key={d.key}>
                {h > 0 && (
                  <path
                    d={`M${x},${y(0)} V${y(0) - h + r} Q${x},${y(0) - h} ${x + r},${y(0) - h} H${x + barW - r} Q${x + barW},${y(0) - h} ${x + barW},${y(0) - h + r} V${y(0)} Z`}
                    fill="var(--color-series)"
                    opacity={hover === null || hover === i ? 1 : 0.55}
                  />
                )}
                <rect
                  x={padL + i * band}
                  y={padT - 8}
                  width={band}
                  height={plotH + 8}
                  fill="transparent"
                  tabIndex={0}
                  aria-label={`${d.label}: ${format(d.value)} ${valueLabel}${d.detail ? `, ${d.detail}` : ''}`}
                  onPointerEnter={() => setHover(i)}
                  onPointerLeave={() => setHover(null)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                />
                {labelIdx.has(i) && (
                  <text x={padL + i * band + band / 2} y={height - 6} textAnchor={i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle'} fontSize="11" fill="var(--color-ink-soft)">
                    {d.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      )}
      {hover !== null && data[hover] && (
        <Tooltip x={padL + hover * band + band / 2} width={width}>
          <strong className="block text-[0.95rem]">
            {format(data[hover].value)} {valueLabel}
          </strong>
          <span className="text-ink-soft">
            {data[hover].label}
            {data[hover].detail ? `, ${data[hover].detail}` : ''}
          </span>
        </Tooltip>
      )}
    </div>
  );
}

export function LineChart({ data, height = 170, valueLabel, format = (n) => `${Math.round(n)} %`, max = 100 }: { data: Datum[]; height?: number; valueLabel: string; format?: (n: number) => string; max?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const padL = 40;
  const padR = 10;
  const padB = 22;
  const padT = 44;
  const plotW = Math.max(0, width - padL - padR);
  const plotH = height - padB - padT;
  const x = (i: number) => padL + (data.length <= 1 ? plotW / 2 : (i / (data.length - 1)) * plotW);
  const y = (v: number) => padT + plotH - (v / max) * plotH;
  const path = data.map((d, i) => `${i ? 'L' : 'M'}${x(i)},${y(d.value)}`).join(' ');
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
    const px = e.clientX - r.left;
    let best = 0;
    data.forEach((_, i) => {
      if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
    });
    setHover(best);
  };
  const last = data.length - 1;
  return (
    <div ref={ref} className="relative">
      {width > 0 && data.length > 0 && (
        <svg width={width} height={height} onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label={`${valueLabel}: gráfico de línea`}>
          {[0, 50, 100].map((t) => (
            <g key={t}>
              <line x1={padL} x2={width - padR} y1={y((t / 100) * max)} y2={y((t / 100) * max)} stroke="var(--color-rule)" strokeWidth="1" />
              <text x={padL - 6} y={y((t / 100) * max)} textAnchor="end" dominantBaseline="middle" fontSize="11" fill="var(--color-ink-soft)">
                {format((t / 100) * max)}
              </text>
            </g>
          ))}
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={padT - 6} y2={padT + plotH} stroke="var(--color-ink-faint)" strokeWidth="1" />}
          <path d={path} fill="none" stroke="var(--color-series)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          {data.map((d, i) => (
            <circle key={d.key} cx={x(i)} cy={y(d.value)} r={i === last || i === hover ? 4.5 : 0} fill="var(--color-series)" stroke="var(--color-paper)" strokeWidth="2" />
          ))}
          <text x={x(last)} y={y(data[last].value) - 10} textAnchor="end" fontSize="12" fontWeight="600" fill="var(--color-ink)">
            {format(data[last].value)}
          </text>
          {[0, last].map((i) => (
            <text key={i} x={x(i)} y={height - 6} textAnchor={i === 0 ? 'start' : 'end'} fontSize="11" fill="var(--color-ink-soft)">
              {data[i].label}
            </text>
          ))}
        </svg>
      )}
      {hover !== null && data[hover] && (
        <Tooltip x={x(hover)} width={width}>
          <strong className="block text-[0.95rem]">{format(data[hover].value)}</strong>
          <span className="text-ink-soft">
            {data[hover].label}
            {data[hover].detail ? `, ${data[hover].detail}` : ''}
          </span>
        </Tooltip>
      )}
    </div>
  );
}

export function DataTable({ data, valueLabel, format = (n) => String(n) }: { data: Datum[]; valueLabel: string; format?: (n: number) => string }) {
  return (
    <details className="mt-1 text-[0.85rem]">
      <summary className="cursor-pointer text-ink-soft">Ver como tabla</summary>
      <table className="mt-2 w-full border-collapse">
        <thead>
          <tr className="border-b border-rule text-left text-ink-soft">
            <th className="py-1 font-medium">Periodo</th>
            <th className="py-1 text-right font-medium">{valueLabel}</th>
            <th className="py-1 pl-3 text-right font-medium">Detalle</th>
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.key} className="border-b border-rule/60">
              <td className="py-1">{d.label}</td>
              <td className="py-1 text-right tabular-nums">{format(d.value)}</td>
              <td className="py-1 pl-3 text-right text-ink-soft">{d.detail ?? ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
