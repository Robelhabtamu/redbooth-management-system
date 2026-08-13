-- The create-salesperson Edge Function uses the server-only service role to
-- create the matching profile after Supabase Auth creates the user. RLS remains
-- unchanged for anon and authenticated browser clients.
grant select, insert, update on table public.profiles to service_role;

