# SetPoint — Gestión de Vóley

Plataforma web **mobile-first** para organizar jornadas de vóley en **cualquier lugar**: sesiones (una o varias por día), **lugares/canchas con tarifas**, asistencia, participantes y aportes de cancha con redondeo exacto, equipos, partidos y sets (por marcador o solo por equipo ganador), sustituciones, caja común con saldo por responsable y transferencias, incidencias, informe diario con CSV financiero, rankings, calendario, copias de seguridad, **sincronización opcional en la nube entre dos dispositivos** y PIN de acceso.

Funciona 100 % en el navegador (PWA instalable y offline). Los datos se guardan en **IndexedDB** del dispositivo; la sincronización con Supabase es opcional y no se envía nada a internet sin configurarla. No incluye datos de ejemplo.

## Cómo ejecutarla

Requisitos: Node.js 20+ (probado con Node 24) y npm.

```bash
cd setpoint
npm install
npm run dev        # servidor de desarrollo en http://localhost:5183
npm run build      # verificación TypeScript + build de producción en dist/
npm run preview    # sirve el build de producción en http://localhost:5183
npm test           # pruebas automáticas (Vitest)
npm run icons      # regenera los iconos PWA con sharp
```

> El build genera el service worker (vite-plugin-pwa). Para probar la instalación/PWA usa `npm run preview` sobre `dist/`.

## Funcionalidades

- **Multiubicación (Lugares/Canchas)**: registra San Luisito, Fonavi u otros sitios con nombre, tarifa por hora, precio por duración (paquetes), tarifa personalizada o condición gratuita. Cada jornada elige un lugar opcional (o crea uno nuevo en el momento), guarda el nombre como instantánea y el historial se puede filtrar por lugar.
- **Varias jornadas por día**: puedes registrar, por ejemplo, una jornada matutina en Fonavi y otra vespertina en San Luisito, cada una con su lugar, horario, asistencia, dinero y partidos. Solo una jornada está «en curso» a la vez.
- **Horarios opcionales**: hora de inicio y fin de cada jornada; la duración exacta sigue siendo editable.
- **Asistencia**: estados Pendiente, Confirmado, Presente, Llegó tarde, Se retiró y No asistió, con horas de entrada/salida. La asistencia es independiente de los pagos y de la participación deportiva.
- **Inicio**: sesión en curso, recaudado, aporte por persona, estado de pagos, sobrante, últimos resultados, saldo de caja, **Modo jornada** con acciones rápidas y resumen de asistencia.
- **Sesión**: participantes y aportes; responsables/no pagadores, pagos completos/parciales, aporte manual con motivo, retiro/reapertura, asistencia y aviso de nombres duplicados o parecidos.
- **Recaudación**: responsable de recaudación, responsable del sobrante, nombre del encargado de la cancha y monto entregado; estos datos aparecen en el informe.
- **Equipos**: armado manual o generador **aleatorio** (reparto en serpentina); el balanceo por nivel se retiró para mantener la app simple.
- **Partidos y sets**: registra cada set **solo con el equipo ganador** (el marcador numérico 25–20 es opcional), sets adicionales, alineaciones editables por set y sustituciones.
- **Caja**: libro con saldo acumulado, **saldo por responsable**, **transferencias entre responsables**, ingresos/gastos manuales, categoría de pago de cancha y sobrantes automáticos de cada sesión.
- **Incidencias**: cada cambio relevante queda registrado (asistencia, pagos, aportes, recaudador, equipos, resultados, sustituciones, impacto en alquiler, lugar, transferencias) con hora y valores anteriores → nuevos, más observaciones manuales.
- **Informe diario**: se genera solo; incluye lugar/horario, asistencia con horas, tabla financiera, responsables, equipos, sets con ganadores y jugadores ganadores/perdedores, e incidencias. Se puede **compartir** (Web Share), copiar, descargar `.txt`, exportar **CSV financiero** e imprimir/guardar en PDF (CSS A4).
- **Estadísticas**: rankings por día, semana, mes, año o todo; victorias, puntos, % de victorias, sets ganados y participaciones, calculados desde las alineaciones reales de cada set.
- **Jugadores**: directorio con búsqueda, ficha interna con estadísticas históricas, edición de nombre, activar/desactivar y sesiones del jugador (sin perfiles públicos).
- **Calendario**: vista mensual con una o varias jornadas marcadas por día; panel del día con todas las jornadas y creación directa.
- **Historial**: filtros por texto, rango de fechas, lugar, jugador, tipo de cancha (gratuita/con costo) y resultado del jugador.
- **Configuración**: tarifa por hora, duración por defecto, puntuación deportiva, **sincronización en la nube**, PIN de 4 a 6 dígitos, copia de seguridad y restablecer datos.
- **Guía rápida** y pantalla 404.
- **Navegación**: barra inferior en móvil (Inicio, Sesión, Jugadores, Estadísticas, Más) y barra lateral fija desde 1024 px. «Más» agrupa Lugares, Caja, Historial, Calendario, Incidencias, Configuración y Ayuda.

