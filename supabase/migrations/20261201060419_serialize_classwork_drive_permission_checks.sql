create table private.classwork_google_file_locks (file_id text primary key, lease text not null, expires_at timestamptz not null);
alter table private.classwork_google_file_locks enable row level security;
revoke all on private.classwork_google_file_locks from public,anon,authenticated;
create or replace function private.classwork_google_backend(p_key text,p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare st private.classwork_google_states; u uuid; p private.classwork_posts; result jsonb; v jsonb; ids uuid[];
begin
 if not exists(select 1 from private.classwork_backend_config where secret_hash=encode(sha256(convert_to(p_key,'UTF8')),'hex')) then raise exception using errcode='42501',message='Google backend access denied.'; end if;
 if p_data is null or jsonb_typeof(p_data)<>'object' or octet_length(p_data::text)>100000 then raise exception 'Invalid backend request.'; end if;
 if p_action in ('consume','complete','fail') then
  select * into st from private.classwork_google_states where state_hash=p_data->>'state_hash' for update;
  if st.state_hash is null or st.expires_at<now() or st.status<>(case when p_action='consume' then 'pending' else 'processing' end) then raise exception 'This Google request expired or has already been used.'; end if;
  u:=st.user_id;
  select * into p from private.classwork_posts where id=st.post_id;
 else
  u:=(p_data->>'user_id')::uuid;
  if p_action<>'disconnect' then select * into p from private.classwork_posts where id=(p_data->>'post_id')::uuid; end if;
 end if;
 if not exists(select 1 from public.profiles where id=u and role='student' and account_status='active' and not must_change_password) then raise exception 'This student account is unavailable.'; end if;
 if p_action='disconnect' then
  delete from private.classwork_google_connections where user_id=u;
  update private.classwork_google_states set status='failed',error='Google Drive disconnected.' where user_id=u and status in ('pending','processing');
  return jsonb_build_object('ok',true);
 end if;
 if p.id is null or not private.cw_enrolled(p.assignment_id,u) or p.state<>'published' or p.published_at>now() or p.kind='material' then raise exception 'This activity is not available for attachments.'; end if;
 if p_action='lock_file' then
  insert into private.classwork_google_file_locks(file_id,lease,expires_at) values(p_data->>'file_id',p_data->>'lease',now()+interval '5 minutes')
   on conflict(file_id) do update set lease=excluded.lease,expires_at=excluded.expires_at where private.classwork_google_file_locks.expires_at<now()
   returning jsonb_build_object('ok',true) into result;
  return coalesce(result,jsonb_build_object('ok',false));
 end if;
 if p_action='unlock_file' then
  delete from private.classwork_google_file_locks where file_id=p_data->>'file_id' and lease=p_data->>'lease';
  return jsonb_build_object('ok',true);
 end if;
 if p_action='start' then
  delete from private.classwork_google_states where expires_at<now()-interval '1 day';
  if (select count(*) from private.classwork_google_states where user_id=u and created_at>now()-interval '10 minutes')>=12 then raise exception 'Too many Google requests. Try again in a few minutes.'; end if;
  insert into private.classwork_google_states(state_hash,user_id,post_id,encrypted_verifier) values(p_data->>'state_hash',u,p.id,p_data->>'encrypted_verifier');
  return jsonb_build_object('ok',true);
 end if;
 if p_action='consume' then
  update private.classwork_google_states set status='processing' where state_hash=st.state_hash;
  return jsonb_build_object('user_id',u,'post_id',p.id,'encrypted_verifier',st.encrypted_verifier);
 end if;
 if p_action='fail' then
  update private.classwork_google_states set status='failed',error=left(coalesce(p_data->>'error','Unable to connect Google Drive.'),300) where state_hash=st.state_hash;
  return jsonb_build_object('ok',true);
 end if;
 if p_action='context' then
  return jsonb_build_object('connection',(select to_jsonb(c) from private.classwork_google_connections c where user_id=u),
   'teachers',coalesce((select jsonb_agg(distinct lower(f.email)) from public.teacher_assignments t join public.profiles f on f.id=t.teacher_id or f.id=any(t.co_teacher_ids)
    where t.id=p.assignment_id and f.role='teacher' and f.account_status='active' and f.email is not null),'[]'::jsonb),
   'files',coalesce((select jsonb_agg(to_jsonb(f)) from private.classwork_drive_files f where f.post_id=p.id and f.student_id=u),'[]'::jsonb));
 end if;
 if p_action in ('complete','verify') then
  if p_action='complete' then
   if length(coalesce(p_data->>'encrypted_tokens','')) not between 20 and 30000 or length(coalesce(p_data->>'email','')) not between 3 and 254 then raise exception 'Invalid Google connection.'; end if;
   insert into private.classwork_google_connections(user_id,email,encrypted_tokens) values(u,p_data->>'email',p_data->>'encrypted_tokens')
    on conflict(user_id) do update set email=excluded.email,encrypted_tokens=excluded.encrypted_tokens,updated_at=now();
  elsif nullif(p_data->>'encrypted_tokens','') is not null then
   update private.classwork_google_connections set encrypted_tokens=p_data->>'encrypted_tokens',updated_at=now() where user_id=u;
  end if;
  if jsonb_typeof(p_data->'files')<>'array' or jsonb_array_length(p_data->'files')>10 then raise exception 'Choose up to ten files.'; end if;
  for v in select * from jsonb_array_elements(p_data->'files') loop
   insert into private.classwork_drive_files(post_id,student_id,file_id,name,mime_type,url,verified_emails,verified_at)
   values(p.id,u,v->>'file_id',v->>'name',v->>'mime_type',v->>'url',array(select jsonb_array_elements_text(v->'verified_emails')),now())
   on conflict(post_id,student_id,file_id) do update set name=excluded.name,mime_type=excluded.mime_type,url=excluded.url,verified_emails=excluded.verified_emails,verified_at=now();
  end loop;
  if p_action='complete' then update private.classwork_google_states set status='complete' where state_hash=st.state_hash; end if;
  return jsonb_build_object('ok',true);
 end if;
 raise exception 'Unknown Google backend operation.';
end;
$$;
