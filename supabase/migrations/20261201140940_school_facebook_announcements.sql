create extension if not exists http with schema extensions;
create extension if not exists pg_cron;
create extension if not exists supabase_vault with schema vault;

alter table public.announcements
  add column facebook_post_id text unique,
  alter column created_by drop not null,
  add constraint announcements_author_or_facebook check (
    (created_by is not null and facebook_post_id is null) or
    (created_by is null and facebook_post_id is not null and facebook_post_id ~ '^[0-9]+_[0-9]+$')
  );

create table private.facebook_import_progress (
  singleton boolean primary key default true check (singleton),
  through_time timestamptz not null,
  window_end timestamptz,
  page_cursor text
);
revoke all on private.facebook_import_progress from public, anon, authenticated;

create function private.import_facebook_batch(posts jsonb, page_id text, year_id uuid)
returns void language sql security invoker set search_path = '' as $$
  insert into public.announcements
    (facebook_post_id, school_year_id, announcement_type, title, body, audience_scope,
     status, posted_by_name, published_at, created_at)
  select post->>'id', year_id, 'announcement',
    case when length(trim(split_part(post->>'message', E'\n', 1))) >= 2
      then left(trim(split_part(post->>'message', E'\n', 1)), 160)
      else 'School Facebook update' end,
    left(post->>'message', 10000), 'school', 'published',
    'Asuncion National High School · Facebook',
    (post->>'created_time')::timestamptz, (post->>'created_time')::timestamptz
  from jsonb_array_elements(posts) as post
  where post->>'id' ~ '^[0-9]+_[0-9]+$'
    and split_part(post->>'id','_',1) = page_id and post#>>'{from,id}' = page_id
    and post->>'is_published' = 'true' and post->>'is_hidden' = 'false'
    and post#>>'{privacy,value}' = 'EVERYONE'
    and coalesce(post->'targeting', '{}'::jsonb) = '{}'::jsonb
  on conflict (facebook_post_id) do nothing;
$$;
revoke all on function private.import_facebook_batch(jsonb,text,uuid) from public, anon, authenticated;

create function private.school_facebook_get(resource text, page_token text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  response extensions.http_response;
begin
  select * into response from extensions.http((
    'GET', 'https://graph.facebook.com/v27.0/' || resource,
    array[extensions.http_header('Authorization', 'Bearer ' || page_token)],
    null, null
  )::extensions.http_request);
  if response.status <> 200 then
    raise exception 'Facebook Page request returned HTTP %; check the Page token and read permission.', response.status;
  end if;
  return response.content::jsonb;
end;
$$;
revoke all on function private.school_facebook_get(text,text) from public, anon, authenticated;

create function private.sync_school_facebook() returns text
language plpgsql security invoker set search_path = '' as $$
declare
  token text;
  connected_at timestamptz;
  active_year uuid;
  page jsonb;
  progress private.facebook_import_progress;
  cutoff timestamptz;
  resource text;
  result jsonb;
  next_cursor text;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('anhs.facebook.posts',0)) then return 'already running'; end if;
  select decrypted_secret, created_at into token, connected_at from vault.decrypted_secrets
    where name = 'school_facebook_page_token';
  if nullif(token,'') is null then return 'waiting for Page authorization'; end if;
  select id into active_year from public.school_years where is_active limit 1;
  if active_year is null then return 'waiting for active school year'; end if;
  page := private.school_facebook_get('me?fields=id,username', token);
  if lower(page->>'username') is distinct from 'asuncionnationalhighschool'
     or coalesce(page->>'id','') !~ '^[0-9]+$' then raise exception 'Token does not identify the configured school Page.'; end if;
  insert into private.facebook_import_progress (through_time) values (connected_at) on conflict do nothing;
  select * into strict progress from private.facebook_import_progress;
  cutoff := coalesce(progress.window_end, least(now() - interval '1 minute', progress.through_time + interval '1 day'));
  if cutoff <= progress.through_time then return 'up to date'; end if;
  resource := (page->>'id') || '/published_posts?fields=id,from,created_time,message,is_published,is_hidden,privacy,targeting&limit=50'
    || '&since=' || floor(extract(epoch from progress.through_time))
    || '&until=' || ceil(extract(epoch from cutoff));
  if progress.page_cursor is not null then resource := resource || '&after=' || extensions.urlencode(progress.page_cursor); end if;
  result := private.school_facebook_get(resource, token);
  if jsonb_typeof(result->'data') is distinct from 'array' then raise exception 'Facebook returned an invalid post list.'; end if;
  perform private.import_facebook_batch(result->'data', page->>'id', active_year);
  if result#>>'{paging,next}' is not null then
    next_cursor := result#>>'{paging,cursors,after}';
    if next_cursor is null or next_cursor = progress.page_cursor then raise exception 'Facebook did not advance the post cursor.'; end if;
  end if;
  update private.facebook_import_progress set
    through_time = case when next_cursor is null then cutoff else through_time end,
    window_end = case when next_cursor is null then null else cutoff end,
    page_cursor = next_cursor;
  return 'checked Page posts';
end;
$$;
revoke all on function private.sync_school_facebook() from public, anon, authenticated;
select cron.schedule('school-facebook-announcements','*/15 * * * *','select private.sync_school_facebook()');