## Reglas de negocio clave

- **Varias jornadas por día**: la fecha ya no es única; cada jornada tiene su propio `id`, lugar opcional y horario. Solo una puede estar activa.
- **Lugar opcional y cancha gratuita**: `venueId`/`venueName` son opcionales. Una jornada con `rentalMode: 'free'` tiene costo S/ 0.00 confirmado (distinto de una jornada de precio pendiente): no calcula aportes, no pide pagos de alquiler y **nunca genera sobrante automático**. El dinero voluntario se registra como ingreso manual en Caja.
- **Dinero en céntimos enteros** (`number`), nunca en flotantes.
- **Aporte automático** por responsable (jornadas con costo): `ceil(costo / (10 × responsables)) × 10` céntimos, es decir, el techo de la división al siguiente S/ 0.10.
- **Sobrante a Caja**: si lo recaudado supera el costo, el sobrante se guarda como **un único movimiento automático** por sesión (`surplus:<sessionId>`), con el `holderPlayerId` del responsable del sobrante/recaudador, y se actualiza (o elimina si es ≤ 0) cuando cambian pagos, responsables o costo. En jornadas gratuitas se desactiva.
- **Aporte manual**: reemplaza el automático de esa persona, registra motivo opcional y deja incidencia; se puede volver al automático.
- **Asistencia independiente**: cambiar el estado de asistencia o registrar entrada/salida no modifica pagos, alineaciones ni estadísticas. Retirar a alguien conserva su aporte.
- **Transferencias**: un movimiento `transfer` mueve dinero entre dos responsables (`fromHolderPlayerId` → `toHolderPlayerId`) sin alterar el saldo general de Caja; el saldo por responsable sí cambia.
- **Impacto en alquiler por sustitución**: si en un cambio sale alguien que paga y entra alguien que no paga (o al revés), se registra una incidencia `rental_impact` para revisar responsables.
- **Sets sin marcador**: un set puede guardarse solo con `winnerSide` (`A`/`B`); el marcador numérico es opcional. Las estadísticas usan el ganador efectivo (del puntaje si existe, si no del campo explícito).
- **Estadísticas**: se calculan desde las alineaciones reales por set. Un partido se gana con más sets ganados; empate si quedan iguales. Puntos por partido (3/1/0 por defecto) se **congelan en cada sesión** al crearla.
- **Instantáneas históricas**: nombres de participantes, lugar, costos y puntuación quedan guardados dentro de cada sesión; cambiar la configuración general o el lugar no altera sesiones pasadas.
- **Trazabilidad**: todas las mutaciones relevantes generan incidencias; las observaciones manuales se pueden agregar y eliminar.

## Sincronización en la nube (opcional)

