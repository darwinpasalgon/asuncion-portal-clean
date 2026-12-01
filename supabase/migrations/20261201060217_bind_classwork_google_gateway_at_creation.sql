create or replace function public.classwork_google_backend(p_key text,p_action text,p_data jsonb) returns jsonb
language sql security invoker set search_path='' begin atomic select private.classwork_google_backend(p_key,p_action,p_data); end;
