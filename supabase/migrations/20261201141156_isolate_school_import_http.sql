-- The managed extension owner retains PUBLIC function grants. Isolate the extension by schema.
create schema school_feed_http;
revoke all on schema school_feed_http from public, anon, authenticated;
drop extension http;
create extension http with schema school_feed_http;
do $$
begin
  execute replace(pg_get_functiondef('private.school_facebook_get(text,text)'::regprocedure), 'extensions.', 'school_feed_http.');
  execute replace(pg_get_functiondef('private.sync_school_facebook()'::regprocedure), 'extensions.', 'school_feed_http.');
end;
$$;
