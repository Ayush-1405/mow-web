-- mvp_pilot_interior_project_edit_v3_37
-- "Edit project" on the Interior project page, for admins and the Interior Department Head ONLY.
--
-- Editable here: customer, location, project value, start date, due date, lead executive, executive assistant.
-- Stage / design freeze keep their own flow (Project Timeline tab) and are NOT editable here.
--
-- Who may edit (interior_can_edit_project):
--   * Management family (management / director / ...) and Super Admin (sysadmin)
--   * Department Head (dept_head) whose HOD scope includes INTERIOR
--   * legacy Interior 'head' / 'director' in the external profiles table (the Interior head before staff roles existed)
--
-- Before this round the projects_update_scoped RLS let any project member update ANY column, including project_value.
-- A BEFORE UPDATE guard now refuses changes to the commercial/ownership columns (customer, project_value, due_date,
-- lead_executive_id, executive_assistant_id) from anyone else. Location / start date / next action / remarks etc.
-- stay editable by project members exactly as before (Project Details save). Server-side jobs with no signed-in user
-- (auth.uid() is null: migrations, the release worker, service role) are not affected.

create or replace function public.interior_can_edit_project()
returns boolean
language sql stable security definer set search_path to 'public' as $function$
  select coalesce(
    public.staff_is_management()
    or public.staff_is_super_admin()
    or (public.staff_is_dept_head() and public.staff_dept_in_hod_scope((select id from public.departments where code = 'INTERIOR')))
    or (
      public.staff_current_department_id() = (select id from public.departments where code = 'INTERIOR')
      and public.current_user_role() in ('head', 'director')
    ),
  false);
$function$;

grant execute on function public.interior_can_edit_project() to authenticated;

-- ---------------------------------------------------------------------
-- Guard: protected columns change only for the people above.
-- ---------------------------------------------------------------------
create or replace function public.trg_projects_guard_protected_fields()
returns trigger
language plpgsql security definer set search_path to 'public' as $function$
begin
  if auth.uid() is null then
    return new;   -- server-side job, not a signed-in user
  end if;
  if (new.customer is distinct from old.customer
      or new.project_value is distinct from old.project_value
      or new.due_date is distinct from old.due_date
      or new.lead_executive_id is distinct from old.lead_executive_id
      or new.executive_assistant_id is distinct from old.executive_assistant_id)
     and not public.interior_can_edit_project() then
    raise exception 'Only an admin or the Interior Department Head can change the customer, project value, due date or project team'
      using errcode = '42501';
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_projects_guard_protected_fields on public.projects;
create trigger trg_projects_guard_protected_fields
  before update on public.projects
  for each row execute function public.trg_projects_guard_protected_fields();

-- ---------------------------------------------------------------------
-- The edit itself.
-- ---------------------------------------------------------------------
create or replace function public.interior_edit_project(
  p_project_id uuid,
  p_customer text,
  p_location text,
  p_project_value numeric,
  p_start_date date,
  p_due_date date,
  p_lead_executive_id uuid,
  p_executive_assistant_id uuid
)
returns public.projects
language plpgsql security definer set search_path to 'public' as $function$
declare
  v_old public.projects;
  v_new public.projects;
  v_changes jsonb := '{}'::jsonb;
begin
  if auth.uid() is null or not public.interior_can_edit_project() then
    raise exception 'Only an admin or the Interior Department Head can edit project details' using errcode = '42501';
  end if;

  select * into v_old from public.projects where id = p_project_id and archived = false for update;
  if not found then
    raise exception 'Project not found';
  end if;

  if nullif(btrim(coalesce(p_customer, '')), '') is null then
    raise exception 'Customer name is required';
  end if;
  if p_project_value is null or p_project_value < 0 then
    raise exception 'Project value must be 0 or more';
  end if;
  if p_project_value > 1000000000 then
    raise exception 'Project value looks too large — please check it';
  end if;
  if p_start_date is not null and p_due_date is not null and p_due_date < p_start_date then
    raise exception 'Due date cannot be before the start date';
  end if;
  if p_lead_executive_id is null then
    raise exception 'Lead executive is required';
  end if;
  if not exists (select 1 from public.profiles where id = p_lead_executive_id) then
    raise exception 'Lead executive not found';
  end if;
  if p_executive_assistant_id is not null and not exists (select 1 from public.profiles where id = p_executive_assistant_id) then
    raise exception 'Executive assistant not found';
  end if;
  if p_executive_assistant_id is not null and p_executive_assistant_id = p_lead_executive_id then
    raise exception 'Executive assistant must be a different person from the lead executive';
  end if;

  update public.projects set
    customer = btrim(p_customer),
    location = nullif(btrim(coalesce(p_location, '')), ''),
    project_value = round(p_project_value, 2),
    start_date = p_start_date,
    due_date = p_due_date,
    lead_executive_id = p_lead_executive_id,
    executive_assistant_id = p_executive_assistant_id,
    last_update = current_date,
    updated_at = now()
  where id = p_project_id
  returning * into v_new;

  -- what changed, old -> new, for Activity History
  if v_old.customer is distinct from v_new.customer then
    v_changes := v_changes || jsonb_build_object('customer', jsonb_build_array(v_old.customer, v_new.customer)); end if;
  if v_old.location is distinct from v_new.location then
    v_changes := v_changes || jsonb_build_object('location', jsonb_build_array(v_old.location, v_new.location)); end if;
  if v_old.project_value is distinct from v_new.project_value then
    v_changes := v_changes || jsonb_build_object('project_value', jsonb_build_array(v_old.project_value, v_new.project_value)); end if;
  if v_old.start_date is distinct from v_new.start_date then
    v_changes := v_changes || jsonb_build_object('start_date', jsonb_build_array(v_old.start_date, v_new.start_date)); end if;
  if v_old.due_date is distinct from v_new.due_date then
    v_changes := v_changes || jsonb_build_object('due_date', jsonb_build_array(v_old.due_date, v_new.due_date)); end if;
  if v_old.lead_executive_id is distinct from v_new.lead_executive_id then
    v_changes := v_changes || jsonb_build_object('lead_executive_id', jsonb_build_array(v_old.lead_executive_id, v_new.lead_executive_id)); end if;
  if v_old.executive_assistant_id is distinct from v_new.executive_assistant_id then
    v_changes := v_changes || jsonb_build_object('executive_assistant_id', jsonb_build_array(v_old.executive_assistant_id, v_new.executive_assistant_id)); end if;

  if v_changes <> '{}'::jsonb then
    insert into public.interior_pilot_audit_log (table_name, record_id, action, detail, project_id)
    values ('projects', p_project_id, 'edit_project', v_changes, p_project_id);
  end if;

  return v_new;
end;
$function$;

revoke all on function public.interior_edit_project(uuid, text, text, numeric, date, date, uuid, uuid) from public, anon;
grant execute on function public.interior_edit_project(uuid, text, text, numeric, date, date, uuid, uuid) to authenticated;
