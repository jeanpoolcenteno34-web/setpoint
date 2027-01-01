-- ============================================================================
-- SetPoint — Esquema de sincronización en la nube (Supabase / Postgres)
-- ----------------------------------------------------------------------------
-- Una sola tabla genérica de documentos (players, venues, sessions y
-- cashMovements), una función RPC de escritura con control optimista de
-- versión y una lista de miembros autorizados (solo las dos cuentas de la
-- familia).
--
-- CÓMO APLICARLO (una sola vez):
--   Supabase Dashboard → SQL Editor → New query → pegar TODO este archivo → Run.
--   Es seguro ejecutarlo más de una vez (usa if not exists / create or replace).
--
-- DESPUÉS DE CREAR LAS DOS CUENTAS (Authentication → Users → Add user):
--   vuelve al SQL Editor y ejecuta el bloque final "ALTA DE MIEMBROS"
--   sustituyendo los correos por los reales.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0) Lista de miembros autorizados
-- ----------------------------------------------------------------------------
create table if not exists public.app_members (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  email      text,
  created_at timestamptz not null default now()
);

alter table public.app_members enable row level security;

-- Sin políticas para el rol authenticated: nadie lee ni modifica la lista
-- desde el cliente. El alta se hace desde el panel SQL (rol postgres).
-- La comprobación se expone mediante la función SECURITY DEFINER de abajo.

create or replace function public.is_app_member()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.app_members m
    where m.user_id = auth.uid()
  );
$$;

revoke all on function public.is_app_member() from public;
grant execute on function public.is_app_member() to authenticated;

-- ----------------------------------------------------------------------------
-- 1) Tabla genérica de documentos sincronizados
-- ----------------------------------------------------------------------------
create table if not exists public.sync_rows (
  entity      text not null,
  entity_id   text not null,
  payload     jsonb,
  deleted     boolean not null default false,
  version     bigint not null default 1,
  device      text,
  updated_by  uuid,
  updated_at  timestamptz not null default now(),
  primary key (entity, entity_id)
);

-- El pull incremental ordena por updated_at.
create index if not exists sync_rows_updated_at_idx
  on public.sync_rows (updated_at);

-- ----------------------------------------------------------------------------
-- 2) Seguridad a nivel de fila (RLS): solo miembros de la familia
-- ----------------------------------------------------------------------------
alter table public.sync_rows enable row level security;

-- El rol anónimo (sin sesión) no tiene ningún permiso.
revoke all on public.sync_rows from anon;

drop policy if exists "sync_auth_all" on public.sync_rows;
drop policy if exists "sync_members_all" on public.sync_rows;

create policy "sync_members_all"
  on public.sync_rows
  for all
  to authenticated
  using (public.is_app_member())
  with check (public.is_app_member());

-- Permisos de tabla para el rol autenticado; la política RLS filtra el acceso.
grant select, insert, update, delete on public.sync_rows to authenticated;

-- ----------------------------------------------------------------------------
-- 3) RPC de push con control optimista de versión
-- ----------------------------------------------------------------------------
-- Devuelve SIEMPRE un jsonb con una de estas formas (nunca lanza excepción
-- por conflicto de versión):
--   { "status": "ok",       "row": { ...fila... } }
--   { "status": "conflict", "row": { ...fila remota actual... } }
--
-- La función corre con SECURITY INVOKER (por defecto): las políticas RLS de
-- sync_rows se aplican al usuario autenticado y, dentro de ellas,
-- is_app_member() comprueba la membresía.
create or replace function public.push_sync_row(
  p_entity        text,
  p_entity_id     text,
  p_payload       jsonb,
  p_deleted       boolean,
  p_base_version  bigint,
  p_device        text
)
returns jsonb
language plpgsql
as $$
declare
  cur public.sync_rows%rowtype;
begin
  select *
    into cur
    from public.sync_rows
   where entity = p_entity
     and entity_id = p_entity_id;

  -- La fila todavía no existe en la nube.
  if not found then
    insert into public.sync_rows
      (entity, entity_id, payload, deleted, version, device, updated_by, updated_at)
    values
      (p_entity, p_entity_id, p_payload, p_deleted, 1, p_device, auth.uid(), now())
    returning * into cur;

    return jsonb_build_object('status', 'ok', 'row', to_jsonb(cur));
  end if;

  -- Conflicto: alguien más actualizó la fila después de la versión que el
  -- cliente tenía como base. Se devuelve la fila remota sin tocar nada.
  if cur.version is distinct from p_base_version then
    return jsonb_build_object('status', 'conflict', 'row', to_jsonb(cur));
  end if;

  -- La versión coincide: aplicar el cambio e incrementar la versión.
  update public.sync_rows
     set payload    = p_payload,
         deleted    = p_deleted,
         version    = version + 1,
         device     = p_device,
         updated_by = auth.uid(),
         updated_at = now()
   where entity = p_entity
     and entity_id = p_entity_id
  returning * into cur;

  return jsonb_build_object('status', 'ok', 'row', to_jsonb(cur));
end;
$$;

revoke all on function public.push_sync_row(text, text, jsonb, boolean, bigint, text) from public;
grant execute
  on function public.push_sync_row(text, text, jsonb, boolean, bigint, text)
  to authenticated;

-- ============================================================================
-- 4) ALTA DE MIEMBROS (ejecutar DESPUÉS de crear las dos cuentas)
-- ----------------------------------------------------------------------------
-- Sustituye los correos y ejecuta este bloque en el SQL Editor.
--
-- insert into public.app_members (user_id, email)
-- select id, email from auth.users
--  where lower(email) in (lower('mama@ejemplo.com'), lower('yo@ejemplo.com'))
-- on conflict (user_id) do nothing;
--
-- Recomendación adicional: en Authentication → Sign In / Providers → Email
-- desactiva "Allow new users to sign up" para que solo existan las dos cuentas
-- creadas desde el panel. Aunque alguien se registrara, la política RLS de
-- arriba le impide leer o escribir datos si no está en app_members.
-- ============================================================================
