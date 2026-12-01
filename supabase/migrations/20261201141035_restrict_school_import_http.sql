-- Outbound HTTP is only needed by the database-owned import job.
do $$
declare fn regprocedure;
begin
  for fn in
    select p.oid::regprocedure from pg_proc p
    join pg_depend d on d.objid = p.oid and d.classid = 'pg_proc'::regclass
    join pg_extension e on d.refobjid = e.oid and d.refclassid = 'pg_extension'::regclass
    where e.extname = 'http' and p.proname like 'http%'
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', fn);
  end loop;
end;
$$;
