-- Run as a single transaction. Every test record is rolled back.
begin;
do $$
declare teacher uuid; learner uuid; peer uuid; outsider uuid; outside_student uuid; assignment uuid; quiz uuid; draft uuid; scheduled uuid; activity uuid; stale_file uuid; peer_file uuid;
 p jsonb; d jsonb; s jsonb; rev text; count_tests integer:=0; secret text:=encode(gen_random_bytes(32),'hex'); hash_value text; state_value text;
begin
 select t.id,t.teacher_id,e.student_id into assignment,teacher,learner from public.teacher_assignments t
 join public.school_years y on y.id=t.school_year_id and y.is_active join public.profiles f on f.id=t.teacher_id
 join public.student_enrollments e on e.school_year_id=t.school_year_id and e.section_id=t.section_id
 where t.is_active and f.role='teacher' and f.account_status='active' and not f.must_change_password
 and private.cw_enrolled(t.id,e.student_id) limit 1;
 if assignment is null then raise exception 'No eligible fixture class found.'; end if;
 select e.student_id into peer from public.student_enrollments e where e.student_id<>learner and private.cw_enrolled(assignment,e.student_id) limit 1;
 select id into outsider from public.profiles f where role='teacher' and account_status='active' and not must_change_password and not private.cw_teaches(assignment,f.id) limit 1;
 select id into outside_student from public.profiles f where role='student' and account_status='active' and not must_change_password and not private.cw_enrolled(assignment,f.id) limit 1;
 if peer is null or outsider is null then raise exception 'Missing cross-account test fixtures.'; end if;
 if has_table_privilege('authenticated','private.classwork_posts','SELECT') or has_table_privilege('authenticated','private.classwork_submissions','UPDATE')
 or has_table_privilege('anon','private.classwork_google_connections','SELECT') then raise exception 'Private table privileges leaked.'; end if; count_tests:=count_tests+1;
 perform set_config('request.jwt.claim.sub','',true);perform set_config('request.jwt.claims','{}',true);
 begin perform public.classwork_workspace('workspace','{}');raise exception 'Unauthenticated workspace was allowed.'; exception when insufficient_privilege then null; end;count_tests:=count_tests+1;
 perform set_config('request.jwt.claim.sub',teacher::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',teacher,'role','authenticated')::text,true);
 p:=jsonb_build_object('assignment_id',assignment,'kind','quiz','title','TRANSACTION TEST - QUIZ','instructions','Temporary test','topic','test','state','published','max_score',1,
  'questions',jsonb_build_array(jsonb_build_object('type','multiple_choice','prompt','Test question','points',2,'options',jsonb_build_array('A','B'),'correct_index',0)),'resources','[]'::jsonb);
 d:=public.classwork_workspace('save_post',p);quiz:=(d->'post'->>'id')::uuid;
 d:=public.classwork_workspace('save_post',p||jsonb_build_object('state','draft'));draft:=(d->'post'->>'id')::uuid;
 d:=public.classwork_workspace('save_post',p||jsonb_build_object('published_at',now()+interval '1 day'));scheduled:=(d->'post'->>'id')::uuid;
 d:=public.classwork_workspace('save_post',p||jsonb_build_object('kind','assignment','questions','[]'::jsonb,'max_score',10));activity:=(d->'post'->>'id')::uuid;count_tests:=count_tests+1;
 perform set_config('request.jwt.claim.sub',learner::text,true);
 d:=public.classwork_workspace('detail',jsonb_build_object('post_id',quiz));
 if d->'post'->'questions'->0 ? 'correct_index' then raise exception 'Quiz answer key leaked to learner.'; end if;
 begin perform public.classwork_workspace('detail',jsonb_build_object('post_id',draft));raise exception 'Draft leaked to learner.';exception when insufficient_privilege then null;end;
 begin perform public.classwork_workspace('detail',jsonb_build_object('post_id',scheduled));raise exception 'Scheduled activity leaked early.';exception when insufficient_privilege then null;end;count_tests:=count_tests+1;
 begin perform public.classwork_workspace('save_post',p);raise exception 'Learner posted classwork.';exception when insufficient_privilege then null;end;count_tests:=count_tests+3;
 perform public.classwork_workspace('submit',jsonb_build_object('post_id',quiz,'response','','answers',jsonb_build_object('0',0),'attachment_ids','[]'::jsonb,'score',999,'student_id',peer));
 d:=public.classwork_workspace('detail',jsonb_build_object('post_id',quiz));s:=d->'submissions'->0;
 if s->>'student_id'<>learner::text or s->>'score' is not null or s->>'suggested_score' is not null then raise exception 'Learner forged identity or grading.';end if;
 rev:=s->>'updated_at';count_tests:=count_tests+1;
 begin perform public.classwork_workspace('return',jsonb_build_object('post_id',quiz,'student_id',learner,'score',2,'expected_updated_at',rev));raise exception 'Learner returned own work.';exception when insufficient_privilege then null;end;count_tests:=count_tests+1;
 perform set_config('request.jwt.claim.sub',peer::text,true);
 d:=public.classwork_workspace('detail',jsonb_build_object('post_id',quiz));if jsonb_array_length(d->'submissions')<>0 then raise exception 'Peer saw another submission.';end if;count_tests:=count_tests+1;
 perform set_config('request.jwt.claim.sub',outsider::text,true);
 begin perform public.classwork_workspace('detail',jsonb_build_object('post_id',quiz));raise exception 'Unrelated teacher saw work.';exception when insufficient_privilege then null;end;count_tests:=count_tests+1;
 if outside_student is not null then
  perform set_config('request.jwt.claim.sub',outside_student::text,true);
  begin perform public.classwork_workspace('detail',jsonb_build_object('post_id',quiz));raise exception 'Unrelated learner saw work.';exception when insufficient_privilege then null;end;count_tests:=count_tests+1;
 end if;
 perform set_config('request.jwt.claim.sub',teacher::text,true);
 d:=public.classwork_workspace('detail',jsonb_build_object('post_id',quiz));if (d->'submissions'->0->>'suggested_score')::numeric<>2 then raise exception 'Suggested quiz score missing.';end if;
 perform public.classwork_workspace('return',jsonb_build_object('post_id',quiz,'student_id',learner,'score',2,'feedback','Well done','expected_updated_at',rev));count_tests:=count_tests+1;
 perform set_config('request.jwt.claim.sub',learner::text,true);
 d:=public.classwork_workspace('detail',jsonb_build_object('post_id',quiz));s:=d->'submissions'->0;
 if s->>'status'<>'returned' or (s->>'score')::numeric<>2 or s->>'feedback'<>'Well done' then raise exception 'Returned score unavailable.';end if;
 begin perform public.classwork_workspace('save_response',jsonb_build_object('post_id',quiz,'response','Changed','answers','{}'::jsonb,'expected_updated_at',rev));raise exception 'Stale response overwrote returned work.';exception when serialization_failure then null;end;count_tests:=count_tests+2;
 perform public.classwork_workspace('comment',jsonb_build_object('post_id',quiz,'student_id',peer,'message','Private question'));
 perform set_config('request.jwt.claim.sub',peer::text,true);d:=public.classwork_workspace('detail',jsonb_build_object('post_id',quiz));if jsonb_array_length(d->'comments')<>0 then raise exception 'Private comment leaked to peer.';end if;count_tests:=count_tests+1;
 perform set_config('request.jwt.claim.sub',learner::text,true);
 begin perform public.classwork_workspace('submit',jsonb_build_object('post_id',activity,'response','','answers','{}'::jsonb,'attachment_ids','[]'::jsonb));raise exception 'Empty submission allowed.';exception when raise_exception then if sqlerrm='Empty submission allowed.' then raise;end if;end;count_tests:=count_tests+1;
 insert into private.classwork_drive_files(post_id,student_id,file_id,name,mime_type,url,verified_at,verified_emails)
 values(activity,learner,'classwork_test_stale','Test stale file','application/pdf','https://drive.google.com/file/d/classwork_test_stale/view',now()-interval '6 minutes','{}') returning id into stale_file;
 insert into private.classwork_drive_files(post_id,student_id,file_id,name,mime_type,url,verified_at,verified_emails)
 values(activity,peer,'classwork_test_peer','Test peer file','application/pdf','https://drive.google.com/file/d/classwork_test_peer/view',now(),'{}') returning id into peer_file;
 begin perform public.classwork_workspace('submit',jsonb_build_object('post_id',activity,'response','Done','answers','{}'::jsonb,'attachment_ids',jsonb_build_array(stale_file)));raise exception 'Stale file verification accepted.';exception when raise_exception then if sqlerrm='Stale file verification accepted.' then raise;end if;end;
 begin perform public.classwork_workspace('submit',jsonb_build_object('post_id',activity,'response','Done','answers','{}'::jsonb,'attachment_ids',jsonb_build_array(peer_file)));raise exception 'Another learner file accepted.';exception when raise_exception then if sqlerrm='Another learner file accepted.' then raise;end if;end;count_tests:=count_tests+2;
 begin perform public.classwork_google_backend('incorrect','context',jsonb_build_object('user_id',learner,'post_id',activity));raise exception 'Google capability bypassed.';exception when insufficient_privilege then null;end;count_tests:=count_tests+1;
 insert into private.classwork_backend_config(id,secret_hash) values(true,encode(sha256(convert_to(secret,'UTF8')),'hex')) on conflict(id)do update set secret_hash=excluded.secret_hash;
 state_value:=encode(sha256(convert_to(secret||'state','UTF8')),'hex');
 perform public.classwork_google_backend(secret,'start',jsonb_build_object('user_id',learner,'post_id',activity,'state_hash',state_value,'encrypted_verifier','test-encrypted'));
 begin perform public.classwork_google_backend(secret,'consume',jsonb_build_object('state_hash',state_value,'expected_user_id',peer));raise exception 'Google callback used a different learner session.';exception when insufficient_privilege then null;end;count_tests:=count_tests+1;
 perform public.classwork_google_backend(secret,'consume',jsonb_build_object('state_hash',state_value,'expected_user_id',learner));
 begin perform public.classwork_google_backend(secret,'consume',jsonb_build_object('state_hash',state_value,'expected_user_id',learner));raise exception 'OAuth state replay allowed.';exception when raise_exception then if sqlerrm='OAuth state replay allowed.' then raise;end if;end;count_tests:=count_tests+1;
 perform public.classwork_google_backend(secret,'fail',jsonb_build_object('state_hash',state_value,'error','Cancelled'));
 d:=public.classwork_workspace('google_status',jsonb_build_object('state_hash',state_value));if d->>'status'<>'failed' then raise exception 'Google failure status missing.';end if;count_tests:=count_tests+1;
 d:=public.classwork_google_backend(secret,'lock_file',jsonb_build_object('user_id',learner,'post_id',activity,'file_id','classwork_test_lock','lease','one'));
 if d->>'ok'<>'true' then raise exception 'Drive lock not acquired.';end if;
 d:=public.classwork_google_backend(secret,'lock_file',jsonb_build_object('user_id',learner,'post_id',activity,'file_id','classwork_test_lock','lease','two'));
 if d->>'ok'<>'false' then raise exception 'Concurrent Drive mutation allowed.';end if;count_tests:=count_tests+1;
 perform public.classwork_google_backend(secret,'unlock_file',jsonb_build_object('user_id',learner,'post_id',activity,'file_id','classwork_test_lock','lease','one'));
 d:=public.classwork_google_backend(secret,'lock_file',jsonb_build_object('user_id',learner,'post_id',activity,'file_id','classwork_test_lock','lease','two'));
 if d->>'ok'<>'true' then raise exception 'Drive lock not released.';end if;count_tests:=count_tests+1;
 perform set_config('request.jwt.claim.sub',teacher::text,true);
 begin perform public.classwork_workspace('archive',jsonb_build_object('post_id',draft,'expected_updated_at','1970-01-01T00:00:00Z'));raise exception 'Stale archive overwrote activity.';exception when serialization_failure then null;end;count_tests:=count_tests+1;
 d:=public.classwork_workspace('detail',jsonb_build_object('post_id',draft));
 perform public.classwork_workspace('archive',jsonb_build_object('post_id',draft,'expected_updated_at',d->'post'->>'updated_at'));
 d:=public.classwork_workspace('workspace',jsonb_build_object('archived',true));
 if not exists(select 1 from jsonb_array_elements(d->'posts') q where q->>'id'=draft::text) then raise exception 'Archived work missing from teacher history.';end if;count_tests:=count_tests+1;
 perform set_config('anhs.classwork_access_checks',count_tests::text,true);
end;
$$;
select current_setting('anhs.classwork_access_checks')::integer as passed_access_checks;
rollback;

