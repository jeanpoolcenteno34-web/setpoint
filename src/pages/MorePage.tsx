import {
  BookOpen,
  CalendarDays,
  ChevronRight,
  History,
  MapPin,
  Settings,
  TriangleAlert,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { buildCashLedger } from '../domain/finance';
import { formatSoles } from '../domain/money';
import { minutesToHoursLabel } from '../domain/dates';
import { LoadingBlock } from '../ui/components';
import { useCashMovements, usePlayers, useSessions, useSettings } from '../ui/hooks';

interface HubCard {
  to: string;
  title: string;
  text: string;
  meta: string;
  icon: LucideIcon;
  tone: string;
}

export function MorePage() {
  const sessions = useSessions();
  const players = usePlayers();
  const movements = useCashMovements();
  const settings = useSettings();

  const ledger = useMemo(() => (movements ? buildCashLedger(movements) : null), [movements]);

  if (!sessions || !players || !ledger || !settings) return <LoadingBlock />;

  const incidentCount = sessions.reduce((acc, s) => acc + s.incidents.length, 0);
  const activeCount = sessions.filter((s) => s.status === 'active').length;
  const venueCount = new Set(sessions.map((s) => s.venueId).filter(Boolean)).size;

  const cards: HubCard[] = [
    {
      to: '/lugares',
      title: 'Lugares y canchas',
      text: 'San Luisito, Fonavi y otros sitios: tarifas por hora, precios por duración o canchas gratuitas.',
      meta: venueCount > 0 ? `${venueCount} lugar${venueCount === 1 ? '' : 'es'} con jornadas` : 'Agrega tus canchas frecuentes',
      icon: MapPin,
      tone: 'info',
    },
    {
      to: '/caja',
      title: 'Caja',
      text: 'Saldo, sobrantes automáticos de cada sesión, saldo por responsable, transferencias y movimientos.',
      meta: `Saldo ${formatSoles(ledger.balanceCents)} · ${movements?.length ?? 0} movimiento${(movements?.length ?? 0) === 1 ? '' : 's'}`,
      icon: Wallet,
      tone: 'money',
    },
    {
      to: '/historial',
      title: 'Historial de sesiones',
      text: 'Consulta, filtra y abre cualquier jornada anterior por fecha, lugar, jugador o resultado.',
      meta: `${sessions.length} jornada${sessions.length === 1 ? '' : 's'}${activeCount > 0 ? ' · 1 en curso' : ''}`,
      icon: History,
      tone: 'neutral',
    },
    {
      to: '/calendario',
      title: 'Calendario',
      text: 'Vista mensual con las sesiones marcadas por día y creación directa.',
      meta: 'Toca un día para abrir o crear su sesión',
      icon: CalendarDays,
      tone: 'info',
    },
    {
      to: '/incidencias',
      title: 'Incidencias',
      text: 'Todos los cambios y observaciones registrados, agrupados por sesión.',
      meta: `${incidentCount} incidencia${incidentCount === 1 ? '' : 's'} en total`,
      icon: TriangleAlert,
      tone: 'warning',
    },
    {
      to: '/configuracion',
      title: 'Configuración',
      text: 'Tarifa, duración, puntuación deportiva, PIN de acceso y copias de seguridad.',
      meta: `${formatSoles(settings.hourlyRateCents)}/hora · ${minutesToHoursLabel(settings.defaultDurationMinutes)} por defecto${settings.pinHash ? ' · PIN activo' : ''}`,
      icon: Settings,
      tone: 'neutral',
    },
    {
      to: '/ayuda',
      title: 'Guía rápida',
      text: 'Reglas de aportes, redondeo, caja, estadísticas y preguntas frecuentes.',
      meta: 'Cómo funciona SetPoint',
      icon: BookOpen,
      tone: 'team',
    },
  ];

  return (
    <div className="page more-page">
      <header className="page-head">
        <div>
          <span className="eyebrow">Organización</span>
          <h1 className="page-title">Más</h1>
          <p className="page-subtitle">Caja, historial, calendario, incidencias, configuración y ayuda.</p>
        </div>
      </header>

      <div className="hub-grid">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Link key={card.to} to={card.to} className="hub-card">
              <span className={`hub-icon tone-${card.tone}`}>
                <Icon size={22} />
              </span>
              <span className="hub-text">
                <strong>{card.title}</strong>
                <span className="hub-desc">{card.text}</span>
                <small>{card.meta}</small>
              </span>
              <ChevronRight size={19} className="hub-chevron" aria-hidden="true" />
            </Link>
          );
        })}
      </div>

      <div className="info-grid more-info">
        <div className="info-card">
          <strong>Directorio de jugadores</strong>
          <p>
            {players.length} jugador{players.length === 1 ? '' : 'es'} registrado{players.length === 1 ? '' : 's'} ·{' '}
            {players.filter((p) => p.active).length} activo{players.filter((p) => p.active).length === 1 ? '' : 's'}.{' '}
            <Link to="/jugadores" className="text-link">
              Abrir jugadores
            </Link>
          </p>
        </div>
        <div className="info-card">
          <strong>Tus datos son tuyos</strong>
          <p>
            SetPoint guarda todo en este dispositivo (IndexedDB) y funciona sin internet. Puedes activar la
            sincronización automática entre dos celulares desde Configuración, o exportar copias de seguridad.
          </p>
        </div>
        <div className="info-card">
          <strong>Funciona sin conexión</strong>
          <p>
            Instálala como aplicación desde el menú del navegador («Agregar a la pantalla de inicio»). Una vez cargada,
            sigue funcionando sin internet.
          </p>
        </div>
      </div>
    </div>
  );
}
