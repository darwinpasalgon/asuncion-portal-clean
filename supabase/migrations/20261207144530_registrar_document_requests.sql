create schema registrar_office;
revoke all on schema registrar_office from public,anon,authenticated;
grant usage on schema registrar_office to anon,authenticated;
create table registrar_office.requests (
  ref text primary key,
  code_hash bytea not null,
  created timestamptz not null default now(),
  contact_hash bytea not null,
  record jsonb not null,
  revision int not null default 0
);
create index request_contact_time on registrar_office.requests(contact_hash,created);
create index request_time on registrar_office.requests(created desc,ref);
alter table registrar_office.requests enable row level security;
revoke all on registrar_office.requests from public,anon,authenticated;

create function registrar_office.handle(payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  op text := payload->>'action';
  doc text := payload->>'document';
  request_ref text := upper(trim(payload->>'ref'));
  secret text;
  contact_key bytea;
  item jsonb := '{}';
  change jsonb;
  status_name text := payload->>'status';
  k text;
  v text;
  row_version int;
  page_number int;
begin
  if jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>8192 then
    return jsonb_build_object('error','Invalid request.');
  end if;
  if op='submit' then
    if doc is null or doc not in ('Enrollment','SF9','Moral','Completion','Graduation','Employment','Certified','Diploma','CAV','SF10') then
      return jsonb_build_object('error','Choose a document.');
    end if;
    foreach k in array array['requester','learner','contact','grade','year','role','purpose','school','detail'] loop
      if k='school' and doc<>'SF10' then continue; end if;
      if k='purpose' and doc='SF10' then continue; end if;
      if k='detail' and doc not in ('Employment','Certified','Diploma','CAV') then continue; end if;
      v:=trim(payload->>k);
      if jsonb_typeof(payload->k) is distinct from 'string' or v !~ '[^[:space:]]' or length(v)>160 then
        return jsonb_build_object('error','Please check the '||k||' field.');
      end if;
      item:=item||jsonb_build_object(k,v);
    end loop;
    if item->>'year' !~ '^(19|20)[0-9]{2}$' or (item->>'year')::integer > extract(year from now() at time zone 'Asia/Manila') then
      return jsonb_build_object('error','Enter a valid school year starting year.');
    end if;
    if item->>'contact' !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
      and (doc='SF10' or item->>'contact' !~ '^(09|[+]639)[0-9]{9}$') then
      return jsonb_build_object('error','Use an official school email for SF10. Otherwise enter an email or Philippine mobile number.');
    end if;
    contact_key:=sha256(convert_to(lower(item->>'contact'),'UTF8'));
    perform pg_advisory_xact_lock(hashtext(encode(contact_key,'hex')));
    if (select count(*) from registrar_office.requests where contact_hash=contact_key and created>now()-interval '1 hour')>=20 then
      return jsonb_build_object('error','Too many recent requests. Please try again later.');
    end if;
    request_ref:='ANHS-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
    secret:=replace(gen_random_uuid()::text,'-','');
    if doc='SF10' then item:=item||jsonb_build_object('purpose','School transfer'); end if;
    item:=item||jsonb_build_object('ref',request_ref,'created',now(),'document',doc,'history','[]'::jsonb,'status','Pending');
    insert into registrar_office.requests(ref,code_hash,contact_hash,record)
      values(request_ref,sha256(convert_to(secret,'UTF8')),contact_key,item);
    return jsonb_build_object('ref',request_ref,'code',secret,'status','Pending');
  elsif op='track' then
    select record into item from registrar_office.requests
      where ref=request_ref and code_hash=sha256(convert_to(lower(trim(payload->>'code')),'UTF8'));
    if not found then return jsonb_build_object('error','Check your reference and private code.'); end if;
    return jsonb_strip_nulls(jsonb_build_object('status',item->'status','pickup',item->'pickup','message',item->'message'));
  end if;

  if not exists(select 1 from public.profiles where id=auth.uid() and account_status='active'
    and must_change_password is false and ((role='administrator' and admin_role='super_administrator')
      or (role='staff_administrator' and admin_role='registrar'))) then
    return jsonb_build_object('denied',true);
  end if;
  if op='list' then
    page_number:=greatest(0,least(100000,coalesce((payload->>'page')::int,0)));
    return jsonb_build_object('rows',coalesce((select jsonb_agg(r.record||jsonb_build_object('revision',r.revision) order by r.created desc,r.ref)
      from (select record,revision,created,ref from registrar_office.requests order by created desc,ref limit 50 offset page_number*50) r),'[]'::jsonb),
      'total',(select count(*) from registrar_office.requests));
  end if;
  if op is distinct from 'update' then return jsonb_build_object('error','Invalid action.'); end if;
  select record,revision into item,row_version from registrar_office.requests where ref=request_ref for update;
  if not found or to_jsonb(row_version) is distinct from payload->'revision' or item->>'status' in ('Completed','Rejected') then
    return jsonb_build_object('error','Request changed or closed. Refresh the queue.');
  end if;
  if status_name is null or status_name not in ('Pending','Completed','Rejected',case when item->>'document'='SF10' then 'In transfer' else 'Scheduled' end) then
    return jsonb_build_object('error','Invalid status for this document.');
  end if;
  item:=item-'pickup'-'message';
  change:=jsonb_build_object('actor',auth.uid(),'at',now(),'status',status_name);
  if status_name='Scheduled' then
    v:=payload->>'time';
    if v is null or v !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T([01][0-9]|2[0-3]):[0-5][0-9]$'
      or (v::timestamp at time zone 'Asia/Manila')<=now()
      or coalesce(length(trim(payload->>'office')),0) not between 1 and 100
      or coalesce(length(trim(payload->>'bring')),0) not between 1 and 250 then
      return jsonb_build_object('error','Provide a future Philippine pickup time, location and requirements.');
    end if;
    change:=change||jsonb_build_object('pickup',jsonb_build_object('time',v,'office',payload->>'office','bring',payload->>'bring'));
    item:=item||jsonb_build_object('pickup',change->'pickup');
  elsif status_name='Rejected' then
    v:=trim(payload->>'reason');
    if coalesce(length(v),0) not between 1 and 250 then return jsonb_build_object('error','Enter a reason.'); end if;
    change:=change||jsonb_build_object('reason',v);
    item:=item||jsonb_build_object('message',v);
  elsif status_name in ('In transfer','Completed') then
    v:=trim(payload->>'recipient');
    if payload->'verified' is distinct from 'true'::jsonb or coalesce(length(v),0) not between 1 and 160 then
      return jsonb_build_object('error','Verify the recipient first.');
    end if;
    change:=change||jsonb_build_object('recipient',v);
  end if;
  update registrar_office.requests set record=item||jsonb_build_object('status',status_name,'history',(item->'history')||jsonb_build_array(change)),
    revision=revision+1 where ref=request_ref;
  return jsonb_build_object('status',status_name);
exception when invalid_datetime_format or datetime_field_overflow or invalid_text_representation then
  return jsonb_build_object('error','Check the values and try again.');
end;
$$;
revoke all on function registrar_office.handle(jsonb) from public;
grant execute on function registrar_office.handle(jsonb) to anon,authenticated;
create function public.anhs_document_request(payload jsonb) returns jsonb
language sql security invoker set search_path='' as $$
  select registrar_office.handle(payload);
$$;
revoke all on function public.anhs_document_request(jsonb) from public;
grant execute on function public.anhs_document_request(jsonb) to anon,authenticated;
