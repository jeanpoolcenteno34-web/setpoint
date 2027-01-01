import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  CalendarDays,
  Lock,
  Pencil,
  Plus,
  Search,
  Trash2,
  TriangleAlert,
  Wallet,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { formatLongDate, formatShortDate, todayStr } from '../domain/dates';
import { buildCashLedger, buildHolderBalances } from '../domain/finance';
import { centsToInput, formatSoles, parseMoneyToCents } from '../domain/money';
import type { CashCategory, CashMovement, Session } from '../domain/types';
import {
  addManualMovement,
  addTransfer,
  deleteManualMovement,
  normalizeManualCategory,
  updateManualMovement,
} from '../services/cashService';
import { EmptyState, InlineNote, LoadingBlock, PillToggle } from '../ui/components';
import { useConfirm, useToast } from '../ui/feedback';
import { useCashMovements, usePlayers, useSessions } from '../ui/hooks';
import { Modal } from '../ui/Modal';

const CATEGORY_LABEL: Record<CashCategory, string> = {
  sobrante: 'Sobrante de sesión',
  ingreso: 'Ingreso',
  gasto: 'Gasto',
  cancha: 'Pago de cancha',
  transferencia: 'Transferencia',
  ajuste: 'Ajuste',
  otro: 'Otro',
};

const INCOME_CATS: CashCategory[] = ['ingreso', 'sobrante', 'ajuste', 'otro'];
const EXPENSE_CATS: CashCategory[] = ['gasto', 'cancha', 'ajuste', 'otro'];

type TypeFilter = 'all' | 'income' | 'expense' | 'transfer' | 'auto';

/* ------------------------- Modal de movimiento ------------------------- */

