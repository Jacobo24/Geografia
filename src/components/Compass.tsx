// Rosa de los vientos de la pantalla de inicio. La aguja se asienta al abrir la aplicación:
// es el único movimiento que no responde a una acción del usuario.
export function Compass({ size = 120, heading = 0, className }: { size?: number; heading?: number; className?: string }) {
  const ticks = Array.from({ length: 32 }, (_, i) => i * 11.25);
  return (
    <svg viewBox="-60 -60 120 120" width={size} height={size} className={className} aria-hidden="true">
      <circle r="57" fill="none" stroke="var(--color-chart)" strokeWidth="1" />
      <circle r="52" fill="none" stroke="var(--color-chart)" strokeWidth="0.6" strokeOpacity="0.6" />
      {ticks.map((a) => (
        <line
          key={a}
          x1="0"
          y1={-52}
          x2="0"
          y2={a % 90 === 0 ? -44 : a % 45 === 0 ? -46.5 : -49.5}
          stroke="var(--color-chart)"
          strokeWidth={a % 45 === 0 ? 1.2 : 0.6}
          transform={`rotate(${a})`}
        />
      ))}
      {[45, 135, 225, 315].map((a) => (
        <path key={a} d="M0 -30 L5 -5 L0 0 L-5 -5 Z" fill="var(--color-chart)" fillOpacity="0.28" transform={`rotate(${a})`} />
      ))}
      {[0, 90, 180, 270].map((a) => (
        <g key={a} transform={`rotate(${a})`}>
          <path d="M0 -40 L7 -7 L0 0 Z" fill="var(--color-chart)" fillOpacity={a === 0 ? 0.9 : 0.55} />
          <path d="M0 -40 L-7 -7 L0 0 Z" fill="var(--color-chart)" fillOpacity={a === 0 ? 0.45 : 0.18} />
        </g>
      ))}
      <g transform={`rotate(${heading})`}>
        <g className="needle-settle">
          <path d="M0 -36 L4 0 L0 3.5 L-4 0 Z" fill="var(--color-ink)" />
          <path d="M0 36 L4 0 L0 -3.5 L-4 0 Z" fill="var(--color-ink)" fillOpacity="0.3" />
          <circle r="3" fill="var(--color-paper)" stroke="var(--color-ink)" strokeWidth="1.4" />
        </g>
      </g>
    </svg>
  );
}
