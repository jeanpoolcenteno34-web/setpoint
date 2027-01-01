import { ClipboardList, MessageSquarePlus, TriangleAlert } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { addManualIncident, deleteManualIncident } from '../services/incidentService';
import { EmptyState, InlineNote, PillToggle } from '../ui/components';
import { useConfirm, useToast } from '../ui/feedback';
import { IncidentItem, incidentMatchesGroup, type IncidentGroup } from '../ui/incidents';
import { useSessionCtx } from './SessionLayout';

export function IncidenciasPage() {
  const { session } = useSessionCtx();
  const { success, error: toastError } = useToast();
  const confirm = useConfirm();

  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [group, setGroup] = useState<IncidentGroup>('all');

  const sorted = useMemo(
    () => [...session.incidents].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)),
    [session.incidents]
  );

  const counts = useMemo(() => {
    const c: Record<IncidentGroup, number> = { all: sorted.length, manual: 0, money: 0, team: 0, result: 0, session: 0 };
    for (const inc of sorted) {
      if (inc.type === 'manual') c.manual += 1;
      if (incidentMatchesGroup(inc, 'money')) c.money += 1;
      if (incidentMatchesGroup(inc, 'team')) c.team += 1;
      if (incidentMatchesGroup(inc, 'result')) c.result += 1;
      if (incidentMatchesGroup(inc, 'session')) c.session += 1;
    }
    return c;
  }, [sorted]);

  const visible = useMemo(() => sorted.filter((inc) => incidentMatchesGroup(inc, group)), [sorted, group]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const clean = text.trim();
    if (clean.length < 2) {
      setError('Escribe una observación breve (mínimo 2 caracteres).');
      return;
    }
    setBusy(true);
    try {
      await addManualIncident(session.id, clean);
      setText('');
      success('Observación agregada a las incidencias.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo guardar la observación.';
      setError(msg);
      toastError(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (incidentId: string) => {
    const ok = await confirm({
      title: '¿Eliminar esta observación?',
      message: 'Solo se puede eliminar la observación manual que agregaste. El resto de incidencias automáticas se conserva como historial.',
      confirmLabel: 'Eliminar observación',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await deleteManualIncident(session.id, incidentId);
      success('Observación eliminada.');
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'No se pudo eliminar la observación.');
    }
  };

  return (
    <div className="session-tab-panel">
      <section className="card">
        <div className="card-head-row">
          <div>
            <span className="eyebrow">Registro de la jornada</span>
            <h2 className="card-title">Incidencias</h2>
            <p className="card-subtitle">
              Cada cambio importante de la sesión (pagos, aportes, equipos, resultados, cambios y alquiler) queda
              registrado aquí con su hora, personas y valores anteriores y nuevos.
            </p>
          </div>
        </div>

        <form className="note-form" onSubmit={submit}>
          <label htmlFor="note-text" className="field-label">
            Agregar observación manual
          </label>
          <textarea
            id="note-text"
            className="input textarea"
            rows={2}
            maxLength={1000}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
            }}
            placeholder="Ej.: la cancha 2 estuvo ocupada 10 minutos, se acordó descontar…"
          />
          <div className="note-form-foot">
            <span className="muted small">{text.trim().length}/1000 caracteres</span>
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy || text.trim().length < 2}>
              <MessageSquarePlus size={16} /> {busy ? 'Guardando…' : 'Agregar observación'}
            </button>
          </div>
          {error && (
            <InlineNote tone="danger" icon={<TriangleAlert size={18} />}>
              {error}
            </InlineNote>
          )}
        </form>
      </section>

      <section className="card">
        <div className="card-head-row">
          <div>
            <span className="eyebrow">Historial</span>
            <h2 className="card-title">
              {visible.length} de {sorted.length} incidencia{sorted.length === 1 ? '' : 's'}
            </h2>
          </div>
        </div>

        <PillToggle<IncidentGroup>
          ariaLabel="Filtrar incidencias"
          value={group}
          onChange={setGroup}
          options={[
            { value: 'all', label: 'Todas', count: counts.all },
            { value: 'manual', label: 'Observaciones', count: counts.manual },
            { value: 'money', label: 'Pagos', count: counts.money },
            { value: 'team', label: 'Equipos', count: counts.team },
            { value: 'result', label: 'Resultados', count: counts.result },
            { value: 'session', label: 'Sesión', count: counts.session },
          ]}
        />

        {visible.length === 0 ? (
          <EmptyState
            icon={<ClipboardList size={28} />}
            title={sorted.length === 0 ? 'Aún no hay incidencias' : 'Sin incidencias en este filtro'}
            text={
              sorted.length === 0
                ? 'Cuando agregues participantes, registres pagos, armes equipos o guardes resultados, cada movimiento aparecerá aquí.'
                : 'Prueba con otro filtro para ver el resto del historial.'
            }
            compact
          />
        ) : (
          <div className="incident-list">
            {visible.map((inc) => (
              <IncidentItem
                key={inc.id}
                incident={inc}
                onDelete={inc.type === 'manual' && inc.manual ? () => void handleDelete(inc.id) : undefined}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
