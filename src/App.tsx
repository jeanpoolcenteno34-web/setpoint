import { Compass } from 'lucide-react';
import { useEffect } from 'react';
import { HashRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AportesPage } from './pages/AportesPage';
import { CalendarPage } from './pages/CalendarPage';
import { CashPage } from './pages/CashPage';
import { EquiposPage } from './pages/EquiposPage';
import { GlobalIncidentsPage } from './pages/GlobalIncidentsPage';
import { HelpPage } from './pages/HelpPage';
import { HistoryPage } from './pages/HistoryPage';
import { HomePage } from './pages/HomePage';
import { IncidenciasPage } from './pages/IncidenciasPage';
import { InformePage } from './pages/InformePage';
import { MatchDetailPage } from './pages/MatchDetailPage';
import { MorePage } from './pages/MorePage';
import { PartidosPage } from './pages/PartidosPage';
import { PlayerDetailPage } from './pages/PlayerDetailPage';
import { PlayersPage } from './pages/PlayersPage';
import { SessionLayout } from './pages/SessionLayout';
import { SessionResumenPage } from './pages/SessionResumenPage';
import { SettingsPage } from './pages/SettingsPage';
import { StatsPage } from './pages/StatsPage';
import { VenuesPage } from './pages/VenuesPage';
import { AppShell } from './ui/AppShell';
import { EmptyState, LoadingBlock } from './ui/components';
import { focusSessionOf, useSessions } from './ui/hooks';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

/** Abre la sesión activa o, si no hay, la de hoy o la más reciente. */
function SessionRedirect() {
  const sessions = useSessions();
  if (sessions === undefined) return <LoadingBlock label="Buscando la sesión…" />;
  const target = focusSessionOf(sessions);
  if (!target) return <Navigate to="/" replace />;
  return <Navigate to={`/sesion/${target.id}`} replace />;
}

function NotFoundPage() {
  return (
    <div className="page">
      <EmptyState
        icon={<Compass size={28} />}
        title="Esta página no existe"
        text="El enlace puede haber cambiado o la dirección está incompleta. Vuelve al inicio o abre tus sesiones."
      >
        <Link to="/" className="btn btn-primary">
          Ir al inicio
        </Link>
        <Link to="/historial" className="btn btn-secondary">
          Ver sesiones
        </Link>
      </EmptyState>
    </div>
  );
}

export function App() {
  return (
    <HashRouter>
      <ScrollToTop />
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<HomePage />} />

          <Route path="sesion" element={<SessionRedirect />} />
          <Route path="sesion/:id" element={<SessionLayout />}>
            <Route index element={<SessionResumenPage />} />
            <Route path="aportes" element={<AportesPage />} />
            <Route path="equipos" element={<EquiposPage />} />
            <Route path="partidos" element={<PartidosPage />} />
            <Route path="incidencias" element={<IncidenciasPage />} />
            <Route path="informe" element={<InformePage />} />
          </Route>
          <Route path="sesion/:id/partido/:matchId" element={<MatchDetailPage />} />

          <Route path="jugadores" element={<PlayersPage />} />
          <Route path="jugadores/:playerId" element={<PlayerDetailPage />} />
          <Route path="estadisticas" element={<StatsPage />} />

          <Route path="mas" element={<MorePage />} />
          <Route path="lugares" element={<VenuesPage />} />
          <Route path="caja" element={<CashPage />} />
          <Route path="historial" element={<HistoryPage />} />
          <Route path="calendario" element={<CalendarPage />} />
          <Route path="incidencias" element={<GlobalIncidentsPage />} />
          <Route path="configuracion" element={<SettingsPage />} />
          <Route path="ayuda" element={<HelpPage />} />

          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
