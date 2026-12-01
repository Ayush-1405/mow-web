-- v3_36 Mood Design Studio — Phase 1/2 persistence: editable CAD drawings stored on the server.
--
-- Reuses: Staff Pilot users (auth.uid / user_profiles), departments (INTERIOR, RND), projects + project access rules
--         (interior_is_org_wide, interior_is_project_member), Management / super admin.
-- A drawing belongs either to a Staff Pilot project (access = the project's existing rules) or, for product design work,
-- to a department (access = creator, Management, or people who can open that department).
-- The full editable drawing (layers, every entity's exact geometry in mm, settings) is stored as jsonb `data` — never only
-- a picture. Saves are optimistic-concurrency checked (expected version), so two people cannot silently overwrite each other.
-- Additive only: new ds_* objects; nothing existing is changed.

-- ------------------------------------------------------------------------------------------------ tables
create table if not exists public.ds_drawings (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete restrict,
  department_id uuid not null references public.departments(id),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  data jsonb not null,
  version integer not null default 1 check (version >= 1),
  entity_count integer not null default 0,
  data_bytes integer not null default 0,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  archived_by uuid
);
create index if not exists ds_drawings_project_idx on public.ds_drawings (project_id) where archived_at is null;
create index if not exists ds_drawings_dept_idx on public.ds_drawings (department_id) where archived_at is null;
create index if not exists ds_drawings_creator_idx on public.ds_drawings (created_by);
create index if not exists ds_drawings_updated_idx on public.ds_drawings (updated_at desc);

-- Named revision snapshots (immutable once written).
create table if not exists public.ds_drawing_revisions (
  id uuid primary key default gen_random_uuid(),
  drawing_id uuid not null references public.ds_drawings(id) on delete restrict,
  revision_no integer not null check (revision_no >= 1),
  label text not null check (char_length(btrim(label)) between 1 and 120),
  data jsonb not null,
  drawing_version integer not null,
  entity_count integer not null default 0,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  unique (drawing_id, revision_no)
);
create index if not exists ds_drawing_revisions_drawing_idx on public.ds_drawing_revisions (drawing_id, revision_no desc);

-- Audit trail of every important action.
create table if not exists public.ds_drawing_events (
  id bigint generated always as identity primary key,
  drawing_id uuid not null references public.ds_drawings(id) on delete restrict,
  action text not null check (action in ('CREATED', 'SAVED', 'RENAMED', 'REVISION', 'ARCHIVED', 'RESTORED')),
  detail jsonb not null default '{}'::jsonb,
  actor uuid,
  at timestamptz not null default now()
);
create index if not exists ds_drawing_events_drawing_idx on public.ds_drawing_events (drawing_id, at desc);

-- ------------------------------------------------------------------------------------------------ access helpers
create or replace function public.ds_studio_department_ids() returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(id), '{}') from public.departments where code in ('INTERIOR', 'RND');
$$;

-- Who may open the Design Studio at all: Management / super admin, or anyone who can open Interior Projects or Product Design/R&D.
create or replace function public.ds_can_use_studio() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    coalesce(public.staff_is_management(), false) or coalesce(public.staff_is_super_admin(), false)
    or exists (select 1 from unnest(public.ds_studio_department_ids()) d where public.can_view_department(auth.uid(), d))
  );
$$;

