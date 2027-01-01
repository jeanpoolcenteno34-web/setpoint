import { ChevronLeft, ChevronRight, Minus, Plus, Volleyball } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { payStatusLabel, type PayStatus } from '../domain/finance';
import { avatarColor, nameInitials } from '../domain/names';
import { teamColor } from '../domain/teams';

/* ------------------------------ Avatar ------------------------------ */

interface AvatarProps {
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  colorSeed?: string;
  dimmed?: boolean;
}

export function PlayerAvatar({ name, size = 'md', colorSeed, dimmed = false }: AvatarProps) {
  const bg = avatarColor(colorSeed ?? name);
  return (
    <span
      className={`avatar avatar-${size}${dimmed ? ' is-dimmed' : ''}`}
      style={{ background: bg }}
      aria-hidden="true"
    >
      {nameInitials(name)}
    </span>
  );
}

/* ------------------------------- Equipos ------------------------------ */

export function TeamPill({
  name,
  colorIndex,
  size = 'md',
}: {
  name: string;
  colorIndex: number;
  size?: 'sm' | 'md';
}) {
  const c = teamColor(colorIndex);
  const style: CSSProperties = { background: c.soft, color: c.text };
  return (
    <span className={`team-pill team-pill-${size}`} style={style}>
      <span className="team-dot" style={{ background: c.solid }} />
      {name}
    </span>
  );
}

export function TeamDot({ colorIndex, size = 10 }: { colorIndex: number; size?: number }) {
  const c = teamColor(colorIndex);
  return <span className="team-dot" style={{ background: c.solid, width: size, height: size }} />;
}

/* ------------------------------- Badges ------------------------------- */

export function PayBadge({ status, label }: { status: PayStatus; label?: string }) {
  return <span className={`chip chip-${status}`}>{label ?? payStatusLabel(status)}</span>;
}

export function SessionStatusBadge({ status }: { status: 'active' | 'finished' }) {
  return (
    <span className={`status-badge ${status === 'active' ? 'is-active' : 'is-finished'}`}>
      <span className="status-dot" />
      {status === 'active' ? 'En curso' : 'Finalizada'}
    </span>
  );
}

/* ------------------------------- Stepper ------------------------------ */

export function Stepper({
  value,
  onChange,
  min,
  max,
  ariaLabel,
}: {
  value: number;
  onChange: (next: number) => void;
  min: number;
  max: number;
  ariaLabel: string;
}) {
  return (
    <div className="stepper" role="group" aria-label={ariaLabel}>
      <button
        type="button"
        className="stepper-btn"
        onClick={() => onChange(value - 1)}
        disabled={value <= min}
        aria-label="Disminuir"
      >
        <Minus size={18} />
      </button>
      <span className="stepper-value" aria-live="polite">
        {value}
      </span>
      <button
        type="button"
        className="stepper-btn"
        onClick={() => onChange(value + 1)}
        disabled={value >= max}
        aria-label="Aumentar"
      >
        <Plus size={18} />
      </button>
    </div>
  );
}

/* -------------------------------- Switch ------------------------------ */

export function Switch({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`switch${checked ? ' is-on' : ''}`}
      onClick={() => onChange(!checked)}
      disabled={disabled}
    >
      <span className="switch-thumb" />
    </button>
  );
}

/* ------------------------------- Progress ----------------------------- */

export function ProgressBar({ value, tone = 'success' }: { value: number; tone?: 'success' | 'primary' | 'warning' | 'danger' }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
      <span className={`progress-fill tone-${tone}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

/* ------------------------------- Layout ------------------------------- */

export function PageHeader({
  title,
  subtitle,
  actions,
  back,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  back?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div className="page-header-text">
        {back && <div className="page-back">{back}</div>}
        <h1 className="page-title">{title}</h1>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export function EmptyState({
  icon,
  title,
  text,
  children,
  compact = false,
}: {
  icon?: ReactNode;
  title: string;
  text?: ReactNode;
  children?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={`empty-state${compact ? ' is-compact' : ''}`}>
      <div className="empty-icon" aria-hidden="true">
        {icon ?? <Volleyball size={28} />}
      </div>
      <h3 className="empty-title">{title}</h3>
      {text && <p className="empty-text">{text}</p>}
      {children && <div className="empty-actions">{children}</div>}
    </div>
  );
}

export function LoadingBlock({ label = 'Cargando…' }: { label?: string }) {
  return (
    <div className="loading-block" role="status">
      <span className="loading-ball" aria-hidden="true">
        <Volleyball size={26} />
      </span>
      <span>{label}</span>
    </div>
  );
}

export function InlineNote({
  tone = 'info',
  children,
  icon,
}: {
  tone?: 'info' | 'success' | 'warning' | 'danger' | 'neutral';
  children: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className={`note note-${tone}`}>
      {icon && <span className="note-icon">{icon}</span>}
      <div className="note-text">{children}</div>
    </div>
  );
}

export function PillToggle<T extends string | number>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: { value: T; label: ReactNode; count?: number }[];
  value: T;
  onChange: (v: T) => void;
  ariaLabel?: string;
}) {
  return (
    <div className="pill-toggle" role="group" aria-label={ariaLabel}>
      {options.map((opt) => (
        <button
          key={String(opt.value)}
          type="button"
          className={`pill-toggle-btn${opt.value === value ? ' is-active' : ''}`}
          onClick={() => onChange(opt.value)}
          aria-pressed={opt.value === value}
        >
          {opt.label}
          {opt.count !== undefined && <span className="pill-count">{opt.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function DateNav({
  onPrev,
  onNext,
  label,
  onToday,
  showToday,
}: {
  onPrev: () => void;
  onNext: () => void;
  label: ReactNode;
  onToday?: () => void;
  showToday?: boolean;
}) {
  return (
    <div className="date-nav">
      <button type="button" className="icon-btn date-nav-btn" onClick={onPrev} aria-label="Anterior">
        <ChevronLeft size={20} />
      </button>
      <div className="date-nav-label">{label}</div>
      <button type="button" className="icon-btn date-nav-btn" onClick={onNext} aria-label="Siguiente">
        <ChevronRight size={20} />
      </button>
      {showToday && onToday && (
        <button type="button" className="btn btn-secondary btn-sm date-nav-today" onClick={onToday}>
          Hoy
        </button>
      )}
    </div>
  );
}
