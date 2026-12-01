-- mvp_pilot_design_studio_storage_v3_38
-- Mood Design Studio: store drawings COMPRESSED.
--
-- Why: an imported working drawing (77,700 objects, 17 MB of JSON) could not be saved — turning 17 MB of text into jsonb
-- on the live database took 10–52 s, far over the 8 s limit for signed-in requests ("canceling statement due to
-- statement timeout"). Measured on the live database in rolled-back transactions on 2026-12-01.
--
-- Now: the browser gzips the drawing (built-in CompressionStream; ~5–8x smaller) and sends it base64-encoded. The server
-- checks access, version, gzip header and size limits, and stores the bytes as they are — no JSON parsing on the server.
-- Loading returns the same bytes; the browser unpacks them and validates every object (validateDocument), as before.
--
-- Compatibility: the old jsonb functions keep working (a browser still running the previous app version); a jsonb save
-- clears the compressed copy and a compressed save clears the jsonb copy, so each drawing has exactly one current copy.
-- No existing data is changed.

alter table public.ds_drawings add column if not exists data_gz bytea;
alter table public.ds_drawings alter column data drop not null;
alter table public.ds_drawing_revisions add column if not exists data_gz bytea;
alter table public.ds_drawing_revisions alter column data drop not null;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ds_drawings_has_data') then
    alter table public.ds_drawings add constraint ds_drawings_has_data check (data is not null or data_gz is not null);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'ds_drawing_revisions_has_data') then
    alter table public.ds_drawing_revisions add constraint ds_drawing_revisions_has_data check (data is not null or data_gz is not null);
  end if;
end $$;

-- Check a compressed drawing from the browser; returns the bytes to store.
create or replace function public.ds_check_gz(p_b64 text, p_entity_count integer, p_raw_bytes bigint) returns bytea
language plpgsql immutable set search_path = public as $$
declare v bytea;
begin
  if p_b64 is null or length(p_b64) < 24 then raise exception 'The drawing data is missing or damaged.'; end if;
  if length(p_b64) > 34 * 1024 * 1024 then raise exception 'The drawing is too large to save (over 25 MB compressed). Split it into several drawings.'; end if;
  begin
    v := decode(p_b64, 'base64');
  exception when others then
    raise exception 'The drawing data is damaged (not readable).';
  end;
  -- gzip header: 1f 8b 08
  if length(v) < 18 or get_byte(v, 0) <> 31 or get_byte(v, 1) <> 139 or get_byte(v, 2) <> 8 then
    raise exception 'The drawing data is not in the expected compressed format.';
  end if;
  if p_entity_count is null or p_entity_count < 0 then raise exception 'The drawing data is incomplete (object count missing).'; end if;
  if p_entity_count > 200000 then raise exception 'A drawing can hold up to 200,000 objects (this one has %).', p_entity_count; end if;
  if p_raw_bytes is null or p_raw_bytes < 1 or p_raw_bytes > 150 * 1024 * 1024 then
    raise exception 'The drawing is too large to save (over 150 MB unpacked). Split it into several drawings.';
  end if;
  return v;
end $$;

create or replace function public.ds_create_drawing_gz(p_name text, p_project_id uuid, p_data_b64 text, p_entity_count integer, p_raw_bytes bigint)
returns table (id uuid, version integer)
language plpgsql security definer set search_path = public as $$
declare v bytea; v_dept uuid; r public.ds_drawings;
begin
  if auth.uid() is null then raise exception 'Please sign in again.'; end if;
  if not public.ds_can_use_studio() and (p_project_id is null or not public.ds_can_access_project(p_project_id)) then
    raise exception 'You do not have access to Mood Design Studio.';
  end if;
  if p_project_id is not null then
    if not exists (select 1 from public.projects where projects.id = p_project_id) then raise exception 'That project does not exist.'; end if;
    if not public.ds_can_access_project(p_project_id) then raise exception 'You are not a member of that project.'; end if;
  end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 120 then raise exception 'Give the drawing a name (up to 120 characters).'; end if;
  v := public.ds_check_gz(p_data_b64, p_entity_count, p_raw_bytes);
  v_dept := case when p_project_id is not null then (select d.id from public.departments d where d.code = 'INTERIOR')
                 else coalesce((select up.department_id from public.user_profiles up where up.id = auth.uid()
                                and up.department_id = any (public.ds_studio_department_ids())),
                               (select d.id from public.departments d where d.code = 'INTERIOR')) end;
  insert into public.ds_drawings (project_id, department_id, name, data, data_gz, entity_count, data_bytes, created_by, updated_by)
  values (p_project_id, v_dept, btrim(p_name), null, v, p_entity_count, least(p_raw_bytes, 2147483647)::integer, auth.uid(), auth.uid())
  returning * into r;
  insert into public.ds_drawing_events (drawing_id, action, detail, actor)
  values (r.id, 'CREATED', jsonb_build_object('name', r.name, 'project_id', p_project_id, 'objects', p_entity_count), auth.uid());
  id := r.id; version := r.version;
  return next;
end $$;

