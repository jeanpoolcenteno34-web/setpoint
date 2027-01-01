# Guía de sincronización en la nube — SetPoint + Supabase

Esta guía explica, paso a paso y sin conocimientos técnicos previos, cómo crear el
proyecto gratuito de Supabase, preparar la base de datos, crear las **dos cuentas**
(por ejemplo, la de la mamá y la del usuario principal) y conectar la app en los dos
celulares.

> **Resumen:** SetPoint funciona siempre sin Internet. La nube solo sirve para
> compartir los datos entre dos celulares. Si no configuras nada, la app sigue
> funcionando igual que antes, guardando todo en el dispositivo.

---

## 0. Qué se va a crear

- Un proyecto gratuito de **Supabase** (base de datos Postgres en la nube).
- Una tabla genérica `sync_rows` donde viajan los jugadores, lugares, sesiones
  (con participantes, equipos, partidos, sets e incidencias) y movimientos de caja.
- Una función `push_sync_row` que guarda los cambios con control de versiones y
  detecta conflictos sin borrar información.
- **Dos usuarios** con correo y contraseña. Solo esas dos cuentas pueden leer y
  escribir; la base es privada.

La app guarda una **copia local completa** en cada celular y una cola de cambios
pendientes. Cuando no hay Internet, los cambios quedan en el dispositivo y se
envían solos al recuperar la conexión.

---

## 1. Crear el proyecto Supabase (una sola vez)

1. Entra a <https://supabase.com> y haz clic en **Start your project** / **Iniciar sesión**.
   Puedes usar tu cuenta de GitHub o un correo.
2. En el panel, haz clic en **New project** / **Nuevo proyecto**.
3. Completa:
   - **Name / Nombre:** `setpoint` (o el nombre que prefieras).
   - **Database Password / Contraseña de la base de datos:** genera una segura y
     **guárdala en un lugar seguro** (no la vas a pegar en la app; solo se usa para
     administrar la base).
   - **Region / Región:** elige la más cercana a Perú (por ejemplo, **South America
     (São Paulo)**).
   - Plan: **Free / Gratuito**.
4. Haz clic en **Create new project**. La creación tarda aproximadamente 1–2 minutos.
   Espera a que el panel quede listo.

---

## 2. Crear la tabla, la seguridad y la función (SQL)

1. En el menú izquierdo del proyecto, abre **SQL Editor** (icono de terminal) y haz
   clic en **New query** / **Nueva consulta**.
2. Abre el archivo [`schema.sql`](./schema.sql) de esta misma carpeta (`supabase/schema.sql`),
   copia **todo su contenido** y pégalo en el editor SQL de Supabase.
3. Haz clic en **Run** (o presiona `Ctrl + Enter`).
4. Debe aparecer un mensaje de éxito (sin errores). Para verificar:
   - Abre **Table Editor** y confirma que existe la tabla **`sync_rows`**.
   - En **Database → Functions** debe aparecer **`push_sync_row`**.

El script es seguro para ejecutarse más de una vez (`create table if not exists`,
`create or replace function`, etc.).

### Contenido del SQL

El script completo y actualizado (tabla `sync_rows`, tabla `app_members`, función
`is_app_member()`, política RLS por miembro y RPC `push_sync_row`) está en
[`schema.sql`](./schema.sql). Cópialo tal cual desde ese archivo. La política
final **no** permite el acceso a cualquier usuario autenticado: solo a los
correos que des de alta en `app_members` en el paso siguiente.

---

## 3. Crear las dos cuentas (mamá y usuario)

Hay dos formas. **Recomendamos la Opción A** porque no depende de que lleguen correos
de confirmación.

### Opción A — Crear los usuarios desde el panel (recomendado)

1. En el menú izquierdo de Supabase abre **Authentication** → **Users**.
2. Haz clic en **Add user** / **Agregar usuario** → **Create new user**.
3. Para la **primera cuenta** (por ejemplo, la de la mamá):
   - **Email:** el correo real de la persona (ejemplo: `mama@correo.com`).
   - **Password:** una contraseña de al menos 6 caracteres que ambas personas puedan
     recordar (puede ser una contraseña familiar compartida para este proyecto).
   - Marca **Auto Confirm User** / **Confirmar usuario automáticamente** (si aparece).
   - Haz clic en **Create user**.
4. Repite el paso 3 para la **segunda cuenta** (por ejemplo, `usuario@correo.com`).
5. Ahora la lista de Users muestra los dos correos con estado confirmado.

> Estas cuentas **no** son las de Supabase.com: son usuarios de la app. Puedes usar
> los correos que quieras; con “Auto Confirm” no se envía ningún correo.

