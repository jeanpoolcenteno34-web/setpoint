import {
  ArrowLeftRight,
  BookOpen,
  CalendarDays,
  CircleDollarSign,
  ClipboardList,
  DatabaseBackup,
  KeyRound,
  Scale,
  ShieldCheck,
  Swords,
  TriangleAlert,
  Users,
  Wallet,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

const FAQ: { q: string; a: ReactNode }[] = [
  {
    q: '¿Qué pasa si quiero crear dos sesiones el mismo día?',
    a: (
      <>
        No se puede: cada fecha (AAAA-MM-DD) tiene exactamente una sesión. Si intentas crear una sesión en una fecha ya
        ocupada, SetPoint te avisa y te ofrece abrir la sesión existente para editarla. Si necesitas separar la jornada,
        puedes anotarlo en las observaciones o en Incidencias.
      </>
    ),
  },
  {
    q: '¿Un participante que no paga puede jugar y tener estadísticas?',
    a: (
      <>
        Sí. «No paga cancha» solo lo excluye del reparto del alquiler. Puede estar en equipos, alineaciones, partidos y
        sumar estadísticas con normalidad. La responsabilidad del alquiler y la participación son independientes.
      </>
    ),
  },
  {
    q: '¿Cómo se calcula el aporte automático?',
    a: (
      <>
        Se divide el costo de la cancha entre la cantidad de responsables y se redondea <strong>hacia arriba</strong> al
        siguiente múltiplo de S/ 0.10: <code>techo(costo ÷ responsables)</code>. Ejemplo: S/ 60.00 entre 17 responsables da
        S/ 3.5294…, que se redondea a <strong>S/ 3.60</strong> por persona. 17 × S/ 3.60 = S/ 61.20, es decir S/ 1.20 de
        sobrante que pasan a Caja.
      </>
    ),
  },
  {
    q: '¿Qué sucede si alguien paga de más o de menos?',
    a: (
      <>
        Puedes registrar un pago parcial o cualquier monto. Si lo recaudado supera el costo de la cancha, la diferencia
        se envía a Caja como sobrante; si aún no lo cubre, se muestra como faltante pendiente de cubrir. Si alguien pagó
        más que su aporte, el excedente también queda dentro de lo recaudado y sigue la misma regla.
      </>
    ),
  },
  {
    q: '¿Puedo cambiar el monto de una sola persona?',
    a: (
      <>
        Sí. En la ficha del participante (pestaña «Aportes») pulsa «Corregir este aporte manualmente», escribe el monto y
        opcionalmente el motivo. El resto de responsables sigue con el cálculo automático y el cambio queda registrado en
        Incidencias. Puedes volver al automático cuando quieras.
      </>
    ),
  },
  {
    q: '¿Cómo se decide el resultado de un partido?',
    a: (
      <>
        Solo necesitas indicar el <strong>equipo ganador de cada set</strong>: el marcador numérico (25–20, etc.) es
        opcional. Se cuentan los sets ganados por cada equipo; gana quien tenga más y, si quedan iguales, el partido es{' '}
        <strong>empate</strong>. Si quieres registrar los puntos, puedes abrir «Agregar marcador» en cada set.
      </>
    ),
  },
  {
    q: '¿Qué pasa si un jugador entra solo en algunos sets?',
    a: (
      <>
        Las estadísticas se calculan desde las alineaciones reales de cada set. Ese jugador suma el resultado de los sets
        que jugó y el resultado del partido. Los jugadores que estaban en la cancha cuando se definió el partido también
        suman el resultado del partido, aunque no hayan jugado todos los sets.
      </>
    ),
  },
  {
    q: '¿Un cambio (sustitución) modifica los pagos?',
    a: (
      <>
        No los modifica automáticamente. Si el cambio hace salir a alguien que paga la cancha y entrar a alguien que no
        paga (o al revés), SetPoint registra una incidencia de <strong>impacto en el alquiler</strong> para que revises
        quién debe aportar. Los cambios de alineación y responsabilidad se hacen en sus propias secciones.
      </>
    ),
  },
  {
    q: '¿Los equipos generados reemplazan a los que ya tengo?',
    a: (
      <>
        Solo se reemplazan los equipos que <strong>no</strong> se usan en ningún partido. Los equipos que ya participan en
        partidos se conservan y los equipos nuevos se agregan con nombres y colores sin repetir. La propuesta generada no
        se guarda hasta que pulsas «Guardar estos equipos».
      </>
    ),
  },
  {
    q: '¿Cómo se generan los equipos?',
    a: (
      <>
        El generador hace un reparto <strong>aleatorio en serpentina</strong> (los equipos quedan con una diferencia máxima
        de un jugador). El balanceo automático por nivel se retiró para mantener la app simple: después de generar la
        propuesta puedes ajustar las plantillas manualmente antes de guardarlas.
      </>
    ),
  },
  {
    q: '¿Puedo jugar en canchas distintas y registrar jornadas gratuitas?',
    a: (
      <>
        Sí. En <strong>Más → Lugares</strong> guardas cada cancha (San Luisito, Fonavi, etc.) con su tarifa por hora, precio
        por duración, tarifa personalizada o condición gratuita. El lugar es opcional en cada jornada. Si la cancha es
        gratuita, el costo queda en S/ 0.00, no se piden aportes de alquiler ni se generan sobrantes; el dinero voluntario
        se registra como ingreso manual en Caja.
      </>
    ),
  },
  {
    q: '¿Puede haber varias jornadas el mismo día?',
    a: (
      <>
        Sí. Puedes registrar, por ejemplo, una jornada en Fonavi por la mañana y otra en San Luisito por la tarde. Cada una
        conserva su lugar, horario, asistencia, equipos, partidos, pagos e incidencias de forma independiente. El calendario
        muestra cuántas jornadas hay por día. Solo una jornada puede estar «en curso» a la vez.
      </>
    ),
  },
  {
    q: '¿Cómo funciona la asistencia?',
    a: (
      <>
        En la ficha de cada participante (pestaña «Aportes») registras su estado: Pendiente, Confirmado, Presente, Llegó
        tarde, Se retiró o No asistió, además de sus horas de entrada y salida. La asistencia es independiente de los pagos
        y de los partidos: retirarse no elimina a la persona, no cambia su pago ni redistribuye la cancha.
      </>
    ),
  },
  {
    q: '¿Puedo sincronizar entre el celular de mi mamá y el mío?',
    a: (
      <>
        Sí, de forma opcional. La app funciona completa sin internet y guarda todo en el dispositivo. En{' '}
        <strong>Configuración → Sincronización en la nube</strong> puedes conectar un proyecto Supabase gratuito (la guía
        paso a paso está en <code>supabase/README.md</code>). Con la sesión iniciada en ambos celulares, los cambios se
        envían y reciben automáticamente al recuperar conexión, con cola de reintentos y fusión de conflictos. Sin
        configurar la nube, puedes seguir usando exportar/importar copias de seguridad.
      </>
    ),
  },
  {
    q: '¿Puedo editar una sesión finalizada?',
    a: (
      <>
        Sí. Finalizar solo marca la jornada como terminada y hay una única sesión «en curso» a la vez. Puedes corregir
        pagos, resultados, equipos o datos de una sesión finalizada; si quieres que vuelva a estar en curso, pulsa
        «Reabrir sesión» (la otra sesión activa se finalizará automáticamente).
      </>
    ),
  },
  {
    q: '¿Se pierde el PIN al importar una copia de seguridad?',
    a: (
      <>
        No. Las copias no contienen el PIN por seguridad y, al importar, se conserva el PIN que tengas configurado en este
        dispositivo. Si restableces todos los datos, el PIN también se elimina.
      </>
    ),
  },
  {
    q: '¿Funciona sin internet?',
    a: (
      <>
        Sí. SetPoint es una PWA: una vez cargada puede instalarse en la pantalla de inicio y seguir funcionando sin
        conexión. Todos los datos se guardan localmente. La sincronización en la nube entre dos dispositivos es opcional y
        solo se activa si configuras Supabase en Ajustes; mientras no haya conexión, los cambios quedan en el dispositivo y
        se sincronizan solos al volver Internet.
      </>
    ),
  },
];

export function HelpPage() {
  return (
    <div className="page help-page">
      <section className="help-hero">
        <div className="help-hero-deco" aria-hidden="true">
          <BookOpen size={150} strokeWidth={1.2} />
        </div>
        <div className="help-hero-content">
          <span className="hero-kicker">
            <span className="hero-kicker-dot" /> Guía rápida
          </span>
          <h1>Cómo funciona SetPoint</h1>
          <p>
            Todo lo que necesitas saber para organizar tus jornadas de vóley: sesiones, aportes con redondeo exacto,
            equipos, partidos, caja y estadísticas. Sin datos de ejemplo: lo que ves es lo que registras.
          </p>
        </div>
      </section>

      <section className="card help-section">
        <div className="help-section-head">
          <span className="help-step">1</span>
          <div>
            <h2>Flujo de una jornada</h2>
            <p>El orden recomendado para registrar una sesión completa.</p>
          </div>
        </div>
        <ol className="help-steps">
          <li>
            <strong>Crea la sesión</strong> con su fecha, duración y costo de cancha. La tarifa y duración sugeridas salen
            de Configuración. Al crear una sesión nueva, la que estaba en curso se finaliza automáticamente.
          </li>
          <li>
            <strong>Agrega participantes</strong> desde una sesión: elige jugadores registrados o crea personas nuevas.
            Se avisa si el nombre está repetido o se parece mucho a otro para evitar fichas duplicadas.
          </li>
          <li>
            <strong>Confirma responsables y pagos.</strong> Cada participante tiene su interruptor «responsable del
            alquiler» y su monto pagado. El aporte automático se recalcula al instante.
          </li>
          <li>
            <strong>Arma los equipos</strong> manualmente o con el generador aleatorio (luego puedes ajustarlos).
          </li>
          <li>
            <strong>Crea partidos y registra cada set</strong> indicando el equipo ganador; el marcador numérico es
            opcional. Ajusta alineaciones por set y anota sustituciones cuando ocurran.
          </li>
          <li>
            <strong>Revisa el informe</strong>, las incidencias y la caja. Finaliza la sesión cuando termine la jornada.
          </li>
        </ol>
      </section>

      <div className="help-grid">
        <section className="card help-section">
          <div className="help-section-head">
            <span className="help-step">
              <Wallet size={18} />
            </span>
            <div>
              <h2>Dinero y aportes</h2>
              <p>Céntimos exactos, sin errores de redondeo.</p>
            </div>
          </div>
          <ul className="help-list">
            <li>
              <strong>Todo en céntimos enteros.</strong> El dinero nunca se maneja con decimales flotantes.
            </li>
            <li>
              <strong>Aporte automático:</strong> <code>techo(costo ÷ responsables)</code> al siguiente S/ 0.10. Ejemplo:
              S/ 60.00 ÷ 17 = S/ 3.5294… → <strong>S/ 3.60</strong> por persona; se espera S/ 61.20 y el sobrante de S/ 1.20
              pasa a Caja.
            </li>
            <li>
              <strong>Sobrante:</strong> recaudado − costo de cancha. Si es positivo, se registra una sola vez en Caja; si
              los pagos o el costo cambian, el movimiento se actualiza; si deja de haber sobrante, se elimina.
            </li>
            <li>
              <strong>Faltante:</strong> lo que falta para cubrir la cancha. No se envía nada a Caja mientras no haya
              sobrante.
            </li>
            <li>
              <strong>Aporte manual:</strong> reemplaza solo el monto de esa persona en esa sesión, con motivo opcional y
              registro en Incidencias.
            </li>
            <li>
              <strong>Pago parcial:</strong> registra un monto menor al aporte; el estado queda «Pago parcial» y se muestra
              cuánto falta.
            </li>
            <li>
              <strong>Retiro:</strong> si alguien se va antes de terminar, marca «Registrar retiro». Conserva su pago y su
              lugar en el historial; el aporte automático de los responsables no cambia.
            </li>
          </ul>
        </section>

        <section className="card help-section">
          <div className="help-section-head">
            <span className="help-step">
              <Users size={18} />
            </span>
            <div>
              <h2>Equipos y generador</h2>
              <p>Reparte participantes de forma justa.</p>
            </div>
          </div>
          <ul className="help-list">
            <li>
              <strong>Equipos manuales:</strong> crea, edita nombre y plantilla, o elimina equipos que no estén en
              partidos.
            </li>
            <li>
              <strong>Aleatorio:</strong> mezcla al azar y reparte en serpentina con diferencia máxima de un jugador.
            </li>
            <li>
              <strong>Sin balanceo automático:</strong> el generador no usa niveles ni estadísticas; si quieres fuerzas
              parejas, ajusta las plantillas manualmente antes de guardar.
            </li>
            <li>
              <strong>Guardar propuesta:</strong> reemplaza los equipos que no se usan en partidos, conserva los usados y
              agrega los nuevos sin repetir nombres ni colores.
            </li>
            <li>
              <strong>Alineaciones:</strong> los sets se crean con la plantilla del equipo, pero puedes ajustar quién juega
              cada set en el detalle del partido.
            </li>
          </ul>
        </section>

        <section className="card help-section">
          <div className="help-section-head">
            <span className="help-step">
              <Swords size={18} />
            </span>
            <div>
              <h2>Partidos, sets y estadísticas</h2>
              <p>Cada set cuenta con su alineación real.</p>
            </div>
          </div>
          <ul className="help-list">
            <li>
              <strong>Sets:</strong> de 1 a 9 por partido. Para registrar uno solo elige el equipo ganador; si quieres,
              agrega también el marcador (25–20). Un set con ganador queda «finalizado»; puedes corregirlo y cada cambio
              queda en Incidencias. Los sets se numeran automáticamente.
            </li>
            <li>
              <strong>Resultado del partido:</strong> gana quien tenga más sets ganados; si empatan en sets, el partido es
              empate. Solo cuentan sets con resultado.
            </li>
            <li>
              <strong>Estadísticas por jugador:</strong> sets ganados/perdidos según la alineación de cada set jugado;
              partidos jugados, ganados, empatados y perdidos según el equipo con el que estuvo en cancha.
            </li>
            <li>
              <strong>Puntos deportivos:</strong> por defecto 3 victoria, 1 empate, 0 derrota. Cada sesión congela su
              propia configuración al crearse.
            </li>
            <li>
              <strong>Sustituciones:</strong> sale un jugador de la alineación del set y entra otro. Si el set aún no se
              juega, puedes aplicar el cambio también a los sets pendientes siguientes.
            </li>
            <li>
              <strong>Impacto en alquiler:</strong> si el cambio cruza la línea entre quien paga y quien no paga la
              cancha, se registra una alerta para que revises los aportes.
            </li>
          </ul>
        </section>

        <section className="card help-section">
          <div className="help-section-head">
            <span className="help-step">
              <CircleDollarSign size={18} />
            </span>
            <div>
              <h2>Caja</h2>
              <p>El fondo del grupo, separado de lo deportivo.</p>
            </div>
          </div>
          <ul className="help-list">
            <li>
              <strong>Saldo:</strong> ingresos menos gastos de todos los movimientos, con saldo acumulado por movimiento.
            </li>
            <li>
              <strong>Automáticos:</strong> un único movimiento «Sobrante de sesión» por sesión con sobrante. Está
              bloqueado: se actualiza solo desde su sesión y no se edita ni elimina desde Caja.
            </li>
            <li>
              <strong>Manuales:</strong> ingresos y gastos con fecha, descripción, categoría (ingreso, gasto, ajuste,
              otro) y sesión opcional como referencia. Se pueden editar o eliminar.
            </li>
            <li>
              <strong>Sin doble registro:</strong> no añadas el sobrante de una sesión como ingreso manual; ya se envía
              automáticamente.
            </li>
          </ul>
        </section>

        <section className="card help-section">
          <div className="help-section-head">
            <span className="help-step">
              <ClipboardList size={18} />
            </span>
            <div>
              <h2>Incidencias e informe</h2>
              <p>Trazabilidad completa de la jornada.</p>
            </div>
          </div>
          <ul className="help-list">
            <li>
              <strong>Automáticas:</strong> cada cambio importante (sesión, participantes, responsabilidad, aportes, pagos,
              equipos, partidos, sets, alineaciones, sustituciones, impacto en alquiler) guarda tipo, hora, descripción,
              personas y valores anteriores/nuevos.
            </li>
            <li>
              <strong>Observaciones manuales:</strong> agrega notas libres desde la pestaña Incidencias. Solo estas se
              pueden eliminar; las automáticas son historial permanente.
            </li>
            <li>
              <strong>Informe diario:</strong> se arma automáticamente con dinero, equipos, partidos e incidencias.
              Puedes copiarlo como texto, descargarlo en .txt o imprimirlo / guardarlo en PDF.
            </li>
          </ul>
        </section>

        <section className="card help-section">
          <div className="help-section-head">
            <span className="help-step">
              <DatabaseBackup size={18} />
            </span>
            <div>
              <h2>Datos, PIN y respaldo</h2>
              <p>Tus datos viven en este dispositivo.</p>
            </div>
          </div>
          <ul className="help-list">
            <li>
              <strong>Almacenamiento local:</strong> IndexedDB del navegador. Nada se sube a internet ni se sincroniza
              entre dispositivos.
            </li>
            <li>
              <strong>Copias de seguridad:</strong> exporta un JSON con jugadores, sesiones, caja y configuración. Importar
              valida el archivo y reemplaza todos los datos; el PIN local se conserva.
            </li>
            <li>
              <strong>PIN:</strong> opcional, de 4 a 6 dígitos. Bloquea la app al abrirla en este dispositivo; es una
              disuasión local y no cifra la base de datos. Si lo olvidas, tendrás que borrar los datos del sitio.
            </li>
            <li>
              <strong>PWA:</strong> instálala desde el menú del navegador para usarla como aplicación y sin conexión.
            </li>
          </ul>
        </section>
      </div>

      <section className="card help-section">
        <div className="help-section-head">
          <span className="help-step">
            <Scale size={18} />
          </span>
          <div>
            <h2>Preguntas frecuentes</h2>
            <p>Casos habituales explicados paso a paso.</p>
          </div>
        </div>
        <div className="faq-list">
          {FAQ.map((item) => (
            <details key={item.q} className="faq-item">
              <summary>{item.q}</summary>
              <div className="faq-answer">{item.a}</div>
            </details>
          ))}
        </div>
      </section>

      <section className="help-cta">
        <div>
          <h2>¿Listo para tu próxima jornada?</h2>
          <p>Crea una sesión o revisa tu historial. También puedes ajustar valores por defecto en Configuración.</p>
        </div>
        <div className="btn-row">
          <Link to="/historial" className="btn btn-secondary">
            <CalendarDays size={17} /> Ver sesiones
          </Link>
          <Link to="/configuracion" className="btn btn-primary">
            <KeyRound size={17} /> Configuración
          </Link>
        </div>
      </section>

      <div className="info-grid">
        <div className="info-card">
          <strong>
            <ShieldCheck size={15} /> Sin datos de ejemplo
          </strong>
          <p>SetPoint empieza vacío. Todo lo que aparece en pantalla proviene de lo que tú registras.</p>
        </div>
        <div className="info-card">
          <strong>
            <ArrowLeftRight size={15} /> Una sola sesión activa
          </strong>
          <p>Al crear o reabrir una sesión, cualquier otra que estuviera en curso se finaliza automáticamente.</p>
        </div>
        <div className="info-card">
          <strong>
            <TriangleAlert size={15} /> Todo queda registrado
          </strong>
          <p>Pagos, aportes manuales, cambios de equipos, resultados y sustituciones quedan en Incidencias.</p>
        </div>
      </div>
    </div>
  );
}
