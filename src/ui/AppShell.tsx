import {
  BookOpen,
  CalendarDays,
  ChartNoAxesColumn,
  CircleAlert,
  History,
  House,
  MapPin,
  Menu,
  Settings,
  TriangleAlert,
  Users,
  Volleyball,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { buildCashLedger } from '../domain/finance';
import { formatLongDate, formatShortDate, todayStr } from '../domain/dates';
import { formatSoles } from '../domain/money';
import { activeSessionOf, useCashMovements, useSessions } from './hooks';

export function BrandMark({ size = 38 }: { size?: number }) {
  return (
    <span className="brand-mark" style={{ width: size, height: size }} aria-hidden="true">
      <Volleyball size={Math.round(size * 0.58)} strokeWidth={2.2} />
      <i className="brand-dot" />
    </span>
  );
}

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className={`brand${compact ? ' brand-compact' : ''}`} aria-label="SetPoint — Inicio">
      <BrandMark size={compact ? 34 : 40} />
      <span className="brand-text">
        <span className="brand-name">
          Set<span>Point</span>
        </span>
        {!compact && <span className="brand-tag">Gestión de vóley</span>}
      </span>
    </Link>
  );
}

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  prefixes?: string[];
  end?: boolean;
}

const BOTTOM_NAV: NavItem[] = [
  { to: '/', label: 'Inicio', icon: House, end: true },
  { to: '/sesion', label: 'Sesión', icon: Volleyball, prefixes: ['/sesion'] },
  { to: '/jugadores', label: 'Jugadores', icon: Users, prefixes: ['/jugadores'] },
  { to: '/estadisticas', label: 'Estadísticas', icon: ChartNoAxesColumn, prefixes: ['/estadisticas'] },
  {
    to: '/mas',
    label: 'Más',
    icon: Menu,
    prefixes: ['/mas', '/lugares', '/caja', '/historial', '/calendario', '/incidencias', '/configuracion', '/ayuda'],
  },
];

const SIDEBAR_MAIN: NavItem[] = [
  { to: '/', label: 'Inicio', icon: House, end: true },
  { to: '/sesion', label: 'Sesión', icon: Volleyball, prefixes: ['/sesion'] },
  { to: '/jugadores', label: 'Jugadores', icon: Users, prefixes: ['/jugadores'] },
  { to: '/estadisticas', label: 'Estadísticas', icon: ChartNoAxesColumn, prefixes: ['/estadisticas'] },
];

const SIDEBAR_ORG: NavItem[] = [
  { to: '/lugares', label: 'Lugares', icon: MapPin, prefixes: ['/lugares'] },
  { to: '/caja', label: 'Caja', icon: Wallet, prefixes: ['/caja'] },
  { to: '/historial', label: 'Historial', icon: History, prefixes: ['/historial'] },
  { to: '/calendario', label: 'Calendario', icon: CalendarDays, prefixes: ['/calendario'] },
  { to: '/incidencias', label: 'Incidencias', icon: TriangleAlert, prefixes: ['/incidencias'] },
];

const SIDEBAR_SYSTEM: NavItem[] = [
  { to: '/configuracion', label: 'Configuración', icon: Settings, prefixes: ['/configuracion'] },
  { to: '/ayuda', label: 'Guía rápida', icon: BookOpen, prefixes: ['/ayuda'] },
];

function isItemActive(item: NavItem, pathname: string): boolean {
  if (item.end) return pathname === item.to;
  return (item.prefixes ?? [item.to]).some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function SidebarLink({ item, pathname }: { item: NavItem; pathname: string }) {
  const active = isItemActive(item, pathname);
  const Icon = item.icon;
  return (
    <Link to={item.to} className={`snav-item${active ? ' is-active' : ''}`} aria-current={active ? 'page' : undefined}>
      <Icon size={19} strokeWidth={2.1} />
      <span>{item.label}</span>
    </Link>
  );
}

export function AppShell() {
  const location = useLocation();
  const sessions = useSessions();
  const movements = useCashMovements();
  const active = sessions ? activeSessionOf(sessions) : null;
  const balance = movements ? buildCashLedger(movements).balanceCents : 0;
  const isToday = active?.date === todayStr();

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Navegación principal">
        <div className="sidebar-brand">
          <Brand />
        </div>

        <nav className="sidebar-nav">
          <div className="snav-group">
            <span className="snav-heading">Principal</span>
            {SIDEBAR_MAIN.map((item) => (
              <SidebarLink key={item.to} item={item} pathname={location.pathname} />
            ))}
          </div>
          <div className="snav-group">
            <span className="snav-heading">Organización</span>
            {SIDEBAR_ORG.map((item) => (
              <SidebarLink key={item.to} item={item} pathname={location.pathname} />
            ))}
          </div>
          <div className="snav-group">
            <span className="snav-heading">Sistema</span>
            {SIDEBAR_SYSTEM.map((item) => (
              <SidebarLink key={item.to} item={item} pathname={location.pathname} />
            ))}
          </div>
        </nav>

        <div className="sidebar-foot">
          {active && (
            <Link to={`/sesion/${active.id}`} className="sidebar-session">
              <span className="pulse-dot" aria-hidden="true" />
              <span className="sidebar-session-text">
                <strong>Sesión en curso</strong>
                <small>{isToday ? 'Hoy' : formatShortDate(active.date)}</small>
              </span>
            </Link>
          )}
          <div className="sidebar-cash">
            <span>Caja</span>
            <strong className={balance < 0 ? 'is-negative' : ''}>{formatSoles(balance)}</strong>
          </div>
          <p className="sidebar-privacy">Datos guardados solo en este dispositivo.</p>
        </div>
      </aside>

      <div className="app-main">
        <header className="mobile-topbar">
          <Brand compact />
          {active ? (
            <Link to={`/sesion/${active.id}`} className="topbar-session">
              <span className="pulse-dot" aria-hidden="true" />
              {isToday ? 'Sesión de hoy' : formatShortDate(active.date)}
            </Link>
          ) : (
            <span className="topbar-date">{formatLongDate(todayStr()).replace(/^\w/, (c) => c.toUpperCase())}</span>
          )}
        </header>

        <main className="content" id="contenido">
          <Outlet />
        </main>
      </div>

      <nav className="bottom-nav" aria-label="Navegación principal">
        {BOTTOM_NAV.map((item) => {
          const activeItem = isItemActive(item, location.pathname);
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`bnav-item${activeItem ? ' is-active' : ''}`}
              aria-current={activeItem ? 'page' : undefined}
            >
              <span className="bnav-icon">
                <Icon size={21} strokeWidth={activeItem ? 2.5 : 2} />
              </span>
              <span className="bnav-label">{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

export function FatalErrorScreen({ message }: { message: string }) {
  return (
    <div className="splash-screen">
      <div className="splash-card">
        <span className="splash-error-icon">
          <CircleAlert size={28} />
        </span>
        <h1>No se pudo iniciar la aplicación</h1>
        <p>{message}</p>
        <p className="muted">
          Verifica que tu navegador permita el almacenamiento local (IndexedDB) y vuelve a intentarlo.
        </p>
      </div>
    </div>
  );
}