### Opción B — Crear las cuentas desde la propia app

La tarjeta de sincronización tiene un enlace **“Crear cuenta nueva”**. Ahí se escribe
correo y contraseña y se pulsa **Crear cuenta**.

Para que esta opción funcione sin depender del correo:

1. En Supabase abre **Authentication** → **Sign In / Providers** → **Email**
   (en algunos paneles aparece como **Authentication → Emails → Confirm email**).
2. **Desactiva “Confirm email” / “Confirmar correo”** y guarda.
3. Así, las cuentas creadas desde la app quedan activas de inmediato.

Si dejas activa la confirmación, Supabase enviará un correo con un enlace que debe
abrirse antes de iniciar sesión. En el plan gratuito los correos tienen límite diario;
por eso para dos cuentas familiares es más simple la Opción A.

### Paso obligatorio: autorizar a las dos cuentas (app_members)

La política de seguridad solo permite sincronizar a los usuarios registrados en la
tabla `app_members`. Después de crear las dos cuentas:

1. En **SQL Editor → New query**.
2. Ejecuta este bloque con los correos reales (también está al final de `schema.sql`):

```sql
insert into public.app_members (user_id, email)
select id, email from auth.users
 where lower(email) in (lower('mama@correo.com'), lower('usuario@correo.com'))
on conflict (user_id) do nothing;
```

3. Pulsa **Run**. Puedes comprobarlo en **Table Editor → app_members**: deben aparecer
   las dos filas.

> Recomendación de seguridad: en **Authentication → Sign In / Providers → Email**
> desactiva **Allow new users to sign up**. Aunque un extraño se registrara, la política
> RLS le impide leer o escribir datos si no está en `app_members`.

---

## 4. Copiar la URL y la clave de la API

1. En Supabase abre **Project Settings** (icono de engranaje) → **API**.
   En las versiones nuevas del panel también puede aparecer como
   **Project Settings → Data API**.
2. Copia estos dos valores:
   - **Project URL / URL del proyecto:** se parece a
     `https://xxxxxxxxxxxx.supabase.co`.
   - **API key — `anon` / `public`:** es la clave pública del cliente.
     - En el panel nuevo puede llamarse **Publishable key** y empezar con
       `sb_publishable_...`.
     - En el panel clásico es un JWT largo que empieza con `eyJ...`.
     - A ambos formatos la app los acepta como “clave anónima”.
3. **No uses** la clave **`service_role`** / **secret**: esa clave da acceso total y
   no debe ponerse en una app instalada en celulares.

---

## 5. Primera sincronización en SetPoint (solo iniciar sesión)

La app ya trae integradas la URL del proyecto y la clave pública (`anon`), así que en
**cada celular** lo único que hay que hacer una vez es iniciar sesión:

1. Abre SetPoint y entra a **Configuración**.
2. Busca la tarjeta **“Sincronización en la nube”**: verás directamente el formulario
   de acceso (ya no hay que pegar URL ni clave).
3. Escribe el correo y la contraseña de **ese celular**:
   - Celular 1: cuenta de la mamá.
   - Celular 2: cuenta del usuario.
4. Pulsa **Iniciar sesión**.
5. Verás el estado **“Sincronizando…”** y luego **“Sincronizado”** con la hora de la
   última sincronización.

La sesión queda iniciada de forma permanente en ese dispositivo (se restaura sola al
abrir la app) y la sincronización parte automáticamente sin abrir Configuración. Cada
persona puede cambiar su contraseña desde la misma tarjeta (**Cambiar contraseña**).

> Solo si algún día cambias de proyecto Supabase tendrías que actualizar los valores
> integrados en `src/services/cloud/config.ts` y volver a publicar; el formulario de
> URL/clave ya no se muestra porque la configuración viene incluida.

### Orden recomendado para el primer uso entre dos celulares

1. Configura e inicia sesión primero en el celular que tiene **los datos más
   completos** (o en el celular principal). Espera a ver “Sincronizado”.
2. En el segundo celular instala/abre SetPoint, repite los pasos 3–6 con la otra
   cuenta. En el primer ciclo descargará los datos de la nube y también subirá los
   suyos; los conflictos se resuelven solos (ver más abajo).

La sincronización se repite automáticamente cada ~20 segundos, al volver Internet,
al volver a la pestaña de la app y también puedes forzarla con **Sincronizar ahora**.

---

## 6. Qué pasa sin Internet y con los conflictos

- **Sin conexión:** todo se sigue guardando en el celular. Los cambios entran a una
  cola local y verás el mensaje “Sin conexión…”. Al recuperar Wi-Fi o datos, se envían
  solos.