function MovementModal({
  open,
  onClose,
  movement,
  sessions,
  players,
}: {
  open: boolean;
  onClose: () => void;
  movement: CashMovement | null;
  sessions: Session[];
  players: { id: string; name: string }[];
}) {
  const { success } = useToast();
  const isEdit = Boolean(movement);

  const [type, setType] = useState<'income' | 'expense'>('income');
  const [amountText, setAmountText] = useState('');
  const [date, setDate] = useState(todayStr());
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<CashCategory>('ingreso');
  const [sessionId, setSessionId] = useState('');
  const [holderId, setHolderId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (movement) {
      setType(movement.type === 'expense' ? 'expense' : 'income');
      setAmountText(centsToInput(movement.amountCents));
      setDate(movement.date);
      setDescription(movement.description);
      setCategory(movement.category);
      setSessionId(movement.sessionId ?? '');
      setHolderId(movement.holderPlayerId ?? '');
    } else {
      setType('income');
      setAmountText('');
      setDate(todayStr());
      setDescription('');
      setCategory('ingreso');
      setSessionId('');
      setHolderId('');
    }
    setError(null);
    setBusy(false);
  }, [open, movement]);

  const cats = type === 'income' ? INCOME_CATS : EXPENSE_CATS;

  const changeType = (next: 'income' | 'expense') => {
    setType(next);
    setCategory(normalizeManualCategory(next));
    setError(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const cents = parseMoneyToCents(amountText);
    if (cents === null || cents <= 0) {
      setError('Ingresa un monto válido mayor a S/ 0.00 (máximo 2 decimales).');
      return;
    }
    if (!date) {
      setError('Selecciona la fecha del movimiento.');
      return;
    }
    if (description.trim().length === 0) {
      setError('Escribe una descripción para el movimiento.');
      return;
    }
    setBusy(true);
    try {
      const payload = {
        type,
        amountCents: cents,
        date,
        description: description.trim(),
        category,
        sessionId: sessionId || null,
        holderPlayerId: holderId || null,
      };
      if (movement) {
        await updateManualMovement(movement.id, payload);
        success('Movimiento actualizado.');
      } else {
        await addManualMovement(payload);
        success(`Movimiento registrado: ${type === 'income' ? '+' : '−'}${formatSoles(cents)}.`);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el movimiento.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Editar movimiento' : 'Nuevo movimiento de caja'}
      subtitle="Los movimientos manuales son independientes del sobrante automático de las sesiones."
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button type="submit" form="cash-movement-form" className="btn btn-primary" disabled={busy}>
            {busy ? 'Guardando…' : isEdit ? 'Guardar cambios' : 'Registrar movimiento'}
          </button>
        </>
      }
    >
      <form id="cash-movement-form" className="form-stack" onSubmit={submit}>
        <div className="field">
          <span className="field-label">Tipo de movimiento</span>
          <div className="segmented" role="group" aria-label="Tipo de movimiento">
            <button
              type="button"
              className={`segmented-btn${type === 'income' ? ' is-active' : ''}`}
              onClick={() => changeType('income')}
              aria-pressed={type === 'income'}
            >
              <ArrowDownLeft size={16} /> Ingreso
            </button>
            <button
              type="button"
              className={`segmented-btn${type === 'expense' ? ' is-active' : ''}`}
              onClick={() => changeType('expense')}
              aria-pressed={type === 'expense'}
            >
              <ArrowUpRight size={16} /> Gasto
            </button>
          </div>
        </div>

        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="cm-amount">Monto</label>
            <div className="input-prefix">
              <span>S/</span>
              <input
                id="cm-amount"
                className="input"
                inputMode="decimal"
                placeholder="0.00"
                value={amountText}
                onChange={(e) => {
                  setAmountText(e.target.value);
                  setError(null);
                }}
                autoComplete="off"
              />
            </div>
          </div>
          <div className="field">
            <label htmlFor="cm-date">Fecha</label>
            <input
              id="cm-date"
              className="input"
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setError(null);
              }}
            />
          </div>
        </div>

        <div className="field">
          <label htmlFor="cm-desc">Descripción</label>
          <input
            id="cm-desc"
            className="input"
            placeholder={type === 'income' ? 'Ej.: aporte de socios, devolución…' : 'Ej.: compra de balón, arbitraje…'}
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              setError(null);
            }}
            maxLength={120}
            autoComplete="off"
          />
        </div>

        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="cm-cat">Categoría</label>
            <select
              id="cm-cat"
              className="input"
              value={category}
              onChange={(e) => setCategory(e.target.value as CashCategory)}
            >
              {cats.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABEL[c]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="cm-session">Sesión relacionada (opcional)</label>
            <select
              id="cm-session"
              className="input"
              value={sessionId}
              onChange={(e) => {
                setSessionId(e.target.value);
                setError(null);
              }}
            >
              <option value="">Sin sesión</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {formatShortDate(s.date)} · {s.status === 'active' ? 'en curso' : 'finalizada'}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="field">
          <label htmlFor="cm-holder">Responsable del dinero (opcional)</label>
          <select id="cm-holder" className="input" value={holderId} onChange={(e) => setHolderId(e.target.value)}>
            <option value="">Caja general / sin responsable</option>
            {players.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <p className="field-hint">
            Indica quién tiene ese dinero para llevar el saldo por responsable. El saldo general de Caja no cambia.
          </p>
        </div>

        <p className="field-hint">
          {type === 'income'
            ? 'El ingreso suma al saldo de caja. Si se relaciona con una sesión, queda como referencia (no la modifica).'
            : 'El gasto resta del saldo de caja. Si se relaciona con una sesión, queda como referencia (no la modifica).'}
        </p>

        {error && (
          <InlineNote tone="danger" icon={<TriangleAlert size={18} />}>
            {error}
          </InlineNote>
        )}
      </form>
    </Modal>
  );
}

/* --------------------------- Modal de transferencia --------------------------- */

function TransferModal({
  open,
  onClose,
  players,
}: {
  open: boolean;
  onClose: () => void;
  players: { id: string; name: string }[];
}) {
  const { success } = useToast();
  const [amountText, setAmountText] = useState('');
  const [date, setDate] = useState(todayStr());
  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setAmountText('');
      setDate(todayStr());
      setFromId('');
      setToId('');
      setDescription('');
      setError(null);
      setBusy(false);
    }
  }, [open]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const cents = parseMoneyToCents(amountText);
    if (cents === null || cents <= 0) {
      setError('Ingresa un monto válido mayor a S/ 0.00.');
      return;
    }
    if (!fromId || !toId) {
      setError('Selecciona el responsable que entrega y el que recibe.');
      return;
    }
    if (fromId === toId) {
      setError('El origen y el destino deben ser personas distintas.');
      return;
    }
    setBusy(true);
    try {
      await addTransfer({
        date,
        amountCents: cents,
        fromHolderPlayerId: fromId,
        toHolderPlayerId: toId,
        description: description.trim() || undefined,
      });
      success('Transferencia registrada entre responsables.');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar la transferencia.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Transferir dinero entre responsables"
      subtitle="Mueve el dinero que una persona tiene en su poder a otra. No cambia el saldo general de Caja."
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button type="submit" form="cash-transfer-form" className="btn btn-primary" disabled={busy}>
            {busy ? 'Guardando…' : 'Registrar transferencia'}
          </button>
        </>
      }
    >
      <form id="cash-transfer-form" className="form-stack" onSubmit={submit}>
        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="tr-from">Entrega</label>
            <select id="tr-from" className="input" value={fromId} onChange={(e) => setFromId(e.target.value)}>
              <option value="">¿Quién entrega?</option>
              {players.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="tr-to">Recibe</label>
            <select id="tr-to" className="input" value={toId} onChange={(e) => setToId(e.target.value)}>
              <option value="">¿Quién recibe?</option>
              {players.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="tr-amount">Monto</label>
            <div className="input-prefix">
              <span>S/</span>
              <input
                id="tr-amount"
                className="input"
                inputMode="decimal"
                placeholder="0.00"
                value={amountText}
                onChange={(e) => setAmountText(e.target.value)}
              />
            </div>
          </div>
          <div className="field">
            <label htmlFor="tr-date">Fecha</label>
            <input id="tr-date" className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="tr-desc">Motivo (opcional)</label>
          <input
            id="tr-desc"
            className="input"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Ej.: Jeanpool le entrega a mamá el sobrante"
            maxLength={120}
          />
        </div>
        {error && (
          <InlineNote tone="danger" icon={<TriangleAlert size={18} />}>
            {error}
          </InlineNote>
        )}
      </form>
    </Modal>
  );
}