create or replace function public.ds_can_access_project(p_project uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and p_project is not null
    and (coalesce(public.interior_is_org_wide(), false) or coalesce(public.interior_is_project_member(p_project), false));
$$;

-- Read / edit one drawing.
create or replace function public.ds_can_access_drawing(p_drawing uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.ds_drawings d
    where d.id = p_drawing and auth.uid() is not null and (
      case when d.project_id is not null then public.ds_can_access_project(d.project_id)
      else d.created_by = auth.uid()
        or coalesce(public.staff_is_management(), false) or coalesce(public.staff_is_super_admin(), false)
        or (public.ds_can_use_studio() and public.can_view_department(auth.uid(), d.department_id))
      end)
  );
$$;

-- Validate a drawing document (shape + size). Detailed geometry validation happens in the app; the server refuses anything
-- that is not a Design Studio document or is unreasonably large.
create or replace function public.ds_check_data(p_data jsonb) returns integer
language plpgsql immutable set search_path = public as $$
declare n integer;
begin
  if p_data is null or jsonb_typeof(p_data) <> 'object' then raise exception 'The drawing data is missing or damaged.'; end if;
  if coalesce(p_data->>'schema', '') <> 'mds-1' then raise exception 'This is not a Mood Design Studio drawing (format %).', coalesce(p_data->>'schema', 'unknown'); end if;
  if jsonb_typeof(p_data->'entities') <> 'object' or jsonb_typeof(p_data->'order') <> 'array' or jsonb_typeof(p_data->'layers') <> 'array' then
    raise exception 'The drawing data is incomplete (entities, order and layers are required).';
  end if;
  if jsonb_array_length(p_data->'layers') < 1 then raise exception 'A drawing needs at least one layer.'; end if;
  n := jsonb_array_length(p_data->'order');
  if n > 200000 then raise exception 'A drawing can hold up to 200,000 objects (this one has %).', n; end if;
  if pg_column_size(p_data) > 30 * 1024 * 1024 then raise exception 'The drawing is too large to save (over 30 MB). Split it into several drawings.'; end if;
  return n;
end $$;

-- ------------------------------------------------------------------------------------------------ RLS (read only; writes go through the functions below)
alter table public.ds_drawings enable row level security;
alter table public.ds_drawing_revisions enable row level security;
alter table public.ds_drawing_events enable row level security;

drop policy if exists ds_drawings_select on public.ds_drawings;
create policy ds_drawings_select on public.ds_drawings for select to authenticated using (public.ds_can_access_drawing(id));
drop policy if exists ds_drawing_revisions_select on public.ds_drawing_revisions;
create policy ds_drawing_revisions_select on public.ds_drawing_revisions for select to authenticated using (public.ds_can_access_drawing(drawing_id));
drop policy if exists ds_drawing_events_select on public.ds_drawing_events;
create policy ds_drawing_events_select on public.ds_drawing_events for select to authenticated using (public.ds_can_access_drawing(drawing_id));

revoke all on public.ds_drawings, public.ds_drawing_revisions, public.ds_drawing_events from public, anon, authenticated;
grant select on public.ds_drawings, public.ds_drawing_revisions, public.ds_drawing_events to authenticated;

-- List without the heavy `data` column, with project and people names.
create or replace view public.ds_drawing_list with (security_invoker = true) as
  select d.id, d.name, d.project_id, p.project_code, p.customer as project_customer, d.department_id, dep.code as department_code,
         d.version, d.entity_count, d.data_bytes, d.created_by, cu.full_name as created_by_name, d.created_at,
         d.updated_by, uu.full_name as updated_by_name, d.updated_at, d.archived_at,
         (select max(r.revision_no) from public.ds_drawing_revisions r where r.drawing_id = d.id) as latest_revision
  from public.ds_drawings d
  left join public.projects p on p.id = d.project_id
  left join public.departments dep on dep.id = d.department_id
  left join public.user_profiles cu on cu.id = d.created_by
  left join public.user_profiles uu on uu.id = d.updated_by;
revoke all on public.ds_drawing_list from public, anon;
grant select on public.ds_drawing_list to authenticated;

-- ------------------------------------------------------------------------------------------------ functions
create or replace function public.ds_create_drawing(p_name text, p_project_id uuid, p_data jsonb)
returns public.ds_drawings
language plpgsql security definer set search_path = public as $$
declare n integer; v_dept uuid; r public.ds_drawings;
begin
  if auth.uid() is null then raise exception 'Please sign in again.'; end if;
  if not public.ds_can_use_studio() and (p_project_id is null or not public.ds_can_access_project(p_project_id)) then
    raise exception 'You do not have access to Mood Design Studio.';
  end if;
  if p_project_id is not null then
    if not exists (select 1 from public.projects where id = p_project_id) then raise exception 'That project does not exist.'; end if;
    if not public.ds_can_access_project(p_project_id) then raise exception 'You are not a member of that project.'; end if;
  end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 120 then raise exception 'Give the drawing a name (up to 120 characters).'; end if;
  n := public.ds_check_data(p_data);
  -- department of the drawing: Interior for project drawings, otherwise the creator's own studio department (or Interior)
  v_dept := case when p_project_id is not null then (select id from public.departments where code = 'INTERIOR')
                 else coalesce((select department_id from public.user_profiles where id = auth.uid()
                                and department_id = any (public.ds_studio_department_ids())),
                               (select id from public.departments where code = 'INTERIOR')) end;
  insert into public.ds_drawings (project_id, department_id, name, data, entity_count, data_bytes, created_by, updated_by)
  values (p_project_id, v_dept, btrim(p_name), p_data, n, pg_column_size(p_data), auth.uid(), auth.uid())
  returning * into r;
  insert into public.ds_drawing_events (drawing_id, action, detail, actor) values (r.id, 'CREATED', jsonb_build_object('name', r.name, 'project_id', p_project_id), auth.uid());
  return r;
end $$;

-- Save with optimistic concurrency. Returns the new version. If someone else saved first, raises DS_CONFLICT.
create or replace function public.ds_save_drawing(p_id uuid, p_expected_version integer, p_data jsonb)
returns table (version integer, updated_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare n integer; cur public.ds_drawings;
begin
  if auth.uid() is null then raise exception 'Please sign in again.'; end if;
  select * into cur from public.ds_drawings d where d.id = p_id for update;
  if not found or not public.ds_can_access_drawing(p_id) then raise exception 'Drawing not found, or you do not have access to it.'; end if;
  if cur.archived_at is not null then raise exception 'This drawing has been archived and cannot be changed.'; end if;
  if cur.version <> p_expected_version then
    raise exception 'DS_CONFLICT: % saved a newer version of this drawing (version %) while you were editing.',
      coalesce((select full_name from public.user_profiles where id = cur.updated_by), 'Someone'), cur.version;
  end if;
  n := public.ds_check_data(p_data);
  update public.ds_drawings d set data = p_data, version = d.version + 1, entity_count = n, data_bytes = pg_column_size(p_data),
    updated_by = auth.uid(), updated_at = now()
  where d.id = p_id returning d.version, d.updated_at into version, updated_at;
  -- one SAVED event per person per drawing per 10 minutes is enough for the audit trail (autosave runs often)
  if not exists (select 1 from public.ds_drawing_events e where e.drawing_id = p_id and e.action = 'SAVED' and e.actor = auth.uid() and e.at > now() - interval '10 minutes') then
    insert into public.ds_drawing_events (drawing_id, action, detail, actor) values (p_id, 'SAVED', jsonb_build_object('version', version, 'objects', n), auth.uid());
  end if;
  return next;
end $$;

create or replace function public.ds_rename_drawing(p_id uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare old text;
begin
  if not public.ds_can_access_drawing(p_id) then raise exception 'Drawing not found, or you do not have access to it.'; end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 120 then raise exception 'Give the drawing a name (up to 120 characters).'; end if;
  select name into old from public.ds_drawings where id = p_id and archived_at is null;
  if old is null then raise exception 'This drawing has been archived.'; end if;
  update public.ds_drawings set name = btrim(p_name), updated_at = now(), updated_by = auth.uid() where id = p_id;
  insert into public.ds_drawing_events (drawing_id, action, detail, actor) values (p_id, 'RENAMED', jsonb_build_object('from', old, 'to', btrim(p_name)), auth.uid());
end $$;

-- Snapshot the last SAVED version as a named revision. The app saves first, then calls this with the version it saved.
create or replace function public.ds_create_revision(p_id uuid, p_label text, p_version integer)
returns public.ds_drawing_revisions
language plpgsql security definer set search_path = public as $$
declare cur public.ds_drawings; r public.ds_drawing_revisions;
begin
  if not public.ds_can_access_drawing(p_id) then raise exception 'Drawing not found, or you do not have access to it.'; end if;
  if char_length(btrim(coalesce(p_label, ''))) not between 1 and 120 then raise exception 'Give the revision a name (up to 120 characters).'; end if;
  select * into cur from public.ds_drawings where id = p_id for update;
  if cur.archived_at is not null then raise exception 'This drawing has been archived.'; end if;
  if cur.version <> p_version then raise exception 'DS_CONFLICT: the drawing changed (version %) before the revision was recorded. Save again first.', cur.version; end if;
  insert into public.ds_drawing_revisions (drawing_id, revision_no, label, data, drawing_version, entity_count, created_by)
  values (p_id, coalesce((select max(revision_no) from public.ds_drawing_revisions where drawing_id = p_id), 0) + 1, btrim(p_label), cur.data, cur.version, cur.entity_count, auth.uid())
  returning * into r;
  insert into public.ds_drawing_events (drawing_id, action, detail, actor) values (p_id, 'REVISION', jsonb_build_object('revision_no', r.revision_no, 'label', r.label, 'version', cur.version), auth.uid());
  return r;
end $$;

-- Archive (never hard-delete): the creator, Management / super admin, or the project's org-wide Interior roles.
create or replace function public.ds_archive_drawing(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare cur public.ds_drawings;
begin
  select * into cur from public.ds_drawings where id = p_id;
  if not found or not public.ds_can_access_drawing(p_id) then raise exception 'Drawing not found, or you do not have access to it.'; end if;
  if not (cur.created_by = auth.uid() or coalesce(public.staff_is_management(), false) or coalesce(public.staff_is_super_admin(), false)
          or (cur.project_id is not null and coalesce(public.interior_is_org_wide(), false))) then
    raise exception 'Only the person who created this drawing or Management can archive it.';
  end if;
  update public.ds_drawings set archived_at = now(), archived_by = auth.uid() where id = p_id and archived_at is null;
  insert into public.ds_drawing_events (drawing_id, action, actor) values (p_id, 'ARCHIVED', auth.uid());
end $$;

create or replace function public.ds_restore_drawing(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.ds_can_access_drawing(p_id) then raise exception 'Drawing not found, or you do not have access to it.'; end if;
  if not (coalesce(public.staff_is_management(), false) or coalesce(public.staff_is_super_admin(), false)
          or (select created_by from public.ds_drawings where id = p_id) = auth.uid()) then
    raise exception 'Only the person who created this drawing or Management can restore it.';
  end if;
  update public.ds_drawings set archived_at = null, archived_by = null where id = p_id;
  insert into public.ds_drawing_events (drawing_id, action, actor) values (p_id, 'RESTORED', auth.uid());
end $$;

-- Projects the caller may attach a drawing to (id, code, customer).
create or replace function public.ds_my_projects()
returns table (id uuid, project_code text, customer text, stage text)
language sql stable security definer set search_path = public as $$
  select p.id, p.project_code, p.customer, p.stage from public.projects p
  where coalesce(p.archived, false) = false and coalesce(p.is_test_data, false) = false and public.ds_can_access_project(p.id)
  order by p.updated_at desc nulls last limit 500;
$$;

revoke all on function public.ds_studio_department_ids(), public.ds_can_use_studio(), public.ds_can_access_project(uuid), public.ds_can_access_drawing(uuid),
  public.ds_check_data(jsonb), public.ds_create_drawing(text, uuid, jsonb), public.ds_save_drawing(uuid, integer, jsonb), public.ds_rename_drawing(uuid, text),
  public.ds_create_revision(uuid, text, integer), public.ds_archive_drawing(uuid), public.ds_restore_drawing(uuid), public.ds_my_projects() from public, anon;
grant execute on function public.ds_can_use_studio(), public.ds_can_access_drawing(uuid), public.ds_create_drawing(text, uuid, jsonb),
  public.ds_save_drawing(uuid, integer, jsonb), public.ds_rename_drawing(uuid, text), public.ds_create_revision(uuid, text, integer),
  public.ds_archive_drawing(uuid), public.ds_restore_drawing(uuid), public.ds_my_projects() to authenticated;