- **Cambios en los dos celulares:** cada documento tiene versión. Si los dos editaron
  lo mismo, la app fusiona:
  - Jugadores, lugares y movimientos de caja: gana el cambio más reciente.
  - Sesiones: se unen participantes, equipos, partidos, sets, sustituciones e
    incidencias por su identificador, de modo que no se pierden registros aunque se
    hayan creado en celulares distintos.
- Los conflictos resueltos se cuentan en la tarjeta (“Conflictos resueltos: N”).
- **Cerrar sesión** no borra los datos ni la cola del celular.

---

## 7. Solución de problemas

| Síntoma | Causa y solución |
| --- | --- |
| “La URL debe empezar por https://…” | Copia la URL completa del proyecto, con `https://` y sin espacios ni barra final duplicada. |
| “La clave anónima parece incompleta” | Vuelve a copiar la clave completa (`eyJ...` o `sb_publishable_...`). No la recortes. |
| “Correo o contraseña incorrectos” | Verifica que el usuario exista en Authentication → Users y que esté confirmado (Opción A). La contraseña es la de la cuenta de la app, no la de Supabase.com. |
| La tarjeta se queda en “Sin sesión” | Pulsa “Iniciar sesión”. La configuración de URL/clave no inicia sesión por sí sola. |
| “Sin conexión…” persistente con Internet | Revisa que la URL sea correcta, que el proyecto no esté pausado (plan gratuito: se pausa por inactividad; entra al panel y restáuralo) y que el celular tenga acceso a `*.supabase.co`. |
| Los datos del segundo celular no aparecen | Pulsa “Sincronizar ahora” y espera a “Sincronizado”. Confirma que ambos usan la misma URL y la misma clave y que iniciaron con cuentas del mismo proyecto. |
| La sincronización marca error de permiso | Vuelve a ejecutar el `schema.sql` completo (incluye `grant` y la política RLS) y confirma que la clave usada sea la `anon`/`public`, no la `service_role`. |
| Recibiste un correo de confirmación y no puedes entrar | Abre el enlace del correo, o crea el usuario con “Auto Confirm User” (Opción A). |
| Olvidé la contraseña de una cuenta | En Authentication → Users abre el usuario y usa **Reset password**, o crea una contraseña nueva desde el panel. |

---

## 8. Notas de seguridad y mantenimiento

- Solo las cuentas presentes en `app_members` pueden acceder a `sync_rows` gracias a
  la política RLS con `is_app_member()`. El acceso anónimo y el de cualquier usuario
  autenticado no autorizado están bloqueados (defensa en profundidad aunque el registro
  público de Supabase esté activado).
- La clave `anon`/`publishable` es pública por diseño: está protegida por RLS. Aun
  así, no publiques capturas con ella ni con contraseñas.
- La contraseña de la base de datos y la clave `service_role` son secretas: **nunca**
  las pegues en la app. El frontend solo usa la clave anónima.
- Las fusiones de sesión que encuentran un conflicto quedan registradas también como
  incidencia `sync_conflict` dentro de la jornada, para que no sean silenciosas.
- El plan gratuito puede pausar el proyecto por inactividad; al entrar al panel de
  Supabase puedes reactivarlo y los datos no se pierden.
- La sincronización no reemplaza las copias de seguridad JSON de
  Configuración → Copias de seguridad: conviene exportar una de vez en cuando.

---

## 9. Nota técnica para quien integra el código

La capa vive en `src/services/cloud/`:

- `merge.ts`: fusión pura de conflictos (sin React ni Supabase).
- `queue.ts`: cola outbox en Dexie (`syncQueue`), metadatos (`syncMeta`) y bandera de
  aplicación remota.
- `hooks.ts`: hooks de Dexie que encolan los cambios automáticamente.
- `engine.ts`: singleton `cloudSync` (auth, push/pull, reintentos, estado observable).
- `src/components/CloudSyncCard.tsx`: interfaz de configuración, cuenta y estado.
- `src/styles/cloud.css`: estilos `cloud-*` (no se importa desde el componente).

Para conectarla a la app existente:

1. Importa los estilos desde `src/styles.css`:
   `@import './styles/cloud.css';`
2. Monta `<CloudSyncCard />` en la página de Configuración (u otra sección).
3. El propio componente llama a `cloudSync.bootstrap()` al montarse; no es necesario
   llamarlo desde `main.tsx`, aunque es seguro hacerlo una sola vez.
4. `registerSyncHooks()` es idempotente; el engine ya lo invoca en su constructor y en
   el bootstrap.
