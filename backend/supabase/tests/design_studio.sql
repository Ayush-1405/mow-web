-- v3_36 Mood Design Studio persistence. Own fixtures (users, project); ALWAYS rolled back by the runner (begin ... rollback).
do $t$
declare
  v_log text := ''; ok boolean; ok_stale boolean; msg text; n int; v int; did uuid; did2 uuid; rid uuid; r record;
  r_emp uuid; r_mgmt uuid; d_int uuid; d_rnd uuid; d_ret uuid; pid uuid := gen_random_uuid();
  u_des uuid := gen_random_uuid(); u_rnd uuid := gen_random_uuid(); u_ret uuid := gen_random_uuid(); u_int2 uuid := gen_random_uuid(); u_mgmt uuid := gen_random_uuid();
  doc jsonb := '{"schema":"mds-1","layers":[{"id":"L0","name":"0"}],"entities":{"e1":{"id":"e1","type":"line","layer":"L0","a":{"x":0,"y":0},"b":{"x":4200,"y":0}}},"order":["e1"]}';
  doc2 jsonb;
begin
  create function public.zz_chk(p_log text, p_name text, p_ok boolean) returns text language sql immutable as $f$
    select p_log || case when coalesce(p_ok, false) then 'PASS  ' else 'FAIL  ' end || p_name || E'\n' $f$;
  create function public.zz_as(p_user uuid) returns void language plpgsql as $f$
    begin perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal1')::text, true); end $f$;

  select id into r_emp from roles where code = 'employee';
  select id into r_mgmt from roles where code = 'management';
  select id into d_int from departments where code = 'INTERIOR';
  select id into d_rnd from departments where code = 'RND';
  select id into d_ret from departments where code = 'RETAIL';
  insert into auth.users (id, email, aud, role) select u, 'zz-' || u || '@test.invalid', 'authenticated', 'authenticated' from unnest(array[u_des, u_rnd, u_ret, u_int2, u_mgmt]) u;
  insert into user_profiles (id, employee_code, full_name, role_id, department_id, phone, must_change_password, is_active) values
    (u_des,  'ZZ-DS-1', 'ZZ Designer',        r_emp,  d_int, '9888880601', false, true),
    (u_rnd,  'ZZ-DS-2', 'ZZ Product Designer', r_emp,  d_rnd, '9888880602', false, true),
    (u_ret,  'ZZ-DS-3', 'ZZ Retail Staff',     r_emp,  d_ret, '9888880603', false, true),
    (u_int2, 'ZZ-DS-4', 'ZZ Other Designer',   r_emp,  d_int, '9888880604', false, true),
    (u_mgmt, 'ZZ-DS-5', 'ZZ Management',       r_mgmt, d_int, '9888880605', false, true);
  -- profiles rows are created by the existing user_profiles sync trigger
  insert into projects (id, project_code, customer, designer_id) values (pid, 'ZZ-DS-P1', 'ZZ Client', (select id from profiles where auth_id = u_des));

  -- 1 who may use the studio
  perform public.zz_as(u_des); set local role authenticated; ok := public.ds_can_use_studio(); reset role;
  v_log := public.zz_chk(v_log, '1  an Interior employee can use the studio', ok);
  perform public.zz_as(u_rnd); set local role authenticated; ok := public.ds_can_use_studio(); reset role;
  v_log := public.zz_chk(v_log, '1  a Product Design/R&D employee can use the studio', ok);
  perform public.zz_as(u_ret); set local role authenticated; ok := not public.ds_can_use_studio(); reset role;
  v_log := public.zz_chk(v_log, '1  a Retail employee cannot', ok);

  -- 2 project drawing by the project's designer
  perform public.zz_as(u_des); set local role authenticated;
  select (public.ds_create_drawing('Ground floor plan', pid, doc)).id into did;
  select version, entity_count into v, n from public.ds_drawings where id = did;
  reset role;
  v_log := public.zz_chk(v_log, '2  the project designer creates a project drawing (version 1, 1 object)', did is not null and v = 1 and n = 1);

  -- 3 a non-member Interior employee (not org-wide) cannot see or save it; retail cannot either
  perform public.zz_as(u_int2); set local role authenticated;
  select count(*) into n from public.ds_drawings where id = did;
  begin perform public.ds_save_drawing(did, 1, doc); ok := false; exception when others then ok := sqlerrm like '%not found%'; end;
  reset role;
  v_log := public.zz_chk(v_log, '3  a designer who is not on the project cannot read it', n = 0);
  v_log := public.zz_chk(v_log, '3  ... nor save over it', ok);
  perform public.zz_as(u_ret); set local role authenticated;
  select count(*) into n from public.ds_drawings;
  begin perform public.ds_create_drawing('x', null, doc); ok := false; exception when others then ok := sqlerrm like '%do not have access%'; end;
  reset role;
  v_log := public.zz_chk(v_log, '3  Retail sees no drawings and cannot create one', n = 0 and ok);
  perform public.zz_as(u_int2); set local role authenticated;
  begin perform public.ds_create_drawing('x', pid, doc); ok := false; exception when others then ok := sqlerrm like '%not a member%'; end;
  reset role;
  v_log := public.zz_chk(v_log, '3  a non-member cannot attach a drawing to that project', ok);

  -- 4 adding them to project_members gives access (existing project rules, nothing new)
  insert into project_members (project_id, profile_id) select pid, id from profiles where auth_id = u_int2;
  perform public.zz_as(u_int2); set local role authenticated; select count(*) into n from public.ds_drawings where id = did; reset role;
  v_log := public.zz_chk(v_log, '4  a project member added through project_members can open it', n = 1);

  -- 5 optimistic concurrency
  doc2 := jsonb_set(doc, '{entities,e1,b,x}', '5000');
  perform public.zz_as(u_des); set local role authenticated;
  select s.version into v from public.ds_save_drawing(did, 1, doc2) s;
  reset role;
  v_log := public.zz_chk(v_log, '5  save with the right version -> version 2', v = 2);
  perform public.zz_as(u_int2); set local role authenticated;
  begin perform public.ds_save_drawing(did, 1, doc); ok := false; exception when others then msg := sqlerrm; ok := sqlerrm like 'DS_CONFLICT:%ZZ Designer%'; end;
  reset role;
  v_log := public.zz_chk(v_log, '5  a stale save is refused with DS_CONFLICT naming who saved', ok);
  select (data->'entities'->'e1'->'b'->>'x')::numeric = 5000 into ok from public.ds_drawings where id = did;
  v_log := public.zz_chk(v_log, '5  ... and the newer drawing is untouched', ok);

  -- 6 validation
  perform public.zz_as(u_des); set local role authenticated;
  begin perform public.ds_save_drawing(did, 2, '{"schema":"other"}'); ok := false; exception when others then ok := sqlerrm like '%not a Mood Design Studio drawing%'; end;
  v_log := public.zz_chk(v_log, '6  a non-studio document is refused', ok);
  begin perform public.ds_save_drawing(did, 2, '[1,2]'); ok := false; exception when others then ok := sqlerrm like '%missing or damaged%'; end;
  v_log := public.zz_chk(v_log, '6  a non-object is refused', ok);
  begin perform public.ds_save_drawing(did, 2, '{"schema":"mds-1","layers":[],"entities":{},"order":[]}'); ok := false; exception when others then ok := sqlerrm like '%at least one layer%'; end;
  v_log := public.zz_chk(v_log, '6  a drawing without layers is refused', ok);
  begin perform public.ds_create_drawing('   ', pid, doc); ok := false; exception when others then ok := sqlerrm like '%name%'; end;
  v_log := public.zz_chk(v_log, '6  an empty name is refused', ok);

  -- 7 revisions are snapshots of the saved version; stale version refused
  select (public.ds_create_revision(did, 'R1 for client', 2)).id into rid;
  begin perform public.ds_create_revision(did, 'R2', 1); ok_stale := false; exception when others then ok_stale := sqlerrm like 'DS_CONFLICT:%'; end;
  reset role;
  select revision_no = 1 and (data->'entities'->'e1'->'b'->>'x')::numeric = 5000 and drawing_version = 2 into ok from public.ds_drawing_revisions where id = rid;
  v_log := public.zz_chk(v_log, '7  revision 1 snapshots the saved data (version 2)', ok);
  v_log := public.zz_chk(v_log, '7  ... a revision of an out-of-date version is refused', ok_stale);
  perform public.zz_as(u_des); set local role authenticated; perform public.ds_save_drawing(did, 2, doc); reset role;
  select (data->'entities'->'e1'->'b'->>'x')::numeric = 5000 into ok from public.ds_drawing_revisions where id = rid;
  v_log := public.zz_chk(v_log, '7  later saves never change an existing revision', ok);
  begin
    perform public.zz_as(u_des); set local role authenticated;
    update public.ds_drawing_revisions set label = 'hacked' where id = rid; get diagnostics n = row_count; reset role;
    ok := n = 0;
  exception when others then reset role; ok := true; end;
  v_log := public.zz_chk(v_log, '7  staff cannot edit revisions directly', ok);

  -- 8 non-project (department) drawing for product design
  perform public.zz_as(u_rnd); set local role authenticated;
  select (public.ds_create_drawing('Wardrobe concept', null, doc)).id into did2;
  reset role;
  select department_id = d_rnd into ok from public.ds_drawings where id = did2;
  v_log := public.zz_chk(v_log, '8  an R&D drawing without a project belongs to R&D', ok);
  perform public.zz_as(u_des); set local role authenticated; select count(*) into n from public.ds_drawings where id = did2; reset role;
  v_log := public.zz_chk(v_log, '8  an Interior employee cannot see an R&D department drawing', n = 0);
  perform public.zz_as(u_mgmt); set local role authenticated; select count(*) into n from public.ds_drawings where id in (did, did2); reset role;
  v_log := public.zz_chk(v_log, '8  Management sees both drawings', n = 2);

  -- 9 direct table writes are blocked; archive rules; audit trail
  perform public.zz_as(u_des); set local role authenticated;
  begin insert into public.ds_drawings (department_id, name, data, created_by) values (d_int, 'x', doc, u_des); ok := false; exception when others then ok := true; end;
  v_log := public.zz_chk(v_log, '9  staff cannot insert into the table directly', ok);
  begin update public.ds_drawings set name = 'x' where id = did; get diagnostics n = row_count; ok := n = 0; exception when others then ok := true; end;
  v_log := public.zz_chk(v_log, '9  ... nor update it directly', ok);
  reset role;
  perform public.zz_as(u_int2); set local role authenticated;
  begin perform public.ds_archive_drawing(did); ok := false; exception when others then ok := sqlerrm like '%Only the person%'; end;
  reset role;
  v_log := public.zz_chk(v_log, '9  a project member who did not create it cannot archive it', ok);
  perform public.zz_as(u_des); set local role authenticated; perform public.ds_archive_drawing(did);
  begin perform public.ds_save_drawing(did, 3, doc); ok := false; exception when others then ok := sqlerrm like '%archived%'; end;
  reset role;
  v_log := public.zz_chk(v_log, '9  the creator archives it; an archived drawing cannot be saved', ok);
  select array_agg(action order by id) = array['CREATED', 'SAVED', 'REVISION', 'ARCHIVED'] into ok from public.ds_drawing_events where drawing_id = did;
  v_log := public.zz_chk(v_log, '9  audit trail: created, saved (once per 10 min), revision, archived', ok);

  -- 10 list view hides the heavy data and shows names
  perform public.zz_as(u_mgmt); set local role authenticated;
  select * into r from public.ds_drawing_list where id = did;
  reset role;
  v_log := public.zz_chk(v_log, '10 list shows project code, creator, latest revision', r.project_code = 'ZZ-DS-P1' and r.created_by_name = 'ZZ Designer' and r.latest_revision = 1);
  perform public.zz_as(u_des); set local role authenticated; select count(*) into n from public.ds_my_projects() where id = pid; reset role;
  v_log := public.zz_chk(v_log, '10 the designer''s projects list includes the project', n = 1);

  drop function public.zz_chk(text, text, boolean); drop function public.zz_as(uuid);
  raise exception E'\n%', v_log;
end $t$;
