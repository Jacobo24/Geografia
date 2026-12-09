// Piezas de interfaz reutilizables.
import { useEffect, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { Icon } from './Icon';
import { MASTERY_LABELS, type MasteryLevel } from '../srs/mastery';

export function TopBar({ title, subtitle, back, right, color }: { title: ReactNode; subtitle?: ReactNode; back?: string; right?: ReactNode; color?: string }) {
  return (
    <header className="safe-top sticky top-0 z-30 border-b border-rule bg-paper/92 backdrop-blur" style={color ? ({ '--cat': color } as CSSProperties) : undefined}>
      <div className="mx-auto flex h-14 max-w-5xl items-center gap-1 px-2 sm:px-4">
        {back !== undefined && (
          <Link to={back} aria-label="Volver" className="grid size-11 shrink-0 place-items-center rounded-full text-ink hover:bg-paper-2">
            <Icon name="ArrowLeft" size={22} />
          </Link>
        )}
        <div className="min-w-0 flex-1 px-1">
          <h1 className="truncate font-condensed text-[1.35rem] font-semibold leading-tight">{title}</h1>
          {subtitle && <div className="truncate text-[0.8rem] leading-tight text-ink-soft">{subtitle}</div>}
        </div>
        {right}
      </div>
      {color && <div className="h-[3px] bg-[var(--cat)]" />}
    </header>
  );
}

export function Page({ children, className, color }: { children: ReactNode; className?: string; color?: string }) {
  return (
    <main className={clsx('mx-auto w-full max-w-5xl px-4 pb-16 pt-4 sm:px-6', className)} style={color ? ({ '--cat': color } as CSSProperties) : undefined}>
      {children}
    </main>
  );
}

/** Barra de progreso con el aspecto de una escala gráfica de mapa. */
export function ScaleBar({ value, color, className, label }: { value: number; color?: string; className?: string; label?: string }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div
      className={clsx('relative h-2 overflow-hidden rounded-[2px]', className)}
      style={{ '--bar': color ?? 'var(--color-ink)' } as CSSProperties}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      aria-label={label}
    >
      <div className="absolute inset-0 bg-[var(--bar)] opacity-15" />
      <div
        className="absolute inset-0 transition-[clip-path] duration-700 ease-out"
        style={{
          clipPath: `inset(0 ${100 - pct}% 0 0)`,
          backgroundImage: 'repeating-linear-gradient(90deg, var(--bar) 0 10%, color-mix(in oklab, var(--bar) 62%, white) 10% 20%)',
        }}
      />
    </div>
  );
}

export const MASTERY_VARS = ['var(--color-m0)', 'var(--color-m1)', 'var(--color-m2)', 'var(--color-m3)', 'var(--color-m4)'];

/** Barra segmentada fina con el reparto de niveles de dominio (sin texto: las cifras van al lado). */
export function MasteryBar({ levels, className }: { levels: number[]; className?: string }) {
  const total = levels.reduce((a, b) => a + b, 0) || 1;
  const studied = levels.slice(1);
  const label = levels.map((n, i) => `${MASTERY_LABELS[i as MasteryLevel]}: ${n}`).join(', ');
  return (
    <div className={clsx('flex h-2 w-full gap-[2px] overflow-hidden rounded-full bg-[var(--color-m0)]', className)} role="img" aria-label={label} title={label}>
      {[...studied].reverse().map((n, idx) => {
        const lv = 4 - idx;
        if (!n) return null;
        return <div key={lv} className="h-full first:rounded-l-full" style={{ width: `${(n / total) * 100}%`, background: MASTERY_VARS[lv] }} />;
      })}
    </div>
  );
}

export function MasteryLegend({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <ul className={clsx('flex flex-wrap gap-x-4 gap-y-1 text-[0.8rem] text-ink-soft', className)} style={style}>
      {([4, 3, 2, 1, 0] as MasteryLevel[]).map((lv) => (
        <li key={lv} className="flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-sm" style={{ background: MASTERY_VARS[lv], outline: lv === 0 ? '1px solid var(--color-rule)' : undefined }} />
          {MASTERY_LABELS[lv]}
        </li>
      ))}
    </ul>
  );
}

export function MasteryBadge({ level }: { level: MasteryLevel }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-rule px-2 py-0.5 text-[0.78rem] text-ink-soft">
      <span className="inline-block size-2 rounded-full" style={{ background: MASTERY_VARS[level], outline: level === 0 ? '1px solid var(--color-ink-faint)' : undefined }} />
      {MASTERY_LABELS[level]}
    </span>
  );
}

export function Chip({ active, onClick, children, disabled }: { active?: boolean; onClick?: () => void; children: ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={clsx(
        'min-h-10 rounded-full border px-3.5 text-[0.95rem] transition-colors disabled:opacity-40',
        active ? 'border-transparent bg-ink text-paper' : 'border-rule bg-paper text-ink hover:border-ink-faint',
      )}
    >
      {children}
    </button>
  );
}

