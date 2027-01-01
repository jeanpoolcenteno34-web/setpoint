import { Banknote, UserCog, Wallet } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatSoles, parseMoneyToCents, centsToInput } from '../domain/money';
import type { Session } from '../domain/types';
import { updateSessionInfo } from '../services/sessionService';
import { useToast } from '../ui/feedback';

/**
 * Datos de recaudación de la jornada: quién recibe el dinero, a quién se le paga
 * la cancha y a nombre de quién queda el sobrante. El pago al encargado es
 * informativo (el dinero de la cancha es pass-through); solo el sobrante entra a Caja.
 */
export function CollectionCard({ session }: { session: Session }) {
  const { success, error: toastError } = useToast();
  const [manager, setManager] = useState(session.courtManagerName ?? '');
  const [paidText, setPaidText] = useState(centsToInput(session.courtPaidCents ?? 0));
  const [savingCourt, setSavingCourt] = useState(false);

  useEffect(() => {
    setManager(session.courtManagerName ?? '');
    setPaidText(centsToInput(session.courtPaidCents ?? 0));
  }, [session.courtManagerName, session.courtPaidCents]);

  const collectorId = session.collectorPlayerId ?? '';
  const ownerId = session.surplusOwnerPlayerId ?? session.collectorPlayerId ?? '';
  const collected = session.participants.reduce((acc, p) => acc + (p.pays ? p.paidCents : 0), 0);

  const nameOf = (id: string | null | undefined) =>
    id ? session.participants.find((p) => p.playerId === id)?.name ?? '—' : '—';

  const changeCollector = async (id: string) => {
    try {
      await updateSessionInfo(session.id, { collectorPlayerId: id || null });
      success('Responsable de recaudación actualizado.');
    } catch (e) {
      toastError(e instanceof Error ? e.message : 'No se pudo actualizar.');
    }
  };

  const changeOwner = async (id: string) => {
    try {
      await updateSessionInfo(session.id, { surplusOwnerPlayerId: id || null });
      success('Responsable del sobrante actualizado.');
    } catch (e) {
      toastError(e instanceof Error ? e.message : 'No se pudo actualizar.');
    }
  };

  const saveCourt = async () => {
    const cents = parseMoneyToCents(paidText);
    if (cents === null) {
      toastError('Ingresa un monto válido para el pago al encargado.');
      return;
    }
    setSavingCourt(true);
    try {
      await updateSessionInfo(session.id, {
        courtManagerName: manager.trim() || null,
        courtPaidCents: cents > 0 ? cents : null,
      });
      success('Pago al encargado registrado.');
    } catch (e) {
      toastError(e instanceof Error ? e.message : 'No se pudo guardar.');
    } finally {
      setSavingCourt(false);
    }
  };

  return (
    <section className="card collection-card">
      <div className="card-head-row">
        <div>
          <span className="eyebrow">Recaudación</span>
          <h2 className="card-title">Responsables del dinero</h2>
        </div>
        <span className="collection-total">
          <Banknote size={16} /> Recibido: <strong>{formatSoles(collected)}</strong>
        </span>
      </div>

      <div className="collection-grid">
        <div className="field">
          <label htmlFor="collector-select">
            <Wallet size={14} className="label-icon" /> Responsable de recaudación
          </label>
          <select
            id="collector-select"
            className="input"
            value={collectorId}
            onChange={(e) => void changeCollector(e.target.value)}
          >
            <option value="">Sin asignar</option>
            {session.participants.map((p) => (
              <option key={p.playerId} value={p.playerId}>
                {p.name}
              </option>
            ))}
          </select>
          <p className="field-hint">Persona que recibe el dinero de todos los aportes.</p>
        </div>

        <div className="field">
          <label htmlFor="surplus-owner-select">
            <UserCog size={14} className="label-icon" /> Responsable del sobrante
          </label>
          <select
            id="surplus-owner-select"
            className="input"
            value={ownerId}
            onChange={(e) => void changeOwner(e.target.value)}
          >
            <option value="">Misma persona que recauda</option>
            {session.participants.map((p) => (
              <option key={p.playerId} value={p.playerId}>
                {p.name}
              </option>
            ))}
          </select>
          <p className="field-hint">
            El sobrante de la jornada queda registrado en Caja a nombre de esta persona
            {ownerId ? `: ${nameOf(ownerId)}` : ''}.
          </p>
        </div>

        <div className="field">
          <label htmlFor="court-manager">Encargado de la cancha (opcional)</label>
          <input
            id="court-manager"
            className="input"
            value={manager}
            onChange={(e) => setManager(e.target.value)}
            placeholder="Ej.: Jaime, dueño de la cancha…"
            maxLength={60}
          />
        </div>

        <div className="field">
          <label htmlFor="court-paid">Dinero entregado al encargado</label>
          <div className="input-prefix">
            <span>S/</span>
            <input
              id="court-paid"
              className="input"
              inputMode="decimal"
              value={paidText}
              onChange={(e) => setPaidText(e.target.value)}
              placeholder="0.00"
            />
          </div>
        </div>
      </div>

      <div className="collection-foot">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void saveCourt()} disabled={savingCourt}>
          {savingCourt ? 'Guardando…' : 'Guardar pago de cancha'}
        </button>
        <p className="field-hint">
          Este monto es lo que se le entrega al encargado por el alquiler: queda en el informe, pero no se repite como
          gasto en Caja (el aporte de los jugadores ya cubre la cancha).
        </p>
      </div>
    </section>
  );
}