/* --------------------------------- Página --------------------------------- */

export function CashPage() {
  const movements = useCashMovements();
  const sessions = useSessions();
  const players = usePlayers();
  const confirm = useConfirm();
  const { success, error: toastError } = useToast();

  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [editing, setEditing] = useState<CashMovement | null>(null);

  const ledger = useMemo(() => (movements ? buildCashLedger(movements) : null), [movements]);
  const holderBalances = useMemo(() => (movements ? buildHolderBalances(movements) : []), [movements]);
  const playerName = useMemo(() => new Map((players ?? []).map((p) => [p.id, p.name])), [players]);

  if (!movements || !sessions || !ledger || !players) return <LoadingBlock label="Cargando caja…" />;

  const autoCount = movements.filter((m) => m.auto).length;
  const transferCount = movements.filter((m) => m.type === 'transfer').length;
  const manualCount = movements.length - autoCount;
  const q = search.trim().toLowerCase();

  const visibleRows = ledger.rows
    .filter((row) => {
      const m = row.movement;
      if (typeFilter === 'income' && m.type !== 'income') return false;
      if (typeFilter === 'expense' && m.type !== 'expense') return false;
      if (typeFilter === 'transfer' && m.type !== 'transfer') return false;
      if (typeFilter === 'auto' && !m.auto) return false;
      if (q && !m.description.toLowerCase().includes(q) && !CATEGORY_LABEL[m.category].toLowerCase().includes(q)) return false;
      return true;
    })
    .reverse();

  const openNew = () => {
    setEditing(null);
    setModalOpen(true);
  };

  const openEdit = (m: CashMovement) => {
    if (m.auto) return;
    setEditing(m);
    setModalOpen(true);
  };

  const handleDelete = async (m: CashMovement) => {
    const ok = await confirm({
      title: '¿Eliminar este movimiento?',
      message: `${m.type === 'income' ? 'Ingreso' : 'Gasto'} de ${formatSoles(m.amountCents)} · «${m.description}». El saldo de caja se recalculará.`,
      confirmLabel: 'Eliminar movimiento',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await deleteManualMovement(m.id);
      success('Movimiento eliminado.');
    } catch (e) {
      toastError(e instanceof Error ? e.message : 'No se pudo eliminar el movimiento.');
    }
  };

  const activeSessions = sessions.filter((s) => s.status === 'active').length;

  return (
    <div className="page cash-page">
      <header className="page-head">
        <div>
          <span className="eyebrow">Organización</span>
          <h1 className="page-title">Caja</h1>
          <p className="page-subtitle">
            Fondo común del grupo. Recibe automáticamente el sobrante de cada sesión y admite ingresos y gastos manuales.
          </p>
        </div>
        <div className="btn-row">
          <button type="button" className="btn btn-secondary" onClick={() => setTransferOpen(true)}>
            <ArrowLeftRight size={17} /> Transferir
          </button>
          <button type="button" className="btn btn-primary" onClick={openNew}>
            <Plus size={17} /> Nuevo movimiento
          </button>
        </div>
      </header>

      <section className={`cash-hero${ledger.balanceCents < 0 ? ' is-negative' : ''}`}>
        <div className="cash-hero-glow" aria-hidden="true" />
        <div className="cash-hero-main">
          <span className="cash-hero-label">
            <Wallet size={17} /> Saldo actual en caja
          </span>
          <strong className="cash-hero-value">{formatSoles(ledger.balanceCents)}</strong>
          <p className="cash-hero-note">
            {movements.length === 0
              ? 'Aún no hay movimientos. El sobrante de cada sesión aparecerá aquí en cuanto registres pagos que superen el costo de la cancha.'
              : ledger.balanceCents < 0
                ? 'El saldo es negativo: los gastos superan a los ingresos registrados.'
                : `Calculado con ${movements.length} movimiento${movements.length === 1 ? '' : 's'}: ${autoCount} automático${autoCount === 1 ? '' : 's'} de sesiones y ${manualCount} manual${manualCount === 1 ? '' : 'es'}.`}
          </p>
        </div>
        <div className="cash-hero-stats">
          <div className="cash-stat">
            <span>
              <ArrowDownLeft size={15} /> Ingresos
            </span>
            <strong>{formatSoles(ledger.incomeCents)}</strong>
          </div>
          <div className="cash-stat">
            <span>
              <ArrowUpRight size={15} /> Gastos
            </span>
            <strong>{formatSoles(ledger.expenseCents)}</strong>
          </div>
          <div className="cash-stat">
            <span>
              <CalendarDays size={15} /> Sesiones
            </span>
            <strong>
              {sessions.length}
              {activeSessions > 0 && <small> · 1 en curso</small>}
            </strong>
          </div>
        </div>
      </section>

      {holderBalances.some((h) => h.holderId) && (
        <section className="card holder-card">
          <div className="card-head-row">
            <div>
              <span className="eyebrow">Dinero en poder de cada responsable</span>
              <h2 className="card-title">Saldos por responsable</h2>
            </div>
          </div>
          <div className="holder-grid">
            {holderBalances
              .filter((h) => h.holderId)
              .map((h) => (
                <div key={h.holderId ?? 'none'} className="holder-tile">
                  <span className="holder-name">{playerName.get(h.holderId as string) ?? 'Responsable'}</span>
                  <strong className={h.balanceCents < 0 ? 'money-bad' : 'money-good'}>
                    {formatSoles(h.balanceCents)}
                  </strong>
                </div>
              ))}
          </div>
          <p className="field-hint">
            Estos saldos muestran quién tiene el dinero del grupo; las transferencias entre responsables no alteran el
            saldo general de Caja.
          </p>
        </section>
      )}

      <section className="card">
        <div className="card-head-row">
          <div>
            <span className="eyebrow">Libro de caja</span>
            <h2 className="card-title">Movimientos</h2>
          </div>
          <span className="muted small">Del más reciente al más antiguo · incluye saldo acumulado</span>
        </div>

        {movements.length === 0 ? (
          <EmptyState
            icon={<Wallet size={28} />}
            title="La caja está vacía"
            text="Cuando una sesión tenga sobrante (recaudado mayor al costo de cancha), se registrará aquí automáticamente. También puedes añadir un ingreso o gasto manual."
          >
            <button type="button" className="btn btn-primary" onClick={openNew}>
              <Plus size={17} /> Registrar primer movimiento
            </button>
          </EmptyState>
        ) : (
          <>
            <div className="list-controls">
              <PillToggle<TypeFilter>
                ariaLabel="Filtrar movimientos de caja"
                value={typeFilter}
                onChange={setTypeFilter}
                options={[
                  { value: 'all', label: 'Todos', count: movements.length },
                  { value: 'income', label: 'Ingresos', count: movements.filter((m) => m.type === 'income').length },
                  { value: 'expense', label: 'Gastos', count: movements.filter((m) => m.type === 'expense').length },
                  { value: 'transfer', label: 'Transferencias', count: transferCount },
                  { value: 'auto', label: 'Automáticos', count: autoCount },
                ]}
              />
              <div className="search-box search-box-sm">
                <Search size={16} aria-hidden="true" />
                <input
                  className="input"
                  placeholder="Buscar movimiento…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  aria-label="Buscar movimiento"
                />
              </div>
            </div>

            {visibleRows.length === 0 ? (
              <div className="mini-empty">
                <span className="mini-empty-icon">
                  <Search size={18} />
                </span>
                <div>
                  <strong>Sin resultados</strong>
                  <p>Ningún movimiento coincide con el filtro o la búsqueda.</p>
                </div>
              </div>
            ) : (
              <ul className="ledger-list">
                {visibleRows.map(({ movement: m, balanceAfterCents }) => {
                  const sessionExists = m.sessionId && sessions.some((s) => s.id === m.sessionId);
                  return (
                    <li key={m.id} className={`ledger-row${m.auto ? ' is-auto' : ''}${m.type === 'transfer' ? ' is-transfer' : ''}`}>
                      <span
                        className={`ledger-icon${
                          m.type === 'income' ? ' is-income' : m.type === 'expense' ? ' is-expense' : ' is-transfer'
                        }`}
                        aria-hidden="true"
                      >
                        {m.type === 'income' ? (
                          <ArrowDownLeft size={19} />
                        ) : m.type === 'expense' ? (
                          <ArrowUpRight size={19} />
                        ) : (
                          <ArrowLeftRight size={18} />
                        )}
                      </span>

                      <div className="ledger-main">
                        <div className="ledger-title-row">
                          <strong className="ledger-desc">{m.description}</strong>
                          <span className={`chip ${m.auto ? 'chip-info' : m.type === 'income' ? 'chip-paid' : m.type === 'transfer' ? 'chip-neutral' : 'chip-pending'}`}>
                            {m.auto ? (
                              <>
                                <Lock size={11} /> Automático
                              </>
                            ) : (
                              CATEGORY_LABEL[m.category]
                            )}
                          </span>
                        </div>
                        <p className="ledger-meta">
                          {m.type === 'transfer' ? (
                            <>
                              Transferencia de {playerName.get(m.fromHolderPlayerId ?? '') ?? '—'} a{' '}
                              {playerName.get(m.toHolderPlayerId ?? '') ?? '—'} ·{' '}
                              <time dateTime={m.date}>{formatLongDate(m.date)}</time>
                            </>
                          ) : (
                            <>
                              {m.auto ? 'Sobrante' : m.type === 'income' ? 'Ingreso' : 'Gasto'} ·{' '}
                              <time dateTime={m.date}>{formatLongDate(m.date)}</time>
                              {m.holderPlayerId && <> · Responsable: {playerName.get(m.holderPlayerId) ?? '—'}</>}
                            </>
                          )}
                          {m.sessionDate && (
                            <>
                              {' '}
                              · Sesión del {formatShortDate(m.sessionDate)}
                              {sessionExists && m.sessionId && (
                                <>
                                  {' '}
                                  ·{' '}
                                  <Link to={`/sesion/${m.sessionId}`} className="text-link">
                                    Ver sesión
                                  </Link>
                                </>
                              )}
                            </>
                          )}
                        </p>
                        {m.auto && (
                          <p className="ledger-lock-note">
                            <Lock size={13} /> Se actualiza solo desde su sesión y no se edita ni elimina aquí.
                          </p>
                        )}
                      </div>

                      <div className="ledger-side">
                        <strong
                          className={`ledger-amount ${
                            m.type === 'income' ? 'money-good' : m.type === 'expense' ? 'money-bad' : 'money-neutral'
                          }`}
                        >
                          {m.type === 'income' ? '+' : m.type === 'expense' ? '−' : '↔'}
                          {formatSoles(m.amountCents)}
                        </strong>
                        <span className="ledger-balance" title="Saldo acumulado después de este movimiento">
                          Saldo: {formatSoles(balanceAfterCents)}
                        </span>
                        {!m.auto && (
                          <div className="ledger-actions">
                            <button
                              type="button"
                              className="icon-btn"
                              onClick={() => openEdit(m)}
                              aria-label={`Editar movimiento: ${m.description}`}
                            >
                              <Pencil size={16} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn icon-btn-danger"
                              onClick={() => void handleDelete(m)}
                              aria-label={`Eliminar movimiento: ${m.description}`}
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        )}
                      </div>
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
          <strong>Sobrantes automáticos</strong>
          <p>
            Cada sesión con sobrante genera un único movimiento «Sobrante de sesión». Si los pagos o el costo cambian, el
            monto se actualiza; si ya no hay sobrante, el movimiento desaparece solo.
          </p>
        </div>
        <div className="info-card">
          <strong>Doble registro</strong>
          <p>
            No registres aquí el mismo sobrante como ingreso manual: la sesión ya lo envía automáticamente a la caja. Usa
            los movimientos manuales solo para fondos, gastos o ajustes adicionales.
          </p>
        </div>
        <div className="info-card">
          <strong>Caja separada de lo deportivo</strong>
          <p>
            El dinero de la caja no se mezcla con los resultados, equipos ni estadísticas. Los jugadores y partidos se
            gestionan dentro de cada sesión.
          </p>
        </div>
      </div>

      <MovementModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditing(null);
        }}
        movement={editing}
        sessions={sessions}
        players={players}
      />
      <TransferModal open={transferOpen} onClose={() => setTransferOpen(false)} players={players} />
    </div>
  );
}
