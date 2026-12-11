DROP POLICY IF EXISTS "Signed-in users read permission definitions" ON public.role_permissions;
CREATE POLICY "Users read assigned role permissions"
ON public.role_permissions
FOR SELECT
TO authenticated
USING (
  role IN (
    SELECT ur.role
    FROM public.user_roles ur
    WHERE ur.user_id = (select auth.uid())
  )
  OR EXISTS (
    SELECT 1
    FROM public.portal_admins pa
    WHERE pa.active = true
      AND lower(pa.email) = lower(COALESCE((select auth.jwt()) ->> 'email', ''))
      AND pa.role = role_permissions.role::text
  )
  OR (select public.has_role((select auth.uid()), 'admin'))
  OR (select public.has_role((select auth.uid()), 'owner'))
  OR (select public.has_role((select auth.uid()), 'super_admin'))
);

DROP POLICY IF EXISTS "Public feature flags read" ON public.feature_flags;
CREATE POLICY "Public approved feature flags read"
ON public.feature_flags
FOR SELECT
TO anon
USING (key = ANY (ARRAY['shop', 'booking', 'academy_quiz', 'chatbot', 'social_feeds', 'registration']));
CREATE POLICY "Signed-in users read scoped feature flags"
ON public.feature_flags
FOR SELECT
TO authenticated
USING (
  key = ANY (ARRAY['shop', 'booking', 'academy_quiz', 'chatbot', 'social_feeds', 'registration'])
  OR (select public.has_role((select auth.uid()), 'admin'))
  OR (select public.has_role((select auth.uid()), 'owner'))
  OR (select public.has_role((select auth.uid()), 'super_admin'))
);

DROP POLICY IF EXISTS "Public page visibility read" ON public.site_pages;
CREATE POLICY "Public manageable page visibility read"
ON public.site_pages
FOR SELECT
TO anon
USING (key = ANY (ARRAY[
  'visit', 'animals', 'education', 'animations', 'camps', 'rental',
  'teambuilding', 'seminars', 'compost', 'support', 'news', 'about',
  'contact', 'shop', 'partners', 'social', 'faq', 'events', 'volunteers',
  'jobs', 'press', 'resources', 'transparency', 'academy', 'pass'
]));
CREATE POLICY "Signed-in users read scoped page visibility"
ON public.site_pages
FOR SELECT
TO authenticated
USING (
  key = ANY (ARRAY[
    'visit', 'animals', 'education', 'animations', 'camps', 'rental',
    'teambuilding', 'seminars', 'compost', 'support', 'news', 'about',
    'contact', 'shop', 'partners', 'social', 'faq', 'events', 'volunteers',
    'jobs', 'press', 'resources', 'transparency', 'academy', 'pass'
  ])
  OR (select public.has_role((select auth.uid()), 'admin'))
  OR (select public.has_role((select auth.uid()), 'owner'))
  OR (select public.has_role((select auth.uid()), 'super_admin'))
);