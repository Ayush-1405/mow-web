-- v3_37 Edit project (Interior): only admins (Management / Super Admin) and the Interior Department Head may edit the customer,
-- location, project value, dates and team; a project member keeps editing remarks/location as before but can no longer change the
-- project value directly; a head of a department outside Interior's scope cannot edit. Own fixtures; ALWAYS rolls back.
do $t$
declare
  v_log text := ''; msg text; n int; d_int uuid; d_other uuid; r_emp uuid; r_head uuid; r_mgmt uuid; prj uuid;
  pf_member uuid; pf_lead2 uuid;
  u_mgmt uuid := gen_random_uuid(); u_ihead uuid := gen_random_uuid(); u_ohead uuid := gen_random_uuid(); u_member uuid := gen_random_uuid();
begin
  create function public.zz_chk(p_log text, p_name text, p_ok boolean) returns text language sql immutable as $f$
    select p_log || case when coalesce(p_ok, false) then 'PASS  ' else 'FAIL  ' end || p_name || E'\n' $f$;
  create function public.zz_as(p_user uuid) returns void language plpgsql as $f$
    begin perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal1')::text, true); end $f$;
  -- edit as p_user; null when it worked, else the error text
  create function public.zz_edit(p_user uuid, p_id uuid, p_customer text, p_value numeric, p_start date, p_due date, p_lead uuid, p_asst uuid)
  returns text language plpgsql as $f$
    begin
      perform public.zz_as(p_user);
      set local role authenticated;
      perform public.interior_edit_project(p_id, p_customer, 'ZZ Site', p_value, p_start, p_due, p_lead, p_asst);
      reset role;
      return null;
    exception when others then
      reset role;
      return sqlerrm;
    end $f$;
  -- a direct table update as p_user (what the old screens do); null when it worked, else the error text; '0 rows' when RLS hid the row
  create function public.zz_direct(p_user uuid, p_id uuid, p_sql text) returns text language plpgsql as $f$
    declare k int;
    begin
      perform public.zz_as(p_user);
      set local role authenticated;
      execute format(p_sql, p_id);
      get diagnostics k = row_count;
      reset role;
      return case when k = 0 then '0 rows' else null end;
    exception when others then
      reset role;
      return sqlerrm;
    end $f$;
  create function public.zz_can(p_user uuid) returns boolean language plpgsql as $f$
    declare b boolean;
    begin
      perform public.zz_as(p_user);
      set local role authenticated;
      b := public.interior_can_edit_project();
      reset role;
      return b;
    end $f$;

  select id into r_emp from roles where code = 'employee';
  select id into r_head from roles where code = 'dept_head';
  select id into r_mgmt from roles where code = 'management';
  select id into d_int from departments where code = 'INTERIOR' limit 1;
  -- a department that is NOT in Interior's head scope (not Interior, not its group, not its child)
  select d.id into d_other from departments d
   where d.id <> d_int
     and coalesce(d.parent_department_id, '00000000-0000-0000-0000-000000000000') <> d_int
     and (d.department_group_id is null
          or d.department_group_id is distinct from (select department_group_id from departments where id = d_int))
   order by d.code limit 1;

  insert into auth.users (id, email, aud, role) select u, 'zz-' || u || '@test.invalid', 'authenticated', 'authenticated'
    from unnest(array[u_mgmt, u_ihead, u_ohead, u_member]) u;
  insert into user_profiles (id, employee_code, full_name, role_id, department_id, phone, must_change_password, is_active) values
    (u_mgmt,   'ZZ-PE-M', 'ZZ Management',     r_mgmt, d_int,   '9888880301', false, true),
    (u_ihead,  'ZZ-PE-H', 'ZZ Interior Head',  r_head, d_int,   '9888880302', false, true),
    (u_ohead,  'ZZ-PE-O', 'ZZ Other Head',     r_head, d_other, '9888880303', false, true),
    (u_member, 'ZZ-PE-E', 'ZZ Interior Staff', r_emp,  d_int,   '9888880304', false, true);
  -- the user_profiles insert already provisions the matching Interior profiles row
  select id into pf_member from profiles where auth_id = u_member;
  if pf_member is null then
    insert into profiles (auth_id, name, role) values (u_member, 'ZZ Member', 'designer') returning id into pf_member;
  end if;
  insert into profiles (name, role) values ('ZZ Lead Two', 'pm') returning id into pf_lead2;

  insert into projects (project_code, customer, location, project_value, stage, lead_executive_id, start_date, due_date, archived)
  values ('ZZ-PE-1', 'ZZ Customer', 'ZZ Old site', 0, 'Design', pf_member, date '2026-12-01', date '2027-01-25', false)
  returning id into prj;

  v_log := public.zz_chk(v_log, 'precondition: found a department outside Interior''s head scope', d_other is not null);
  v_log := public.zz_chk(v_log, 'Management can edit projects', public.zz_can(u_mgmt));
  v_log := public.zz_chk(v_log, 'Interior Department Head can edit projects', public.zz_can(u_ihead));
  v_log := public.zz_chk(v_log, 'head of another department cannot', not public.zz_can(u_ohead));
  v_log := public.zz_chk(v_log, 'ordinary Interior staff cannot', not public.zz_can(u_member));

  -- project member: old behaviour kept for plain fields, value locked
  msg := public.zz_direct(u_member, prj, 'update public.projects set remarks = ''ZZ note'', location = ''ZZ New site'' where id = %L');
  v_log := public.zz_chk(v_log, 'project member can still save remarks/location (' || coalesce(msg, 'worked') || ')', msg is null);
  msg := public.zz_direct(u_member, prj, 'update public.projects set project_value = 999 where id = %L');
  v_log := public.zz_chk(v_log, 'project member cannot change project value directly (' || coalesce(msg, 'it worked') || ')', msg ilike '%Department Head%');
  msg := public.zz_direct(u_member, prj, 'update public.projects set due_date = date ''2030-01-01'' where id = %L');
  v_log := public.zz_chk(v_log, 'project member cannot change the due date directly', msg is not null);
  msg := public.zz_edit(u_member, prj, 'ZZ Customer', 500000, date '2026-12-01', date '2027-01-25', pf_member, null);
  v_log := public.zz_chk(v_log, 'project member cannot use Edit project (' || coalesce(msg, 'it worked') || ')', msg is not null);
  msg := public.zz_edit(u_ohead, prj, 'ZZ Customer', 500000, date '2026-12-01', date '2027-01-25', pf_member, null);
  v_log := public.zz_chk(v_log, 'head of another department cannot use Edit project', msg is not null);
  v_log := public.zz_chk(v_log, '... and the value is still 0', (select project_value from projects where id = prj) = 0);

  -- validation
  msg := public.zz_edit(u_ihead, prj, 'ZZ Customer', -5, date '2026-12-01', date '2027-01-25', pf_member, null);
  v_log := public.zz_chk(v_log, 'negative value refused (' || coalesce(msg, 'it worked') || ')', msg ilike '%0 or more%');
  msg := public.zz_edit(u_ihead, prj, '   ', 500000, date '2026-12-01', date '2027-01-25', pf_member, null);
  v_log := public.zz_chk(v_log, 'empty customer refused', msg ilike '%customer%');
  msg := public.zz_edit(u_ihead, prj, 'ZZ Customer', 500000, date '2027-02-01', date '2027-01-25', pf_member, null);
  v_log := public.zz_chk(v_log, 'due date before start refused', msg ilike '%due date%');
  msg := public.zz_edit(u_ihead, prj, 'ZZ Customer', 500000, date '2026-12-01', date '2027-01-25', pf_member, pf_member);
  v_log := public.zz_chk(v_log, 'assistant same as lead refused', msg ilike '%different person%');
  msg := public.zz_edit(u_ihead, prj, 'ZZ Customer', 500000, date '2026-12-01', date '2027-01-25', null, null);
  v_log := public.zz_chk(v_log, 'lead executive required', msg ilike '%lead executive%');

  -- the Interior head edits
  msg := public.zz_edit(u_ihead, prj, ' ZZ Customer Renamed ', 1250000.555, date '2026-12-01', date '2027-02-15', pf_member, pf_lead2);
  v_log := public.zz_chk(v_log, 'Interior Department Head CAN edit (' || coalesce(msg, 'worked') || ')', msg is null);
  v_log := public.zz_chk(v_log, 'values saved (value rounded to paise, customer trimmed, new due date, assistant set)',
    exists (select 1 from projects where id = prj and project_value = 1250000.56 and customer = 'ZZ Customer Renamed'
            and due_date = date '2027-02-15' and executive_assistant_id = pf_lead2 and location = 'ZZ Site' and last_update = current_date));
  v_log := public.zz_chk(v_log, 'Activity History records old -> new value and who did it',
    exists (select 1 from interior_pilot_audit_log where project_id = prj and action = 'edit_project' and performed_by = u_ihead
            and (detail -> 'project_value' ->> 0)::numeric = 0 and (detail -> 'project_value' ->> 1)::numeric = 1250000.56
            and detail ? 'customer' and detail ? 'due_date' and not detail ? 'start_date'));

  -- management edits the lead
  msg := public.zz_edit(u_mgmt, prj, 'ZZ Customer Renamed', 1300000, date '2026-12-01', date '2027-02-15', pf_lead2, null);
  v_log := public.zz_chk(v_log, 'Management CAN edit and change the lead executive (' || coalesce(msg, 'worked') || ')', msg is null
    and exists (select 1 from projects where id = prj and lead_executive_id = pf_lead2 and project_manager_id = pf_lead2 and executive_assistant_id is null));

  -- saving without changes adds no history row
  select count(*) into n from interior_pilot_audit_log where project_id = prj;
  msg := public.zz_edit(u_mgmt, prj, 'ZZ Customer Renamed', 1300000, date '2026-12-01', date '2027-02-15', pf_lead2, null);
  v_log := public.zz_chk(v_log, 'saving with no changes adds no history row', msg is null
    and (select count(*) from interior_pilot_audit_log where project_id = prj) = n);

  v_log := public.zz_chk(v_log, 'signed-out visitors cannot call it',
    not has_function_privilege('anon', 'public.interior_edit_project(uuid, text, text, numeric, date, date, uuid, uuid)', 'execute'));

  raise exception E'\n%', v_log;
end $t$;
