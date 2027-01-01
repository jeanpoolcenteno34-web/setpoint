import {
  ChevronRight,
  CircleAlert,
  HandCoins,
  HeartHandshake,
  Pencil,
  PiggyBank,
  Search,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AddParticipantsModal } from '../components/AddParticipantsModal';
import { CollectionCard } from '../components/CollectionCard';
import { EditSessionModal } from '../components/EditSessionModal';
import { ParticipantSheet } from '../components/ParticipantSheet';
import { ATTENDANCE_META, attendanceOf } from '../domain/attendance';
import { isFreeRental, payStatusLabel, summarizeFinance, type PayStatus } from '../domain/finance';
import { formatSoles } from '../domain/money';
import { EmptyState, PayBadge, PillToggle, PlayerAvatar, ProgressBar } from '../ui/components';
import { useSessionCtx } from './SessionLayout';

type Filter = 'all' | 'pending' | 'paid' | 'na';

function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function rawQuotientText(costCents: number, n: number): string {
  const value = costCents / (100 * n);
  const fixed = value.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
  return fixed.replace('.', ',');
}

export function AportesPage() {
  const { session } = useSessionCtx();
  const fin = useMemo(() => summarizeFinance(session), [session]);
  const freeRental = isFreeRental(session);

  const [addOpen, setAddOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editFocusCost, setEditFocusCost] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');

  const byId = useMemo(() => new Map(fin.perParticipant.map((p) => [p.playerId, p])), [fin]);
  const pendingCount = fin.partialCount + fin.unpaidCount;

  const visible = useMemo(() => {
    const q = normalize(search.trim());
    const rows = session.participants.filter((p) => {
      const pf = byId.get(p.playerId);
      if (!pf) return false;
      if (filter === 'pending' && !(pf.status === 'pending' || pf.status === 'partial')) return false;
      if (filter === 'paid' && pf.status !== 'paid') return false;
      if (filter === 'na' && pf.status !== 'na' && pf.status !== 'free') return false;
      if (q && !normalize(p.name).includes(q)) return false;
      return true;
    });
    return rows;
  }, [session.participants, byId, filter, search]);

  const paidPct = fin.expectedTotalCents > 0 ? (fin.collectedCents / fin.expectedTotalCents) * 100 : 0;
  const exactDivision = fin.responsibleCount > 0 && session.courtCostCents % (10 * fin.responsibleCount) === 0;

  const openEditCost = () => {
    setEditFocusCost(true);
    setEditOpen(true);
  };

  const statusOrder: Record<PayStatus, number> = { pending: 0, partial: 1, na: 2, free: 3, paid: 4 };

  return (
    <div className="session-tab-panel">
      {freeRental ? (
        <section className="card money-dashboard free-dashboard">
          <div className="card-head-row">
            <div>
              <span className="eyebrow">Jornada gratuita</span>
              <h2 className="card-title">Cancha sin costo de alquiler</h2>
            </div>
            <div className="btn-row">
              <button type="button" className="btn btn-secondary btn-sm" onClick={openEditCost}>
                <Pencil size={15} /> Editar jornada
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setAddOpen(true)}>
                <UserPlus size={16} /> Agregar participantes
              </button>
            </div>
          </div>
          <div className="free-hero">
            <span className="free-hero-icon">
              <HeartHandshake size={26} />
            </span>
            <div>
              <strong>No hay aportes obligatorios de cancha</strong>
              <p>
                Esta jornada se marcó como cancha gratuita (o aún no tiene precio). No se generan sobrantes automáticos.
                Si alguien entrega dinero voluntariamente, regístralo como ingreso manual en Caja indicando a quién se lo
                entregó.
              </p>
            </div>
            <Link to="/caja" className="btn btn-secondary btn-sm">
              <Wallet size={15} /> Ir a Caja
            </Link>
          </div>
        </section>
      ) : (
      <section className="card money-dashboard">
        <div className="card-head-row">
          <div>
            <span className="eyebrow">Dinero de la jornada</span>
            <h2 className="card-title">Aportes para la cancha</h2>
          </div>
          <div className="btn-row">
            <button type="button" className="btn btn-secondary btn-sm" onClick={openEditCost}>
              <Pencil size={15} /> Editar costo
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setAddOpen(true)}>
              <UserPlus size={16} /> Agregar participantes
            </button>
          </div>
        </div>

        <div className="money-tiles">
          <div className="money-tile">
            <span className="eyebrow">Costo de cancha</span>
            <strong>{formatSoles(session.courtCostCents)}</strong>
          </div>
          <div className="money-tile">
            <span className="eyebrow">Responsables</span>
            <strong>
              {fin.responsibleCount}
              {fin.nonResponsibleCount > 0 && <small> · {fin.nonResponsibleCount} no paga{fin.nonResponsibleCount === 1 ? '' : 'n'}</small>}
            </strong>
          </div>
          <div className="money-tile is-accent">
            <span className="eyebrow">Aporte automático c/u</span>
            <strong>{fin.responsibleCount > 0 ? formatSoles(fin.autoDueCents) : '—'}</strong>
          </div>
          <div className="money-tile">
            <span className="eyebrow">Esperado</span>
            <strong>{formatSoles(fin.expectedTotalCents)}</strong>
          </div>
          <div className="money-tile">
            <span className="eyebrow">Recaudado</span>
            <strong>{formatSoles(fin.collectedCents)}</strong>
          </div>
          <div className="money-tile">
            <span className="eyebrow">Pendiente de cobro</span>
            <strong className={fin.pendingCents > 0 ? 'money-bad' : 'money-good'}>{formatSoles(fin.pendingCents)}</strong>
          </div>
        </div>

        {fin.responsibleCount > 0 ? (
          <div className="formula-box">
            <HandCoins size={18} aria-hidden="true" />
            <p>
              <strong>Regla:</strong> {formatSoles(session.courtCostCents)} ÷ {fin.responsibleCount} responsable
              {fin.responsibleCount === 1 ? '' : 's'} ={' '}
              {exactDivision ? (
                <>
                  <strong>{formatSoles(fin.autoDueCents)}</strong> exactos por persona.
                </>
              ) : (
                <>
                  S/ {rawQuotientText(session.courtCostCents, fin.responsibleCount)}…, se redondea <strong>hacia arriba</strong>{' '}
                  al siguiente S/ 0.10 → <strong>{formatSoles(fin.autoDueCents)}</strong> por persona.
                </>
              )}{' '}
              {fin.expectedTotalCents > fin.costCents && (
                <>
                  Se espera recaudar {formatSoles(fin.expectedTotalCents)}: {formatSoles(fin.expectedTotalCents - fin.costCents)}{' '}
                  de más pasan a Caja como sobrante.
                </>
              )}
            </p>
          </div>
        ) : (
          <div className="formula-box">
            <HandCoins size={18} aria-hidden="true" />
            <p>
              Aún no hay responsables del alquiler. Agrega participantes y el aporte automático se calculará como{' '}
              <strong>techo(costo ÷ responsables)</strong> redondeado hacia arriba al siguiente S/ 0.10.
            </p>
          </div>
        )}

        <div className="money-progress">
          <div className="money-progress-head">
            <span>
              {fin.payableCount === 0
                ? 'Sin aportes por cobrar todavía'
                : `${fin.fullyPaidCount} de ${fin.payableCount} pagaron completo${fin.partialCount > 0 ? ` · ${fin.partialCount} con pago parcial` : ''}`}
            </span>
            <strong>{Math.round(paidPct)}%</strong>
          </div>
          <ProgressBar value={paidPct} tone={fin.collectedCents >= session.courtCostCents ? 'success' : 'primary'} />
        </div>

        <div className={`surplus-banner ${fin.surplusCents > 0 ? 'is-positive' : fin.surplusCents < 0 ? 'is-negative' : 'is-zero'}`}>
          <div className="surplus-icon" aria-hidden="true">
            {fin.surplusCents > 0 ? <PiggyBank size={20} /> : fin.surplusCents < 0 ? <CircleAlert size={20} /> : <Wallet size={20} />}
          </div>
          <div className="surplus-text">
            {fin.surplusCents > 0 ? (
              <>
                <strong>Sobrante para Caja: {formatSoles(fin.surplusCents)}</strong>
                <span>
                  Se guarda automáticamente como un único movimiento en Caja y se actualiza si cambian los pagos o el costo.
                </span>
              </>
            ) : fin.surplusCents < 0 ? (
              <>
                <strong>Faltante por cubrir: {formatSoles(fin.faltanteCents)}</strong>
                <span>Lo recaudado aún no cubre la cancha, por lo que todavía no hay sobrante para Caja.</span>
              </>
            ) : (
              <>
                <strong>Cancha cubierta al 100%</strong>
                <span>No hay sobrante ni faltante; no se registra movimiento automático en Caja.</span>
              </>
            )}
          </div>
          <Link to="/caja" className="btn btn-secondary btn-sm">
            Ver Caja
          </Link>
        </div>
      </section>
      )}

      {!freeRental && <CollectionCard session={session} />}

      <section className="card">
        <div className="card-head-row">
          <div>
            <span className="eyebrow">Lista de participantes</span>
            <h2 className="card-title">
              {session.participants.length} persona{session.participants.length === 1 ? '' : 's'} en la sesión
            </h2>
          </div>
          <span className="muted small">Toca a una persona para editar su aporte, pago o retiro.</span>
        </div>

        {session.participants.length === 0 ? (
          <EmptyState
            icon={<UserPlus size={28} />}
            title="Todavía no hay participantes"
            text="Agrega jugadores registrados o crea personas nuevas. Las personas con «paga cancha» comparten el costo y su aporte se calcula automáticamente."
          >
            <button type="button" className="btn btn-primary" onClick={() => setAddOpen(true)}>
              <UserPlus size={17} /> Agregar participantes
            </button>
          </EmptyState>
        ) : (
          <>
            <div className="list-controls">
              <PillToggle<Filter>
                ariaLabel="Filtrar participantes por estado de pago"
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'all', label: 'Todos', count: session.participants.length },
                  { value: 'pending', label: 'Por cobrar', count: pendingCount },
                  { value: 'paid', label: 'Pagados', count: fin.fullyPaidCount },
                  { value: 'na', label: 'No pagan', count: fin.nonResponsibleCount + fin.freeCount },
                ]}
              />
              {session.participants.length > 6 && (
                <div className="search-box search-box-sm">
                  <Search size={16} aria-hidden="true" />
                  <input
                    className="input"
                    placeholder="Buscar participante…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    aria-label="Buscar participante"
                  />
                </div>
              )}
            </div>

            {visible.length === 0 ? (
              <div className="mini-empty">
                <span className="mini-empty-icon">
                  <Search size={18} />
                </span>
                <div>
                  <strong>Sin resultados</strong>
                  <p>Ninguna persona coincide con el filtro o la búsqueda actual.</p>
                </div>
              </div>
            ) : (
              <ul className="participant-list">
                {[...visible].sort((a, b) => {
                  const pa = byId.get(a.playerId)!;
                  const pb = byId.get(b.playerId)!;
                  const d = statusOrder[pa.status] - statusOrder[pb.status];
                  if (d !== 0) return d;
                  return a.name.localeCompare(b.name, 'es');
                }).map((p) => {
                  const pf = byId.get(p.playerId)!;
                  return (
                    <li key={p.playerId}>
                      <button
                        type="button"
                        className={`participant-row${p.leftAt ? ' is-left' : ''}`}
                        onClick={() => setSelectedId(p.playerId)}
                      >
                        <PlayerAvatar name={p.name} size="md" />
                        <span className="participant-main">
                          <span className="participant-name">
                            {p.name}
                            {p.leftAt && <span className="chip chip-neutral">Retirado</span>}
                            {p.addedNew && <span className="chip chip-info">Nuevo</span>}
                          </span>
                          <span className="participant-sub">
                            {freeRental ? (
                              <>
                                Asistencia: {ATTENDANCE_META[attendanceOf(p)].label}
                                {p.leftAt ? ' · retirado' : ''}
                              </>
                            ) : pf.pays ? (
                              <>
                                Aporta {formatSoles(pf.dueCents)}
                                {pf.isOverride ? ' (manual)' : ''} · {payStatusLabel(pf.status)}
                                {pf.paidCents > 0 ? ` · pagó ${formatSoles(pf.paidCents)}` : ''}
                              </>
                            ) : (
                              'No paga cancha'
                            )}
                          </span>
                        </span>
                        <span className="participant-side">
                          {pf.status === 'pending' && pf.pays && (
                            <strong className="money-bad">Debe {formatSoles(pf.dueCents)}</strong>
                          )}
                          {pf.status === 'partial' && (
                            <strong className="money-bad">Falta {formatSoles(pf.pendingCents)}</strong>
                          )}
                          {pf.status === 'paid' && pf.pays && pf.dueCents > 0 && (
                            <strong className="money-good">{formatSoles(pf.paidCents)}</strong>
                          )}
                          <PayBadge status={pf.status} />
                        </span>
                        <ChevronRight size={17} className="row-chevron" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </section>

      <div className="info-grid">
        <div className="info-card">
          <strong>Responsable ≠ participante</strong>
          <p>
            Todo participante puede jugar, estar en equipos y sumar estadísticas aunque no pague cancha. «No paga» solo lo
            excluye del reparto del alquiler.
          </p>
        </div>
        <div className="info-card">
          <strong>Aporte manual con motivo</strong>
          <p>
            Puedes fijar otro monto para una persona (por ejemplo, un invitado). Queda registrado en Incidencias y no
            altera el cálculo automático de los demás.
          </p>
        </div>
        <div className="info-card">
          <strong>Caja sin duplicados</strong>
          <p>
            El sobrante se guarda como un único movimiento automático por sesión. Si deja de haber sobrante, el
            movimiento se elimina solo.
          </p>
        </div>
      </div>

      <AddParticipantsModal open={addOpen} onClose={() => setAddOpen(false)} session={session} />
      <EditSessionModal
        open={editOpen}
        onClose={() => {
          setEditOpen(false);
          setEditFocusCost(false);
        }}
        session={session}
        focusCost={editFocusCost}
      />
      <ParticipantSheet
        open={selectedId !== null}
        onClose={() => setSelectedId(null)}
        session={session}
        playerId={selectedId}
      />
    </div>
  );
}