La app es **local-first**: sin configurar nada, todos los datos viven en IndexedDB y funcionan offline. Para compartir datos entre dos dispositivos (por ejemplo, el celular de la mamá y el del desarrollador):

1. Crear un proyecto gratuito en [Supabase](https://supabase.com).
2. Ejecutar el SQL de `supabase/schema.sql` en el editor SQL (crea la tabla `sync_rows`, RLS para usuarios autenticados y la función RPC de push con control de versiones).
3. Crear las dos cuentas de administrador (desde *Authentication → Users* del panel, o desde la propia tarjeta de Configuración).
4. La app ya trae integradas la URL del proyecto y la clave pública (`anon`/`publishable`), así que en cada celular solo hay que **iniciar sesión una vez** en **Configuración → Sincronización en la nube** (sin pegar claves): la sesión queda permanente, la sincronización arranca sola al abrir la app y cada persona puede cambiar su contraseña desde la misma tarjeta. Ambas cuentas comparten los datos (la política RLS solo autoriza a los correos dados de alta en `app_members`).

El motor (`src/services/cloud/`) mantiene una **cola outbox en IndexedDB**, reintenta al recuperar conexión, hace pull incremental y resuelve conflictos por versión optimista: los documentos simples usan el más reciente y las sesiones se fusionan uniendo participantes, equipos, partidos, sets e incidencias por ID. Las copias de seguridad JSON siguen existiendo como respaldo adicional.

## PIN y copias de seguridad

- El PIN (4 a 6 dígitos) es opcional y local. Se guarda como hash determinista con sal (`pinHash`/`pinSalt`).
- **Exportar** descarga un JSON con jugadores, **lugares**, sesiones (participantes, asistencia, equipos, partidos, sets, incidencias), movimientos de caja y ajustes de puntuación. **No incluye el PIN ni la clave de nube.**
- **Importar** valida el archivo, muestra un resumen antes de reemplazar los datos y **conserva el PIN y la configuración de nube locales** del dispositivo.
- **Restablecer** borra todo y deja la aplicación como nueva (incluido el PIN).

## Estructura del proyecto

```
src/
  domain/      Lógica pura: tipos, dinero, fechas, nombres, finanzas, estadísticas, equipos, validación, informe
  db/          Dexie (IndexedDB): esquema y carga de configuración
  services/    Operaciones de negocio (sesiones, participantes, equipos, partidos, caja, incidencias, ajustes, respaldo)
  ui/          Componentes y utilidades de interfaz (Modal, feedback, LockScreen, hooks, AppShell)
  components/  Modales y piezas específicas (participantes, equipos, partidos, sustituciones, sesión)
  pages/       Páginas por ruta (Inicio, Sesión, Aportes, Equipos, Partido, Informe, Jugadores, Estadísticas, Caja, etc.)
  styles/      CSS modular (base, overlays, shell, controls, session, teams-matches, report, pages-data, pages-org)
  main.tsx     Arranque: carga de ajustes, bloqueo por PIN, registro del service worker
  **/*.test.ts Pruebas (Vitest + fake-indexeddb)
```

## Pruebas

`npm test` ejecuta **40 pruebas** en 4 archivos:

- `src/domain/money.test.ts` — formato y parseo de soles en céntimos y redondeo al siguiente S/ 0.10.
- `src/domain/stats.test.ts` — partidos, sets, empates, porcentajes y ranking (incluye sets definidos solo por ganador).
- `src/domain/teams.test.ts` — generador aleatorio y reparto en serpentina.
- `src/services/services.test.ts` — integración sobre IndexedDB en memoria: varias jornadas por día, lugares, sesión gratuita sin sobrante, asistencia, aportes, sobrante único en caja, pagos manuales, retiro, equipos, sets por ganador, sustituciones e incidencia de alquiler, transferencias entre responsables, observaciones, PIN y respaldo/importación.