create or replace function public.ds_save_drawing_gz(p_id uuid, p_expected_version integer, p_data_b64 text, p_entity_count integer, p_raw_bytes bigint)
returns table (version integer, updated_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare v bytea; cur public.ds_drawings;
begin
  if auth.uid() is null then raise exception 'Please sign in again.'; end if;
  select * into cur from public.ds_drawings d where d.id = p_id for update;
  if not found or not public.ds_can_access_drawing(p_id) then raise exception 'Drawing not found, or you do not have access to it.'; end if;
  if cur.archived_at is not null then raise exception 'This drawing has been archived and cannot be changed.'; end if;
  if cur.version <> p_expected_version then
    raise exception 'DS_CONFLICT: % saved a newer version of this drawing (version %) while you were editing.',
      coalesce((select full_name from public.user_profiles where user_profiles.id = cur.updated_by), 'Someone'), cur.version;
  end if;
  v := public.ds_check_gz(p_data_b64, p_entity_count, p_raw_bytes);
  update public.ds_drawings d set data = null, data_gz = v, version = d.version + 1, entity_count = p_entity_count,
    data_bytes = least(p_raw_bytes, 2147483647)::integer, updated_by = auth.uid(), updated_at = now()
  where d.id = p_id returning d.version, d.updated_at into version, updated_at;
  if not exists (select 1 from public.ds_drawing_events e where e.drawing_id = p_id and e.action = 'SAVED' and e.actor = auth.uid() and e.at > now() - interval '10 minutes') then
    insert into public.ds_drawing_events (drawing_id, action, detail, actor) values (p_id, 'SAVED', jsonb_build_object('version', version, 'objects', p_entity_count), auth.uid());
  end if;
  return next;
end $$;

-- encode(..., 'base64') wraps lines every 76 characters; the line breaks are removed so the browser gets plain base64.
-- Load a drawing: exactly one of data (older jsonb drawings) / data_b64 (compressed) is filled.
create or replace function public.ds_load_drawing(p_id uuid)
returns table (id uuid, name text, project_id uuid, department_id uuid, version integer, updated_at timestamptz, updated_by uuid,
               archived_at timestamptz, project_code text, project_customer text, data jsonb, data_b64 text)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.ds_can_access_drawing(p_id) then raise exception 'Drawing not found, or you do not have access to it.'; end if;
  return query
    select d.id, d.name, d.project_id, d.department_id, d.version, d.updated_at, d.updated_by, d.archived_at,
           p.project_code, p.customer, d.data, case when d.data_gz is null then null else translate(encode(d.data_gz, 'base64'), chr(10), '') end
    from public.ds_drawings d left join public.projects p on p.id = d.project_id
    where d.id = p_id;
end $$;

create or replace function public.ds_load_revision(p_id uuid)
returns table (id uuid, drawing_id uuid, revision_no integer, label text, drawing_version integer, created_at timestamptz, data jsonb, data_b64 text)
language plpgsql stable security definer set search_path = public as $$
declare v_drawing uuid;
begin
  select r.drawing_id into v_drawing from public.ds_drawing_revisions r where r.id = p_id;
  if v_drawing is null or auth.uid() is null or not public.ds_can_access_drawing(v_drawing) then raise exception 'Revision not found.'; end if;
  return query
    select r.id, r.drawing_id, r.revision_no, r.label, r.drawing_version, r.created_at, r.data,
           case when r.data_gz is null then null else translate(encode(r.data_gz, 'base64'), chr(10), '') end
    from public.ds_drawing_revisions r where r.id = p_id;
end $$;

-- Old jsonb save: also clear the compressed copy so the newest save is the one that loads.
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
  update public.ds_drawings d set data = p_data, data_gz = null, version = d.version + 1, entity_count = n, data_bytes = pg_column_size(p_data),
    updated_by = auth.uid(), updated_at = now()
  where d.id = p_id returning d.version, d.updated_at into version, updated_at;
  if not exists (select 1 from public.ds_drawing_events e where e.drawing_id = p_id and e.action = 'SAVED' and e.actor = auth.uid() and e.at > now() - interval '10 minutes') then
    insert into public.ds_drawing_events (drawing_id, action, detail, actor) values (p_id, 'SAVED', jsonb_build_object('version', version, 'objects', n), auth.uid());
  end if;
  return next;
end $$;

-- Revisions copy whichever copy the drawing has.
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
  insert into public.ds_drawing_revisions (drawing_id, revision_no, label, data, data_gz, drawing_version, entity_count, created_by)
  values (p_id, coalesce((select max(revision_no) from public.ds_drawing_revisions where drawing_id = p_id), 0) + 1, btrim(p_label),
          cur.data, cur.data_gz, cur.version, cur.entity_count, auth.uid())
  returning * into r;
  insert into public.ds_drawing_events (drawing_id, action, detail, actor) values (p_id, 'REVISION', jsonb_build_object('revision_no', r.revision_no, 'label', r.label, 'version', cur.version), auth.uid());
  -- the caller only needs the revision's number and id; do not send the whole drawing back over the network
  r.data := null; r.data_gz := null;
  return r;
end $$;

revoke all on function public.ds_check_gz(text, integer, bigint), public.ds_create_drawing_gz(text, uuid, text, integer, bigint),
  public.ds_save_drawing_gz(uuid, integer, text, integer, bigint), public.ds_load_drawing(uuid), public.ds_load_revision(uuid) from public, anon;
grant execute on function public.ds_create_drawing_gz(text, uuid, text, integer, bigint), public.ds_save_drawing_gz(uuid, integer, text, integer, bigint),
  public.ds_load_drawing(uuid), public.ds_load_revision(uuid) to authenticated;
