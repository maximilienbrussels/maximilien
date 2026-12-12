CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT
    (
      _user_id = (select auth.uid())
      OR EXISTS (
        SELECT 1 FROM public.user_roles r
        WHERE r.user_id = (select auth.uid())
          AND r.role IN ('admin','owner','super_admin')
          AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = r.user_id AND p.active IS FALSE)
      )
    )
    AND EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = _user_id AND ur.role = _role
    )
    AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = _user_id AND p.active IS FALSE)
$function$;

DROP POLICY IF EXISTS "Public page heroes read" ON public.page_content_pages;
REVOKE SELECT ON public.page_content_pages FROM anon;
CREATE POLICY "Staff read page heroes" ON public.page_content_pages
  FOR SELECT TO authenticated
  USING (
    (select public.has_role((select auth.uid()), 'admin'))
    OR (select public.has_role((select auth.uid()), 'owner'))
    OR (select public.has_role((select auth.uid()), 'super_admin'))
  );