-- Run the grouped ranking and access checks in one transaction.
-- All account flags, names and visit fixtures are rolled back.
begin;
set local statement_timeout = '25s';
create temporary table visitor_group_fixture(
  user_id uuid primary key, role text not null, ordinal integer not null,
  full_name text not null, unique(role, ordinal)
) on commit drop;
with candidates as (
  select p.id, p.role,
    row_number() over(partition by p.role order by p.id)::integer as ordinal
  from public.profiles p join auth.users u on u.id = p.id
  where p.account_status = 'active'
    and u.deleted_at is null
    and (u.banned_until is null or u.banned_until <= now())
    and (p.role in ('teacher','student','staff_administrator')
      or (p.role = 'administrator' and p.admin_role = 'super_administrator'))
)
insert into visitor_group_fixture(user_id, role, ordinal, full_name)
select id, role, ordinal, '!!! Visitor probe ' || role || ' ' || lpad(ordinal::text,2,'0')
from candidates
where (role in ('teacher','student') and ordinal <= 24)
   or (role in ('administrator','staff_administrator') and ordinal = 1);
grant select on visitor_group_fixture to authenticated;
do $test$ begin
  if (select count(*) from visitor_group_fixture where role='teacher') <> 24
    or (select count(*) from visitor_group_fixture where role='student') <> 24
    or (select count(*) from visitor_group_fixture where role in ('administrator','staff_administrator')) <> 2
  then raise exception 'Expected fixture accounts are unavailable'; end if;
end; $test$;
update public.profiles p set full_name=f.full_name, must_change_password=false
from visitor_group_fixture f where p.id=f.user_id;
delete from private.portal_visit_days where user_id in(select user_id from visitor_group_fixture);
update private.portal_visit_config set tracking_started_at=now()-interval '60 days' where singleton;
insert into private.portal_visit_days(user_id,activity_date)
select f.user_id, (now() at time zone 'Asia/Manila')::date - n
from visitor_group_fixture f
cross join lateral generate_series(0,case f.role when 'teacher' then 27 when 'student' then 28 else 29 end) n
on conflict do nothing;
-- Neither an old visit outside thirty days nor a future day may enter the total.
insert into private.portal_visit_days(user_id,activity_date)
select user_id,(now() at time zone 'Asia/Manila')::date+n
from visitor_group_fixture cross join (values(-30),(1)) extra(n)
where role='teacher' and ordinal=1 on conflict do nothing;

set local role authenticated;
do $test$
declare viewer record; r jsonb; item jsonb; item_rank bigint; group_key text; expected_role text; own_markers integer;
begin
  for viewer in select * from pg_temp.visitor_group_fixture where ordinal=1 order by role loop
    perform set_config('request.jwt.claim.sub',viewer.user_id::text,true);
    r:=public.portal_top_visitors();
    if jsonb_array_length(r->'teachers')<>20 or jsonb_array_length(r->'students')<>20
      or jsonb_array_length(r->'visitors')<>20
    then raise exception 'Each ranking must have its own twenty places'; end if;
    if exists(select 1 from jsonb_array_elements(r->'visitors') v
      where v->>'full_name' like '!!! Visitor probe teacher %')
    then raise exception 'Combined fixture should contain higher-count students and staff'; end if;
    foreach group_key in array array['teachers','students'] loop
      expected_role:=case group_key when 'teachers' then 'teacher' else 'student' end;
      for item,item_rank in select value,ordinality from jsonb_array_elements(r->group_key) with ordinality loop
        if (item->>'rank')::bigint<>item_rank then raise exception 'Group ranks must start at one'; end if;
        if item->>'full_name' not like '!!! Visitor probe ' || expected_role || ' %'
          then raise exception 'Roles were mixed in a group'; end if;
        if (item->>'visit_days')::integer <> (case group_key when 'teachers' then 28 else 29 end)
          then raise exception 'Date boundaries or visit totals are incorrect'; end if;
        if (select count(*) from jsonb_object_keys(item))<>4
          or item ?| array['id','email','lrn','role','last_seen_at']
          then raise exception 'Private account fields leaked'; end if;
      end loop;
      if r->group_key->0->>'full_name' <> '!!! Visitor probe ' || expected_role || ' 01'
        then raise exception 'Ties must be alphabetical within each group'; end if;
      select count(*) into own_markers from jsonb_array_elements(r->group_key) v where (v->>'is_you')::boolean;
      if own_markers <> (case when viewer.role=expected_role then 1 else 0 end)
        then raise exception 'Own-account marker appeared in the wrong group'; end if;
    end loop;
    if exists(select 1 from jsonb_array_elements(r->'visitors') v
      where v->>'full_name' like '!!! Visitor probe administrator %')
      then raise exception 'Super administrator entered the ranking'; end if;
    begin perform count(*) from private.portal_visit_days;
      raise exception 'Raw activity table was accessible';
    exception when insufficient_privilege then null; end;
  end loop;
end; $test$;
reset role;

-- Exclude first-login, suspended and banned accounts from their own role lists.
update public.profiles set must_change_password=true
where id=(select user_id from visitor_group_fixture where role='teacher' and ordinal=1);
update public.profiles set account_status='suspended'
where id=(select user_id from visitor_group_fixture where role='student' and ordinal=2);
update auth.users set banned_until=now()+interval '1 day'
where id=(select user_id from visitor_group_fixture where role='student' and ordinal=3);
set local role authenticated;
select set_config('request.jwt.claim.sub',(select user_id::text from pg_temp.visitor_group_fixture where role='administrator'),true);
do $test$
declare r jsonb;
begin
  r:=public.portal_top_visitors();
  if jsonb_array_length(r->'teachers')<>20 or jsonb_array_length(r->'students')<>20 then raise exception 'Eligible groups should still fill twenty places'; end if;
  if exists(select 1 from jsonb_array_elements(r->'teachers') v where v->>'full_name'='!!! Visitor probe teacher 01')
    then raise exception 'First-login teacher appeared'; end if;
  if exists(select 1 from jsonb_array_elements(r->'students') v where v->>'full_name' in ('!!! Visitor probe student 02','!!! Visitor probe student 03'))
    then raise exception 'Suspended or banned student appeared'; end if;
end; $test$;
select set_config('request.jwt.claim.sub',(select user_id::text from pg_temp.visitor_group_fixture where role='teacher' and ordinal=1),true);
do $test$ begin
  begin perform public.portal_top_visitors(); raise exception 'First-login account read the report';
  exception when insufficient_privilege then null; end;
end; $test$;
reset role;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $test$ begin
  begin perform public.portal_top_visitors(); raise exception 'Anonymous account read the report';
  exception when insufficient_privilege then null; end;
end; $test$;
reset role;
select 'PASS: independent top twenty teachers and students; all four viewer roles; alphabetical ties; bounded private fields; super administrator excluded; first-login, suspended, banned and unsigned users blocked' as verification;
rollback;
