REVOKE INSERT, UPDATE ON public.profiles FROM authenticated;
REVOKE INSERT, UPDATE ON public.profiles FROM anon;
GRANT INSERT (id, first_name, last_name, full_name, avatar_url) ON public.profiles TO authenticated;
GRANT UPDATE (first_name, last_name, full_name, avatar_url) ON public.profiles TO authenticated;