export function Segmented<T extends string | number>({ value, options, onChange, label }: { value: T; options: { value: T; label: ReactNode; hint?: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-[12px] border border-rule bg-paper-2 p-1">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={clsx(
            'min-h-11 rounded-[9px] px-2 py-1.5 text-center text-[0.95rem] leading-tight transition-colors',
            value === o.value ? 'bg-paper font-semibold text-ink shadow-[var(--shadow-lift)]' : 'text-ink-soft hover:text-ink',
          )}
        >
          {o.label}
          {o.hint && <span className="block text-[0.72rem] font-normal text-ink-faint">{o.hint}</span>}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label, description }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string }) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center justify-between gap-4 py-1">
      <span>
        <span className="block">{label}</span>
        {description && <span className="block text-[0.82rem] text-ink-soft">{description}</span>}
      </span>
      <span className="relative inline-flex shrink-0">
        <input type="checkbox" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className="h-7 w-12 rounded-full bg-rule transition-colors peer-checked:bg-ink peer-focus-visible:outline peer-focus-visible:outline-3 peer-focus-visible:outline-chart" />
        <span className="absolute left-1 top-1 size-5 rounded-full bg-paper shadow transition-transform peer-checked:translate-x-5" />
      </span>
    </label>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <section className="py-3">
      <h2 className="mb-2 font-condensed text-[1.05rem] font-semibold text-ink-soft">{label}</h2>
      {children}
      {hint && <p className="mt-1.5 text-[0.82rem] text-ink-soft">{hint}</p>}
    </section>
  );
}

export function PrimaryButton({ children, onClick, disabled, className, type = 'button' }: { children: ReactNode; onClick?: () => void; disabled?: boolean; className?: string; type?: 'button' | 'submit' }) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={clsx(
        'flex min-h-14 w-full items-center justify-center gap-2 rounded-[14px] bg-[var(--cat,var(--color-ink))] px-5 text-[1.08rem] font-semibold text-white shadow-[var(--shadow-lift)] transition-transform active:scale-[0.985] disabled:opacity-40',
        className,
      )}
    >
      {children}
    </button>
  );
}

export function SecondaryButton({ children, onClick, disabled, className }: { children: ReactNode; onClick?: () => void; disabled?: boolean; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={clsx('flex min-h-12 items-center justify-center gap-2 rounded-[12px] border border-rule bg-paper px-4 font-medium text-ink hover:border-ink-faint disabled:opacity-40', className)}
    >
      {children}
    </button>
  );
}

export function Loading({ label = 'Cargando…' }: { label?: string }) {
  return (
    <div className="grid min-h-[40vh] place-items-center text-ink-soft" role="status">
      <div className="flex flex-col items-center gap-3">
        <svg viewBox="0 0 40 40" className="size-10 animate-spin [animation-duration:2.4s]" aria-hidden="true">
          <circle cx="20" cy="20" r="17" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" />
          <path d="M20 5 L23 20 L20 35 L17 20 Z" fill="var(--color-chart)" />
        </svg>
        <span>{label}</span>
      </div>
    </div>
  );
}

export function ErrorBox({ message, action }: { message: string; action?: ReactNode }) {
  return (
    <div className="mx-auto my-8 max-w-md rounded-[var(--radius-card)] border border-bad/40 bg-bad-soft p-5 text-ink" role="alert">
      <p className="font-semibold">No se ha podido continuar</p>
      <p className="mt-1 text-ink-soft">{message}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-[var(--radius-card)] border border-dashed border-rule p-5 text-center text-ink-soft">
      <p className="font-medium text-ink">{title}</p>
      {children && <div className="mt-1 text-[0.92rem]">{children}</div>}
    </div>
  );
}

/** Panel inferior deslizante (fichas en el mapa, opciones…). */
export function Sheet({ open, onClose, children, title }: { open: boolean; onClose: () => void; children: ReactNode; title?: string }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="pop-in safe-bottom absolute inset-x-0 bottom-0 z-20 max-h-[70%] overflow-y-auto rounded-t-[18px] border-t border-rule bg-paper px-4 pt-2 shadow-[0_-10px_30px_-18px_rgb(0_0_0/0.5)] md:inset-x-auto md:bottom-4 md:left-4 md:w-[26rem] md:rounded-[18px] md:border">
      <div className="mx-auto mb-1 h-1 w-10 rounded-full bg-rule md:hidden" />
      <div className="flex items-start justify-between gap-2">
        {title && <h2 className="pt-1 font-condensed text-xl font-semibold">{title}</h2>}
        <button type="button" onClick={onClose} aria-label="Cerrar" className="-mr-2 ml-auto grid size-10 place-items-center rounded-full text-ink-soft hover:bg-paper-2">
          <Icon name="X" />
        </button>
      </div>
      {children}
    </div>
  );
}

export function StatTile({ label, value, detail }: { label: string; value: ReactNode; detail?: ReactNode }) {
  return (
    <div className="rounded-[var(--radius-card)] border border-rule bg-paper p-3.5">
      <div className="text-[0.82rem] text-ink-soft">{label}</div>
      <div className="mt-0.5 text-[1.7rem] font-semibold leading-tight">{value}</div>
      {detail && <div className="mt-0.5 text-[0.8rem] text-ink-soft">{detail}</div>}
    </div>
  );
}
