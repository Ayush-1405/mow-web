-- v3_38 Mood Design Studio compressed storage. Own fixtures (users, project); ALWAYS rolled back by the runner.
-- gz = gzip of {"schema":"mds-1","layers":[{"id":"L1","name":"0"}],"entities":{},"order":[]} (made with Node zlib).
do $t$
declare
  v_log text := ''; ok boolean; n int; v int; did uuid; did2 uuid; rid uuid; r record; t0 timestamptz;
  r_emp uuid; d_int uuid; d_ret uuid; pid uuid := gen_random_uuid();
  u_des uuid := gen_random_uuid(); u_ret uuid := gen_random_uuid(); u_int2 uuid := gen_random_uuid();
  gz text := 'H4sIAAAAAAAAChXIQQqAIBBA0bv8tUFt5wzdQFxIDiSogeMmxLtHb/kmdt1aI0JNth04Sny1G+InOSGcf7ZYFWFnBYe2kUdWQ+ZyPD1pR3xYH9GUDARNAAAA';
  big text;
  doc jsonb := '{"schema":"mds-1","layers":[{"id":"L0","name":"0"}],"entities":{},"order":[]}';
begin
  create function public.zz_chk(p_log text, p_name text, p_ok boolean) returns text language sql immutable as $f$
    select p_log || case when coalesce(p_ok, false) then 'PASS  ' else 'FAIL  ' end || p_name || E'\n' $f$;
  create function public.zz_as(p_user uuid) returns void language plpgsql as $f$
    begin perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal1')::text, true); end $f$;

  select id into r_emp from roles where code = 'employee';
  select id into d_int from departments where code = 'INTERIOR';
  select id into d_ret from departments where code = 'RETAIL';
  insert into auth.users (id, email, aud, role) select u, 'zz-' || u || '@test.invalid', 'authenticated', 'authenticated' from unnest(array[u_des, u_ret, u_int2]) u;
  insert into user_profiles (id, employee_code, full_name, role_id, department_id, phone, must_change_password, is_active) values
    (u_des,  'ZZ-DG-1', 'ZZ Designer',       r_emp, d_int, '9888880701', false, true),
    (u_ret,  'ZZ-DG-2', 'ZZ Retail Staff',   r_emp, d_ret, '9888880702', false, true),
    (u_int2, 'ZZ-DG-3', 'ZZ Other Designer', r_emp, d_int, '9888880703', false, true);
  insert into projects (id, project_code, customer, designer_id) values (pid, 'ZZ-DG-P1', 'ZZ Client', (select id from profiles where auth_id = u_des));

  -- 1 create compressed
  perform public.zz_as(u_des); set local role authenticated;
  select x.id, x.version into did, v from public.ds_create_drawing_gz('Imported plan', pid, gz, 77700, 17356617) x;
  reset role;
  v_log := public.zz_chk(v_log, '1  the designer creates a compressed project drawing (version 1)', did is not null and v = 1);
  v_log := public.zz_chk(v_log, '1  stored compressed, no jsonb copy, counts kept',
    exists (select 1 from public.ds_drawings where id = did and data is null and data_gz is not null and entity_count = 77700 and data_bytes = 17356617));
  v_log := public.zz_chk(v_log, '1  the list view shows it with its object count',
    exists (select 1 from public.ds_drawing_list where id = did and entity_count = 77700));

  -- 2 load returns exactly the bytes that were sent
  perform public.zz_as(u_des); set local role authenticated;
  select * into r from public.ds_load_drawing(did);
  reset role;
  v_log := public.zz_chk(v_log, '2  loading returns the same compressed bytes and the project', r.data_b64 = gz and r.data is null and r.project_code = 'ZZ-DG-P1' and r.version = 1);

  -- 3 access rules unchanged
  perform public.zz_as(u_int2); set local role authenticated;
  begin perform public.ds_load_drawing(did); ok := false; exception when others then ok := sqlerrm like '%not found%'; end;
  reset role;
  v_log := public.zz_chk(v_log, '3  a designer not on the project cannot load it', ok);
  perform public.zz_as(u_int2); set local role authenticated;
  begin perform public.ds_save_drawing_gz(did, 1, gz, 1, 100); ok := false; exception when others then ok := sqlerrm like '%not found%'; end;
  reset role;
  v_log := public.zz_chk(v_log, '3  ... nor save over it', ok);
  perform public.zz_as(u_ret); set local role authenticated;
  begin perform public.ds_create_drawing_gz('x', null, gz, 1, 100); ok := false; exception when others then ok := sqlerrm like '%do not have access%'; end;
  reset role;
  v_log := public.zz_chk(v_log, '3  Retail cannot create a drawing', ok);
  v_log := public.zz_chk(v_log, '3  signed-out visitors cannot call the functions',
    not has_function_privilege('anon', 'public.ds_load_drawing(uuid)', 'execute')
    and not has_function_privilege('anon', 'public.ds_save_drawing_gz(uuid, integer, text, integer, bigint)', 'execute'));

  -- 4 save with version check
  perform public.zz_as(u_des); set local role authenticated;
  select x.version into v from public.ds_save_drawing_gz(did, 1, gz, 5, 200) x;
  begin perform public.ds_save_drawing_gz(did, 1, gz, 5, 200); ok := false; exception when others then ok := sqlerrm like 'DS_CONFLICT%'; end;
  reset role;
  v_log := public.zz_chk(v_log, '4  a compressed save moves to version 2', v = 2);
  v_log := public.zz_chk(v_log, '4  a stale save is refused with DS_CONFLICT', ok);

  -- 5 bad data refused
  perform public.zz_as(u_des); set local role authenticated;
  begin perform public.ds_save_drawing_gz(did, 2, 'not base64 at all !!!!!!!!!!', 1, 10); ok := false; exception when others then ok := sqlerrm like '%damaged%' or sqlerrm like '%format%'; end;
  v_log := public.zz_chk(v_log, '5  data that is not base64 is refused', ok);
  begin perform public.ds_save_drawing_gz(did, 2, encode(convert_to('{"schema":"mds-1","layers":[]}', 'UTF8'), 'base64'), 1, 10); ok := false;
  exception when others then ok := sqlerrm like '%compressed format%'; end;
  v_log := public.zz_chk(v_log, '5  uncompressed data is refused', ok);
  begin perform public.ds_save_drawing_gz(did, 2, gz, 200001, 10); ok := false; exception when others then ok := sqlerrm like '%200,000%'; end;
  v_log := public.zz_chk(v_log, '5  more than 200,000 objects is refused', ok);
  begin perform public.ds_save_drawing_gz(did, 2, gz, 1, 200 * 1024 * 1024); ok := false; exception when others then ok := sqlerrm like '%too large%'; end;
  v_log := public.zz_chk(v_log, '5  more than 150 MB unpacked is refused', ok);
  reset role;
  v_log := public.zz_chk(v_log, '5  ... and the drawing is still version 2', (select version from public.ds_drawings where id = did) = 2);

  -- 6 revision keeps the compressed copy; the returned row carries no data
  perform public.zz_as(u_des); set local role authenticated;
  select * into r from public.ds_create_revision(did, 'Imported from DWG', 2);
  reset role;
  rid := r.id;
  v_log := public.zz_chk(v_log, '6  revision returned without the drawing data', r.data is null and r.data_gz is null and r.revision_no = 1);
  v_log := public.zz_chk(v_log, '6  the stored revision holds the compressed copy',
    exists (select 1 from public.ds_drawing_revisions where id = rid and data_gz is not null and data is null and entity_count = 5));
  perform public.zz_as(u_des); set local role authenticated;
  select * into r from public.ds_load_revision(rid);
  reset role;
  v_log := public.zz_chk(v_log, '6  loading the revision returns the bytes', r.data_b64 = gz and r.revision_no = 1);
  perform public.zz_as(u_int2); set local role authenticated;
  begin perform public.ds_load_revision(rid); ok := false; exception when others then ok := sqlerrm like '%not found%'; end;
  reset role;
  v_log := public.zz_chk(v_log, '6  someone without access cannot load the revision', ok);

  -- 7 an older app version saving jsonb still works and replaces the compressed copy
  perform public.zz_as(u_des); set local role authenticated;
  select x.version into v from public.ds_save_drawing(did, 2, doc) x;
  select * into r from public.ds_load_drawing(did);
  reset role;
  v_log := public.zz_chk(v_log, '7  a jsonb save (older app) clears the compressed copy', v = 3 and r.data is not null and r.data_b64 is null);
  perform public.zz_as(u_des); set local role authenticated;
  select x.version into v from public.ds_save_drawing_gz(did, 3, gz, 0, 120) x;
  select * into r from public.ds_load_drawing(did);
  reset role;
  v_log := public.zz_chk(v_log, '7  ... and a compressed save clears the jsonb copy', v = 4 and r.data is null and r.data_b64 = gz);
  v_log := public.zz_chk(v_log, '7  a drawing must always have one copy',
    (select count(*) from pg_constraint where conname in ('ds_drawings_has_data', 'ds_drawing_revisions_has_data')) = 2);

  -- 8 speed: a 3 MB compressed save (the size of the 77,700-object import) as the designer
  big := encode(decode('1f8b08', 'hex') || convert_to(repeat('x', 3 * 1024 * 1024), 'UTF8'), 'base64');
  t0 := clock_timestamp();
  perform public.zz_as(u_des); set local role authenticated;
  select x.version into v from public.ds_save_drawing_gz(did, 4, big, 77700, 17356617) x;
  reset role;
  v_log := public.zz_chk(v_log, '8  a 3 MB compressed save takes well under the 8 s limit (' ||
    round(extract(epoch from clock_timestamp() - t0)::numeric, 2) || ' s)', v = 5 and clock_timestamp() - t0 < interval '3 seconds');

  raise exception E'\n%', v_log;
end $t$;
