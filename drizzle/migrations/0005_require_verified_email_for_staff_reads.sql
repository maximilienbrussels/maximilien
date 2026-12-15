CREATE OR REPLACE FUNCTION public.verified_caller_email()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT lower(u.email)
  FROM auth.users u
  WHERE u.id = auth.uid()
    AND u.email_confirmed_at IS NOT NULL
    AND u.email IS NOT NULL
$$;

REVOKE ALL ON FUNCTION public.verified_caller_email() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verified_caller_email() TO authenticated, service_role;

DROP POLICY IF EXISTS "Users read own staff membership and privileged staff read all" ON public.portal_admins;
CREATE POLICY "Users read own staff membership and privileged staff read all"
ON public.portal_admins FOR SELECT TO authenticated
USING (
  (active = true AND lower(email) = (SELECT public.verified_caller_email()))
  OR (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
  OR (SELECT public.has_role((SELECT auth.uid()), 'owner'::public.app_role))
  OR (SELECT public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role))
);

DROP POLICY IF EXISTS "Users read assigned role permissions" ON public.role_permissions;
CREATE POLICY "Users read assigned role permissions"
ON public.role_permissions FOR SELECT TO authenticated
USING (
  role IN (SELECT ur.role FROM public.user_roles ur WHERE ur.user_id = (SELECT auth.uid()))
  OR EXISTS (
    SELECT 1 FROM public.portal_admins pa
    WHERE pa.active = true
      AND lower(pa.email) = (SELECT public.verified_caller_email())
      AND pa.role = (role_permissions.role)::text
  )
  OR (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
  OR (SELECT public.has_role((SELECT auth.uid()), 'owner'::public.app_role))
  OR (SELECT public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role))
);