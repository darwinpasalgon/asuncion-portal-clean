create or replace function private.classwork_workspace(p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); r text; p private.classwork_posts; s private.classwork_submissions; a uuid; sid uuid;
 result jsonb; qs jsonb; rs jsonb; v jsonb; z jsonb; ids uuid[]; score_value numeric; expected timestamptz;
begin
 select role into r from public.profiles where id=u and account_status='active' and not must_change_password;
 if r is null or r not in ('teacher','student','administrator') then raise exception using errcode='42501',message='Complete sign-in before opening Classwork.'; end if;
 if p_data is null or jsonb_typeof(p_data)<>'object' or octet_length(p_data::text)>180000 then raise exception 'Invalid or oversized request.'; end if;
 if p_action='workspace' then
  select jsonb_build_object('classes',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'subject',b.name,'section',c.name,'grade_level',t.grade_level,'major',t.major,'teacher_name',f.full_name,'year',y.name) order by t.grade_level,c.name,b.name)
   from public.teacher_assignments t join public.subjects b on b.id=t.subject_id join public.sections c on c.id=t.section_id
   join public.profiles f on f.id=t.teacher_id join public.school_years y on y.id=t.school_year_id where t.is_active and y.is_active
   and (private.cw_teaches(t.id,u) or private.cw_enrolled(t.id,u))),'[]'::jsonb),
   'posts',coalesce((select jsonb_agg(x.data order by x.created_at desc,x.id) from (select private.cw_post_json(w,u) data,w.created_at,w.id
    from private.classwork_posts w where private.cw_readable(w,u)
    and (nullif(p_data->>'class_id','') is null or w.assignment_id=(p_data->>'class_id')::uuid)
    and (case when coalesce(p_data->>'archived','false')='true' then w.state='archived' else w.state<>'archived' end)
    order by w.created_at desc,w.id limit 101 offset least(greatest(coalesce((p_data->>'page')::integer,0),0),10000)*100) x),'[]'::jsonb),
   'my_submissions',coalesce((select jsonb_agg(jsonb_build_object('post_id',sub.post_id,'status',sub.status,'submitted_at',sub.submitted_at,'score',sub.score)) from private.classwork_submissions sub
    join private.classwork_posts w on w.id=sub.post_id where sub.student_id=u and private.cw_readable(w,u)),'[]'::jsonb),
   'google_email',(select email from private.classwork_google_connections where user_id=u)) into result;
  return result;
 end if;
 if p_action='google_status' then
  return coalesce((select jsonb_build_object('status',case when expires_at<now() and status in ('pending','processing') then 'failed' else status end,
    'error',case when expires_at<now() and status in ('pending','processing') then 'The Google connection expired. Try again.' else error end,
    'attachment_ids',coalesce((select jsonb_agg(f.id) from private.classwork_drive_files f where f.student_id=u and f.post_id=private.classwork_google_states.post_id and f.verified_at>=private.classwork_google_states.created_at),'[]'::jsonb))
   from private.classwork_google_states where state_hash=p_data->>'state_hash' and user_id=u),'{}');
 end if;
 if p_action='cancel_google' then
  update private.classwork_google_states set status='failed',error='Google Drive selection cancelled.' where state_hash=p_data->>'state_hash' and user_id=u and status='pending';
  return jsonb_build_object('ok',true);
 end if;
 if p_action='save_post' then
  a:=(p_data->>'assignment_id')::uuid;
  if r='student' or not private.cw_teaches(a,u) then raise exception using errcode='42501',message='Choose one of your teaching assignments.'; end if;
  if not exists(select 1 from public.teacher_assignments t join public.school_years y on y.id=t.school_year_id where t.id=a and t.is_active and y.is_active) then raise exception 'Choose an active class in the current school year.'; end if;
  if length(btrim(coalesce(p_data->>'title',''))) not between 1 and 180 or length(coalesce(p_data->>'instructions',''))>20000
   or length(coalesce(p_data->>'topic',''))>100 or p_data->>'kind' not in ('assignment','quiz','question','material') or p_data->>'state' not in ('draft','published')
   then raise exception 'Check the classwork title, type and instructions.'; end if;
  rs:=coalesce(p_data->'resources','[]'); qs:=coalesce(p_data->'questions','[]');
  if jsonb_typeof(rs)<>'array' or jsonb_array_length(rs)>10 or jsonb_typeof(qs)<>'array' or jsonb_array_length(qs)>30 then raise exception 'Too many links or questions.'; end if;
  for v in select * from jsonb_array_elements(rs) loop
   if jsonb_typeof(v)<>'object' or length(coalesce(v->>'name','')) not between 1 and 180 or length(coalesce(v->>'url',''))>2000
    or coalesce(v->>'url','') !~ '^https://[a-zA-Z0-9][a-zA-Z0-9.-]+(:[0-9]+)?([/?#][^[:space:]]*)?$'
    or (v-'name'-'url')<>'{}'::jsonb then raise exception 'Materials must be named HTTPS links.'; end if;
  end loop;
  if p_data->>'kind'='quiz' and jsonb_array_length(qs)=0 then raise exception 'Add at least one quiz question.'; end if;
  for v in select * from jsonb_array_elements(qs) loop
   if jsonb_typeof(v)<>'object' or length(coalesce(v->>'prompt','')) not between 1 and 2000 or v->>'type' not in ('multiple_choice','short_answer')
    or coalesce((v->>'points')::numeric,0)<=0 or (v->>'points')::numeric>1000 or (v-'prompt'-'type'-'points'-'options'-'correct_index')<>'{}'::jsonb then raise exception 'Check each quiz question.'; end if;
   if v->>'type'='multiple_choice' then
    if jsonb_typeof(v->'options')<>'array' or jsonb_array_length(v->'options') not between 2 and 6 then raise exception 'Multiple-choice questions need two to six choices.'; end if;
    for z in select * from jsonb_array_elements(v->'options') loop
     if jsonb_typeof(z)<>'string' or length(z#>>'{}') not between 1 and 1000 then raise exception 'Enter a valid choice.'; end if;
    end loop;
    if v->>'correct_index' is not null and ((v->>'correct_index')::integer<0 or (v->>'correct_index')::integer>=jsonb_array_length(v->'options')) then raise exception 'Choose a valid answer key.'; end if;
   end if;
  end loop;
  score_value:=nullif(p_data->>'max_score','')::numeric;
  if p_data->>'kind'='quiz' then select sum((q->>'points')::numeric) into score_value from jsonb_array_elements(qs) q; end if;
  if score_value is not null and (score_value<=0 or score_value>10000) then raise exception 'Maximum points must be between 0 and 10000.'; end if;
  if nullif(p_data->>'id','') is null then
   insert into private.classwork_posts(assignment_id,creator_id,kind,title,instructions,topic,state,published_at,due_at,max_score,resources,questions)
   values(a,u,p_data->>'kind',btrim(p_data->>'title'),coalesce(p_data->>'instructions',''),coalesce(p_data->>'topic',''),p_data->>'state',
    coalesce(nullif(p_data->>'published_at','')::timestamptz,now()),nullif(p_data->>'due_at','')::timestamptz,case when p_data->>'kind'='material' then null else score_value end,rs,qs) returning * into p;
  else
   select * into p from private.classwork_posts where id=(p_data->>'id')::uuid for update;
   if p.id is null or not private.cw_teaches(p.assignment_id,u) or p.assignment_id<>a then raise exception using errcode='42501',message='This activity is unavailable.'; end if;
   if p.updated_at<>coalesce((p_data->>'expected_updated_at')::timestamptz,'epoch') then raise exception using errcode='40001',message='This activity changed. Reopen it before saving.'; end if;
   if exists(select 1 from private.classwork_submissions where post_id=p.id) and (p.kind<>p_data->>'kind' or p.questions<>qs or p.max_score is distinct from score_value or p_data->>'state'='draft') then
    raise exception 'Keep the question set, type and maximum points once learners have started. Create a new activity for these changes.';
   end if;
   update private.classwork_posts set kind=p_data->>'kind',title=btrim(p_data->>'title'),instructions=coalesce(p_data->>'instructions',''),topic=coalesce(p_data->>'topic',''),
    state=p_data->>'state',published_at=coalesce(nullif(p_data->>'published_at','')::timestamptz,p.published_at),due_at=nullif(p_data->>'due_at','')::timestamptz,
    max_score=case when p_data->>'kind'='material' then null else score_value end,resources=rs,questions=qs,updated_at=clock_timestamp() where id=p.id returning * into p;
  end if;
  return jsonb_build_object('post',private.cw_post_json(p,u));
 end if;
 select * into p from private.classwork_posts where id=(p_data->>'post_id')::uuid for update;
 if p.id is null or not private.cw_readable(p,u) then raise exception using errcode='42501',message='This activity is unavailable to your account.'; end if;
 if p_action='detail' then
  return jsonb_build_object('post',private.cw_post_json(p,u),
   'submissions',coalesce((select jsonb_agg(private.cw_submission_json(sub,u) order by f.full_name) from private.classwork_submissions sub join public.profiles f on f.id=sub.student_id where sub.post_id=p.id and (r<>'student' or sub.student_id=u)),'[]'::jsonb),
   'roster',case when r='student' then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'full_name',f.full_name) order by f.full_name) from public.student_enrollments e
    join public.profiles f on f.id=e.student_id where private.cw_enrolled(p.assignment_id,e.student_id) and e.school_year_id=(select school_year_id from public.teacher_assignments where id=p.assignment_id)
    and e.section_id=(select section_id from public.teacher_assignments where id=p.assignment_id)),'[]'::jsonb) end,
   'comments',coalesce((select jsonb_agg(to_jsonb(c)||jsonb_build_object('author_name',f.full_name) order by c.created_at) from private.classwork_comments c join public.profiles f on f.id=c.author_id where c.post_id=p.id and (r<>'student' or c.student_id=u)),'[]'::jsonb),
   'files',case when r='student' then coalesce((select jsonb_agg(to_jsonb(f)-'verified_emails'-'student_id') from private.classwork_drive_files f where f.post_id=p.id and f.student_id=u),'[]'::jsonb) else '[]'::jsonb end);
 end if;
 if p_action='archive' then
  if not private.cw_teaches(p.assignment_id,u) then raise exception using errcode='42501',message='Only this class teacher can archive work.'; end if;
  update private.classwork_posts set state='archived',updated_at=clock_timestamp() where id=p.id;
  return jsonb_build_object('ok',true);
 end if;
 if p_action='comment' then
  sid:=case when r='student' then u else (p_data->>'student_id')::uuid end;
  if not private.cw_enrolled(p.assignment_id,sid) or (r<>'student' and not private.cw_teaches(p.assignment_id,u)) then raise exception using errcode='42501',message='This private discussion is unavailable.'; end if;
  if length(btrim(coalesce(p_data->>'message',''))) not between 1 and 5000 then raise exception 'Write a message of up to 5000 characters.'; end if;
  insert into private.classwork_comments(post_id,student_id,author_id,message) values(p.id,sid,u,btrim(p_data->>'message'));
  return jsonb_build_object('ok',true);
 end if;
 if p_action='return' then
  if not private.cw_teaches(p.assignment_id,u) then raise exception using errcode='42501',message='Only this class teacher can return work.'; end if;
  select * into s from private.classwork_submissions where post_id=p.id and student_id=(p_data->>'student_id')::uuid for update;
  if s.id is null or s.status='draft' then raise exception 'The learner must turn in work first.'; end if;
  if s.updated_at<>coalesce((p_data->>'expected_updated_at')::timestamptz,'epoch') then raise exception using errcode='40001',message='This submission changed. Reopen it before returning.'; end if;
  score_value:=nullif(p_data->>'score','')::numeric;
  if score_value is not null and (p.max_score is null or score_value<0 or score_value>p.max_score) then raise exception 'Enter a score between zero and the maximum.'; end if;
  if length(coalesce(p_data->>'feedback',''))>8000 then raise exception 'Feedback is too long.'; end if;
  update private.classwork_submissions set status='returned',score=score_value,feedback=coalesce(p_data->>'feedback',''),returned_at=now(),updated_at=clock_timestamp() where id=s.id;
  return jsonb_build_object('ok',true);
 end if;
 if r<>'student' or not private.cw_enrolled(p.assignment_id,u) or p.state<>'published' or p.published_at>now() or p.kind='material' then raise exception using errcode='42501',message='This activity is not open for your response.'; end if;
 select * into s from private.classwork_submissions where post_id=p.id and student_id=u for update;
 if p_action='unsubmit' then
  if s.status is distinct from 'turned_in' then raise exception 'Only work awaiting review can be unsubmitted.'; end if;
  if s.updated_at<>coalesce((p_data->>'expected_updated_at')::timestamptz,'epoch') then raise exception using errcode='40001',message='This submission changed. Reopen it first.'; end if;
  update private.classwork_submissions set status='draft',updated_at=clock_timestamp() where id=s.id;
  return jsonb_build_object('ok',true);
 end if;
 if p_action not in ('save_response','submit') then raise exception 'Unknown Classwork action.'; end if;
 if s.id is not null and s.updated_at<>coalesce((p_data->>'expected_updated_at')::timestamptz,'epoch') then raise exception using errcode='40001',message='This submission changed. Reopen it before saving.'; end if;
 if s.status='turned_in' then raise exception 'Unsubmit your work before changing it.'; end if;
 if length(coalesce(p_data->>'response',''))>20000 or jsonb_typeof(coalesce(p_data->'answers','{}'))<>'object' then raise exception 'Check your response.'; end if;
 select coalesce(array_agg(value::uuid),'{}') into ids from jsonb_array_elements_text(coalesce(p_data->'attachment_ids','[]')) value;
 if cardinality(ids)>10 or cardinality(ids)<>(select count(distinct x) from unnest(ids) x) or exists(select 1 from unnest(ids) x where not exists(select 1 from private.classwork_drive_files f where f.id=x and f.post_id=p.id and f.student_id=u)) then raise exception 'Choose up to ten of your attached Drive files.'; end if;
 if p_action='submit' then
  if btrim(coalesce(p_data->>'response',''))='' and cardinality(ids)=0 and not exists(select 1 from jsonb_object_keys(coalesce(p_data->'answers','{}'))) then raise exception 'Add a response or attachment before turning in.'; end if;
  if exists(select 1 from unnest(ids) x join private.classwork_drive_files f on f.id=x where f.verified_at is null or f.verified_at<now()-interval '5 minutes'
   or (select count(*) from public.teacher_assignments t join public.profiles q on q.id=t.teacher_id or q.id=any(t.co_teacher_ids) where t.id=p.assignment_id and q.account_status='active' and q.role='teacher')=0
   or not (select coalesce(array_agg(lower(q.email)),'{}') from public.teacher_assignments t join public.profiles q on q.id=t.teacher_id or q.id=any(t.co_teacher_ids) where t.id=p.assignment_id and q.account_status='active' and q.role='teacher') <@ f.verified_emails) then raise exception 'Verify the attached Drive files before turning in.'; end if;
  for z in select jsonb_build_object('q',value,'n',n-1) from jsonb_array_elements(p.questions) with ordinality x(value,n) loop
   v:=z->'q'; rs:=p_data->'answers'->(z->>'n');
   if rs is null or rs='null'::jsonb or (v->>'type'='short_answer' and length(btrim(rs#>>'{}'))=0) then raise exception 'Answer every quiz question before turning in.'; end if;
   if v->>'type'='multiple_choice' and (jsonb_typeof(rs)<>'number' or (rs#>>'{}')::integer<0 or (rs#>>'{}')::integer>=jsonb_array_length(v->'options')) then raise exception 'Choose a valid answer.'; end if;
   if v->>'type'='short_answer' and (jsonb_typeof(rs)<>'string' or length(rs#>>'{}')>5000) then raise exception 'Keep each answer under 5000 characters.'; end if;
  end loop;
 end if;
 score_value:=null;
 if p_action='submit' and p.kind='quiz' and not exists(select 1 from jsonb_array_elements(p.questions) q where q->>'type'<>'multiple_choice' or q->>'correct_index' is null) then
  select coalesce(sum(case when (p_data->'answers'->>(n-1)::text)::integer=(q->>'correct_index')::integer then (q->>'points')::numeric else 0 end),0)
   into score_value from jsonb_array_elements(p.questions) with ordinality x(q,n);
 end if;
 insert into private.classwork_submissions(post_id,student_id,response,answers,attachment_ids,status,submitted_at,suggested_score)
 values(p.id,u,coalesce(p_data->>'response',''),coalesce(p_data->'answers','{}'),ids,case when p_action='submit' then 'turned_in' else 'draft' end,case when p_action='submit' then now() else null end,score_value)
 on conflict(post_id,student_id) do update set response=excluded.response,answers=excluded.answers,attachment_ids=excluded.attachment_ids,status=excluded.status,
  submitted_at=case when p_action='submit' then now() else private.classwork_submissions.submitted_at end,
  score=null,feedback='',returned_at=null,suggested_score=excluded.suggested_score,updated_at=clock_timestamp();
 return jsonb_build_object('ok',true);
end;
$$;

create or replace function private.classwork_google_backend(p_key text,p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare st private.classwork_google_states; u uuid; p private.classwork_posts; result jsonb; v jsonb; ids uuid[];
begin
 if not exists(select 1 from private.classwork_backend_config where secret_hash=encode(sha256(convert_to(p_key,'UTF8')),'hex')) then raise exception using errcode='42501',message='Google backend access denied.'; end if;
 if p_data is null or jsonb_typeof(p_data)<>'object' or octet_length(p_data::text)>100000 then raise exception 'Invalid backend request.'; end if;
 if p_action in ('consume','complete','fail') then
  select * into st from private.classwork_google_states where state_hash=p_data->>'state_hash' for update;
  if st.state_hash is null or st.expires_at<now() or st.status<>(case when p_action='consume' then 'pending' else 'processing' end) then raise exception 'This Google request expired or has already been used.'; end if;
  if p_action='consume' and st.user_id is distinct from (p_data->>'expected_user_id')::uuid then raise exception using errcode='42501',message='Sign in with the learner account that started this Google request.'; end if;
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
    where t.id=p.assignment_id and f.role='teacher' and f.account_status='active'),'[]'::jsonb),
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
