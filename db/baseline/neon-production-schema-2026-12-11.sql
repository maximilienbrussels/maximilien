--
-- PostgreSQL database dump
--

\restrict W8hYaT87Xq3lidGCGUqf8Gl94ZxenMITX5TgKy5sAZRYc2uoymIZVLj3QX33bpo

-- Dumped from database version 18.7 (1a43115)
-- Dumped by pg_dump version 18.7

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA public;


--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA public IS 'standard public schema';


--
-- Name: app_role; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.app_role AS ENUM (
    'admin',
    'staff',
    'super_admin',
    'team',
    'owner'
);


--
-- Name: booking_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.booking_status AS ENUM (
    'nieuw',
    'in_behandeling',
    'offerte_verzonden',
    'gereserveerd',
    'afgerond',
    'geannuleerd'
);


--
-- Name: booking_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.booking_type AS ENUM (
    'teambuilding',
    'privatisering',
    'zaalverhuur',
    'geblokkeerd',
    'peterschap',
    'stage'
);


--
-- Name: day_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.day_status AS ENUM (
    'verwacht',
    'aangekomen'
);


--
-- Name: access_role_for_email(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.access_role_for_email(_email text) RETURNS public.app_role
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT CASE
    WHEN lower(coalesce(_email, '')) = public.master_admin_email() THEN 'admin'::public.app_role
    WHEN lower(split_part(coalesce(_email, ''), '@', 2)) = 'maximilien.brussels' THEN 'staff'::public.app_role
    ELSE (SELECT ae.role FROM public.allowed_emails ae WHERE ae.email = lower(coalesce(_email, '')))
  END
$$;


--
-- Name: check_rate_limit(text, text, integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.check_rate_limit(_bucket text, _identifier text, _max_events integer, _window_seconds integer) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  _count integer;
BEGIN
  DELETE FROM public.rate_limits
   WHERE occurred_at < now() - interval '1 day';

  SELECT count(*) INTO _count
    FROM public.rate_limits
   WHERE bucket = _bucket
     AND identifier = _identifier
     AND occurred_at > now() - make_interval(secs => _window_seconds);

  IF _count >= _max_events THEN
    RETURN false;
  END IF;

  INSERT INTO public.rate_limits (bucket, identifier) VALUES (_bucket, _identifier);
  RETURN true;
END;
$$;


--
-- Name: current_claims(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.current_claims() RETURNS jsonb
    LANGUAGE sql STABLE
    AS $$ SELECT coalesce(nullif(current_setting('app.current_claims', true), '')::jsonb, '{}'::jsonb) $$;


--
-- Name: current_user_id(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.current_user_id() RETURNS uuid
    LANGUAGE sql STABLE
    AS $$ SELECT nullif(current_setting('app.current_user_id', true), '')::uuid $$;


--
-- Name: current_user_role(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.current_user_role() RETURNS text
    LANGUAGE sql STABLE
    AS $$ SELECT nullif(current_setting('app.current_user_role', true), '') $$;


--
-- Name: enforce_master_admin(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enforce_master_admin() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF lower(COALESCE(NEW.email, '')) = public.master_admin_email() THEN
    IF TG_OP = 'UPDATE' AND NEW.active IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'De master admin kan niet worden gedeactiveerd.';
    END IF;
    NEW.active := true;
  END IF;
  RETURN NEW;
END; $$;


--
-- Name: gen_cert_short_code(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.gen_cert_short_code() RETURNS text
    LANGUAGE plpgsql
    AS $$
declare
  alphabet text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  code text;
  i int;
  free boolean;
begin
  loop
    code := '';
    for i in 1..6 loop
      code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    select not exists (select 1 from public.certificaten where short_code = code) into free;
    exit when free;
  end loop;
  return code;
end;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: certificaten; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.certificaten (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    academy_id uuid NOT NULL,
    volgnummer integer NOT NULL,
    score text NOT NULL,
    volledige_naam text,
    behaald_op timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    public_token uuid DEFAULT gen_random_uuid() NOT NULL,
    short_code text DEFAULT public.gen_cert_short_code(),
    printed_at timestamp with time zone,
    printed_by uuid,
    print_count integer DEFAULT 0 NOT NULL
);


--
-- Name: geef_certificaat_uit(uuid, jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.geef_certificaat_uit(_academy_id uuid, _antwoorden jsonb, _volledige_naam text) RETURNS public.certificaten
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  _user_id uuid := public.current_user_id();
  _next integer;
  _cert public.certificaten;
  _slug text;
  _grens integer;
  _correct integer := 0;
  _totaal integer := 0;
  _score text;
BEGIN
  IF _user_id IS NULL THEN RAISE EXCEPTION 'Niet ingelogd'; END IF;
  IF _volledige_naam IS NULL OR length(trim(_volledige_naam)) = 0 OR length(_volledige_naam) > 120 THEN
    RAISE EXCEPTION 'Ongeldige naam';
  END IF;
  IF jsonb_typeof(_antwoorden) <> 'array' THEN RAISE EXCEPTION 'Ongeldige antwoorden'; END IF;

  SELECT slug, slaag_grens INTO _slug, _grens FROM public.academies WHERE id = _academy_id;
  IF _slug IS NULL THEN RAISE EXCEPTION 'Academy bestaat niet'; END IF;

  SELECT count(*)::int,
         count(*) FILTER (WHERE v.correcte_optie_index = (a->>'gekozen_index')::int)::int
    INTO _totaal, _correct
    FROM jsonb_array_elements(_antwoorden) a
    JOIN public.academy_vragen v
      ON v.id = (a->>'vraag_id')::uuid
     AND v.academy_id = _academy_id;

  IF _totaal = 0 THEN RAISE EXCEPTION 'Geen geldige antwoorden'; END IF;
  IF _correct < _grens THEN RAISE EXCEPTION 'Onvoldoende score voor een certificaat'; END IF;

  _score := _correct::text || '/' || _totaal::text;

  SELECT COALESCE(MAX(volgnummer), 0) + 1 INTO _next FROM public.certificaten WHERE academy_id = _academy_id;
  INSERT INTO public.certificaten (user_id, academy_id, volgnummer, score, volledige_naam)
    VALUES (_user_id, _academy_id, _next, _score, trim(_volledige_naam)) RETURNING * INTO _cert;

  UPDATE public.profiles SET behaalde_badges =
    CASE WHEN behaalde_badges @> to_jsonb(_slug) THEN behaalde_badges
         ELSE behaalde_badges || to_jsonb(_slug) END
    WHERE id = _user_id;

  RETURN _cert;
END;
$$;


--
-- Name: geef_certificaat_uit(uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.geef_certificaat_uit(_academy_id uuid, _score text, _volledige_naam text) RETURNS public.certificaten
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  _user_id uuid := public.current_user_id();
  _next integer;
  _cert public.certificaten;
  _slug text;
BEGIN
  IF _user_id IS NULL THEN RAISE EXCEPTION 'Niet ingelogd'; END IF;
  SELECT slug INTO _slug FROM public.academies WHERE id = _academy_id;
  IF _slug IS NULL THEN RAISE EXCEPTION 'Academy bestaat niet'; END IF;
  SELECT COALESCE(MAX(volgnummer), 0) + 1 INTO _next FROM public.certificaten WHERE academy_id = _academy_id;
  INSERT INTO public.certificaten (user_id, academy_id, volgnummer, score, volledige_naam)
    VALUES (_user_id, _academy_id, _next, _score, _volledige_naam) RETURNING * INTO _cert;
  UPDATE public.profiles SET behaalde_badges =
    CASE WHEN behaalde_badges @> to_jsonb(_slug) THEN behaalde_badges
         ELSE behaalde_badges || to_jsonb(_slug) END
    WHERE id = _user_id;
  RETURN _cert;
END;
$$;


--
-- Name: gen_pickup_code(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.gen_pickup_code() RETURNS text
    LANGUAGE plpgsql
    AS $$
declare
  alphabet text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  code text;
  i int;
  free boolean;
begin
  loop
    code := '';
    for i in 1..6 loop
      code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    select not exists (select 1 from public.orders where pickup_code = code) into free;
    exit when free;
  end loop;
  return code;
end;
$$;


--
-- Name: grant_superadmin_on_signup(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.grant_superadmin_on_signup() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if lower(coalesce(new.email, '')) = 'desk@delplanche.cloud' then
    insert into user_roles (user_id, role) values (new.id, 'super_admin')
    on conflict do nothing;
    insert into portal_admins (email, role, active)
    values (lower(new.email), 'admin', true)
    on conflict (email) do update set role = 'admin', active = true;
  end if;
  return new;
end;
$$;


--
-- Name: guard_profile_self_update(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guard_profile_self_update() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF public.current_user_id() IS NULL OR public.current_user_id() IS DISTINCT FROM NEW.id THEN
    RETURN NEW;
  END IF;

  IF public.is_active_admin(public.current_user_id()) THEN
    RETURN NEW;
  END IF;

  NEW.active := OLD.active;
  NEW.role := OLD.role;
  NEW.hoefjes_balance := OLD.hoefjes_balance;
  NEW.behaalde_badges := OLD.behaalde_badges;
  NEW.email := OLD.email;
  NEW.id := OLD.id;
  RETURN NEW;
END;
$$;


--
-- Name: handle_new_user(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.handle_new_user() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  _email text := lower(coalesce(NEW.email, ''));
  _role public.app_role := public.access_role_for_email(_email);
  _allowed boolean := _role IS NOT NULL;
BEGIN
  INSERT INTO public.profiles (id, full_name, email, avatar_url, active)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'name', ''),
    COALESCE(NEW.email, ''),
    NEW.raw_user_meta_data ->> 'avatar_url',
    _allowed
  )
  ON CONFLICT (id) DO NOTHING;

  IF _allowed THEN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.id, _role)
    ON CONFLICT (user_id, role) DO NOTHING;
  END IF;

  RETURN NEW;
END; $$;


--
-- Name: has_permission(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.has_permission(_user_id uuid, _permission text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.user_roles ur
      JOIN public.profiles p ON p.id = ur.user_id
      JOIN public.role_permissions rp ON rp.role = ur.role
     WHERE ur.user_id = _user_id AND p.active AND rp.permission = _permission AND rp.allowed
       AND (public.current_user_id() IS NULL OR _user_id = public.current_user_id())
  )
$$;


--
-- Name: has_role(uuid, public.app_role); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$ SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role) $$;


--
-- Name: is_active_admin(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_active_admin(_user_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (
    select 1 from public.user_roles ur
    join public.profiles p on p.id = ur.user_id
    where ur.user_id = _user_id and p.active
      and ur.role in ('admin'::public.app_role, 'super_admin'::public.app_role, 'owner'::public.app_role)
  )
$$;


--
-- Name: is_staff(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_staff(_user_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.user_id = _user_id AND p.active
  )
$$;


--
-- Name: is_team_member(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_team_member(_user_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_permissions up
     WHERE up.user_id = _user_id
       AND up.role IN ('super_admin', 'admin', 'staff')
  ) OR EXISTS (
    SELECT 1 FROM public.user_roles ur
     WHERE ur.user_id = _user_id
       AND ur.role IN ('super_admin', 'admin', 'staff')
  )
$$;


--
-- Name: master_admin_email(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.master_admin_email() RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$ SELECT 'jona@delplanche.com'::text $$;


--
-- Name: protect_master_admin_role(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.protect_master_admin_role() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE target_email text;
BEGIN
  SELECT lower(email) INTO target_email FROM public.profiles WHERE id = OLD.user_id;
  IF target_email = public.master_admin_email() AND OLD.role = 'admin' THEN
    RAISE EXCEPTION 'De beheerdersrol van de master admin kan niet worden gewijzigd.';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END; $$;


--
-- Name: set_current_user_id(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_current_user_id(_user_id uuid) RETURNS void
    LANGUAGE sql
    AS $$ SELECT set_config('app.current_user_id', coalesce(_user_id::text, ''), true) $$;


--
-- Name: sync_app_user_to_profile(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sync_app_user_to_profile() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
    begin
      insert into public.profiles (id, email, full_name, first_name, last_name, avatar_url, active, updated_at)
      values (new.id, new.email, new.name,
              nullif(split_part(coalesce(new.name, ''), ' ', 1), ''),
              nullif(trim(substr(coalesce(new.name, ''), length(split_part(coalesce(new.name, ''), ' ', 1)) + 1)), ''),
              new.avatar_url, true, now())
      on conflict (id) do update set
        email = coalesce(public.profiles.email, excluded.email),
        full_name = coalesce(public.profiles.full_name, excluded.full_name),
        first_name = coalesce(public.profiles.first_name, excluded.first_name),
        last_name = coalesce(public.profiles.last_name, excluded.last_name),
        avatar_url = coalesce(public.profiles.avatar_url, excluded.avatar_url),
        updated_at = now();
      return new;
    end $$;


--
-- Name: sync_master_admin_role(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sync_master_admin_role() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF lower(COALESCE(NEW.email, '')) = public.master_admin_email() THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin')
    ON CONFLICT (user_id, role) DO NOTHING;
    DELETE FROM public.user_roles WHERE user_id = NEW.id AND role <> 'admin';
  END IF;
  RETURN NULL;
END; $$;


--
-- Name: sync_profile_full_name(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sync_profile_full_name() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.first_name IS NOT NULL OR NEW.last_name IS NOT NULL THEN
    NEW.full_name := NULLIF(trim(concat_ws(' ', NULLIF(trim(coalesce(NEW.first_name, '')), ''), NULLIF(trim(coalesce(NEW.last_name, '')), ''))), '');
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: touch_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.touch_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;


--
-- Name: update_updated_at_column(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_updated_at_column() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;


--
-- Name: academies_korte_code_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.academies_korte_code_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: academies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.academies (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    diersoort_naam text NOT NULL,
    slug text NOT NULL,
    badge_icon text DEFAULT 'PawPrint'::text NOT NULL,
    vragen_per_test integer DEFAULT 5 NOT NULL,
    slaag_grens integer DEFAULT 4 NOT NULL,
    beschrijving text,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    diersoort_naam_fr text,
    diersoort_naam_en text,
    beschrijving_fr text,
    beschrijving_en text,
    categorie text DEFAULT 'boerderij'::text NOT NULL,
    prioriteit integer DEFAULT 100 NOT NULL,
    status text DEFAULT 'gepubliceerd'::text NOT NULL,
    created_by uuid,
    review_requested_by uuid,
    review_requested_at timestamp with time zone,
    review_note text,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    korte_code integer DEFAULT nextval('public.academies_korte_code_seq'::regclass),
    cover_image_url text,
    cover_image_alt text,
    vragen_per_test_kids smallint,
    vragen_per_test_16plus smallint,
    slaag_grens_kids smallint,
    slaag_grens_16plus smallint,
    CONSTRAINT academies_slaag_grens_check CHECK ((slaag_grens > 0)),
    CONSTRAINT academies_status_check CHECK ((status = ANY (ARRAY['concept'::text, 'wacht_op_goedkeuring'::text, 'gepubliceerd'::text]))),
    CONSTRAINT academies_vragen_per_test_check CHECK ((vragen_per_test > 0))
);


--
-- Name: COLUMN academies.cover_image_url; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.academies.cover_image_url IS 'URL van de coverafbeelding (mediabibliotheek of extern), getoond op de academykaart.';


--
-- Name: COLUMN academies.cover_image_alt; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.academies.cover_image_alt IS 'Alt-tekst van de coverafbeelding, voor schermlezers en SEO.';


--
-- Name: academy_pogingen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.academy_pogingen (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    academy_id uuid NOT NULL,
    doelgroep text NOT NULL,
    taal text NOT NULL,
    gestart_op timestamp with time zone DEFAULT now() NOT NULL,
    laatste_activiteit timestamp with time zone DEFAULT now() NOT NULL,
    afgerond_op timestamp with time zone,
    vragen_totaal smallint DEFAULT 0 NOT NULL,
    beantwoord smallint DEFAULT 0 NOT NULL,
    juist smallint DEFAULT 0 NOT NULL,
    laatste_module smallint DEFAULT 1 NOT NULL,
    status text DEFAULT 'bezig'::text NOT NULL,
    CONSTRAINT academy_pogingen_doelgroep_check CHECK ((doelgroep = ANY (ARRAY['kids'::text, '16plus'::text]))),
    CONSTRAINT academy_pogingen_status_check CHECK ((status = ANY (ARRAY['bezig'::text, 'geslaagd'::text, 'gezakt'::text]))),
    CONSTRAINT academy_pogingen_taal_check CHECK ((taal = ANY (ARRAY['nl'::text, 'fr'::text, 'en'::text])))
);


--
-- Name: TABLE academy_pogingen; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.academy_pogingen IS 'Anonieme examenpogingen voor statistieken (slaagkans, uitval, gemiddelde score).';


--
-- Name: academy_publish_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.academy_publish_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    academy_id uuid NOT NULL,
    requested_by uuid NOT NULL,
    requester_email text,
    note text,
    status text DEFAULT 'open'::text NOT NULL,
    decided_by uuid,
    decided_at timestamp with time zone,
    decision_note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT academy_publish_requests_status_check CHECK ((status = ANY (ARRAY['open'::text, 'goedgekeurd'::text, 'afgewezen'::text])))
);


--
-- Name: academy_vraag_stats; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.academy_vraag_stats (
    vraag_id uuid NOT NULL,
    taal text NOT NULL,
    doelgroep text NOT NULL,
    gesteld integer DEFAULT 0 NOT NULL,
    juist integer DEFAULT 0 NOT NULL,
    CONSTRAINT academy_vraag_stats_doelgroep_check CHECK ((doelgroep = ANY (ARRAY['kids'::text, '16plus'::text]))),
    CONSTRAINT academy_vraag_stats_taal_check CHECK ((taal = ANY (ARRAY['nl'::text, 'fr'::text, 'en'::text])))
);


--
-- Name: TABLE academy_vraag_stats; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.academy_vraag_stats IS 'Geaggregeerde antwoordkwaliteit per vraag, taal en leeftijdsspoor.';


--
-- Name: academy_vragen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.academy_vragen (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    academy_id uuid NOT NULL,
    vraag_tekst text NOT NULL,
    opties jsonb NOT NULL,
    correcte_optie_index integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    vraag_tekst_fr text,
    vraag_tekst_en text,
    opties_fr jsonb,
    opties_en jsonb,
    module smallint DEFAULT 1 NOT NULL,
    vraag_type text DEFAULT 'tekst'::text NOT NULL,
    media_url text,
    media_alt text,
    wist_je_dat text,
    wist_je_dat_fr text,
    wist_je_dat_en text,
    doelgroep text DEFAULT 'beide'::text NOT NULL,
    variant_groep text,
    verplicht boolean DEFAULT false NOT NULL,
    moeilijkheid smallint DEFAULT 2 NOT NULL,
    correct_getal numeric,
    getal_marge numeric DEFAULT 0 NOT NULL,
    getal_eenheid text,
    getal_eenheid_fr text,
    getal_eenheid_en text,
    CONSTRAINT academy_vragen_correcte_optie_index_check CHECK ((correcte_optie_index >= 0)),
    CONSTRAINT academy_vragen_doelgroep_check CHECK ((doelgroep = ANY (ARRAY['kids'::text, '16plus'::text, 'beide'::text]))),
    CONSTRAINT academy_vragen_module_check CHECK (((module >= 1) AND (module <= 3))),
    CONSTRAINT academy_vragen_vraag_type_check CHECK (((vraag_type IS NULL) OR (vraag_type = ANY (ARRAY['tekst'::text, 'beeld'::text, 'audio'::text, 'getal'::text]))))
);


--
-- Name: COLUMN academy_vragen.variant_groep; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.academy_vragen.variant_groep IS 'Vragen met dezelfde groep toetsen hetzelfde: hoogstens één per ronde.';


--
-- Name: COLUMN academy_vragen.verplicht; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.academy_vragen.verplicht IS 'Essentiële welzijnsvraag: wordt altijd gesteld.';


--
-- Name: COLUMN academy_vragen.moeilijkheid; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.academy_vragen.moeilijkheid IS '1 = makkelijk, 2 = gemiddeld, 3 = moeilijk.';


--
-- Name: COLUMN academy_vragen.correct_getal; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.academy_vragen.correct_getal IS 'Juist getal bij vraag_type = getal.';


--
-- Name: COLUMN academy_vragen.getal_marge; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.academy_vragen.getal_marge IS 'Toegestane afwijking op correct_getal.';


--
-- Name: album_photos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.album_photos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    album_key text NOT NULL,
    url text NOT NULL,
    storage_key text,
    alt_nl text DEFAULT ''::text NOT NULL,
    alt_fr text DEFAULT ''::text NOT NULL,
    alt_en text DEFAULT ''::text NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    created_by text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: allowed_emails; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.allowed_emails (
    email text NOT NULL,
    role public.app_role DEFAULT 'staff'::public.app_role NOT NULL,
    note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: animal_care_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.animal_care_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    animal_id integer NOT NULL,
    status text DEFAULT 'ok'::text NOT NULL,
    note text,
    logged_on date DEFAULT CURRENT_DATE NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: animals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.animals (
    id integer NOT NULL,
    organisation_id integer NOT NULL,
    name character varying(100) NOT NULL,
    species character varying(100) NOT NULL,
    description text,
    image_url character varying(512),
    persona_prompt text NOT NULL,
    qr_hash character varying(64) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    gallery_urls text[] DEFAULT '{}'::text[] NOT NULL,
    arrived_on date
);


--
-- Name: animals_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.animals_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: animals_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.animals_id_seq OWNED BY public.animals.id;


--
-- Name: api_keys; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.api_keys (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    key_hash text NOT NULL,
    prefix text NOT NULL,
    scopes jsonb DEFAULT '[]'::jsonb NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    last_used_at timestamp with time zone,
    created_by text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: app_auth_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.app_auth_tokens (
    token text NOT NULL,
    kind text NOT NULL,
    email text NOT NULL,
    user_id uuid,
    redirect_to text,
    expires_at timestamp with time zone NOT NULL,
    used_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: app_follows; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.app_follows (
    follower_id uuid NOT NULL,
    followee_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT app_follows_check CHECK ((follower_id <> followee_id))
);


--
-- Name: app_mfa; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.app_mfa (
    user_id uuid NOT NULL,
    totp_secret_enc text,
    totp_pending_enc text,
    totp_enabled_at timestamp with time zone,
    phone text,
    phone_country text,
    phone_verified_at timestamp with time zone,
    phone_method text,
    recovery_hashes text[] DEFAULT '{}'::text[] NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: app_mfa_codes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.app_mfa_codes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    kind text NOT NULL,
    purpose text NOT NULL,
    code_hash text NOT NULL,
    code_plain text,
    phone text,
    country text,
    status text DEFAULT 'pending'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    decided_by text,
    decided_at timestamp with time zone,
    expires_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    tg_chat_id bigint,
    CONSTRAINT app_mfa_codes_kind_check CHECK ((kind = ANY (ARRAY['sms'::text, 'intl'::text, 'telegram'::text]))),
    CONSTRAINT app_mfa_codes_purpose_check CHECK ((purpose = ANY (ARRAY['setup'::text, 'login'::text]))),
    CONSTRAINT app_mfa_codes_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'used'::text])))
);


--
-- Name: app_public_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.app_public_profiles (
    user_id uuid NOT NULL,
    public_id text NOT NULL,
    username text,
    username_source text,
    is_public boolean DEFAULT false NOT NULL,
    show_name boolean DEFAULT true NOT NULL,
    show_timeline boolean DEFAULT true NOT NULL,
    show_badges boolean DEFAULT true NOT NULL,
    show_certificates boolean DEFAULT true NOT NULL,
    show_hooi boolean DEFAULT true NOT NULL,
    show_follows boolean DEFAULT true NOT NULL,
    bio text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT app_public_profiles_bio_check CHECK ((char_length(bio) <= 280)),
    CONSTRAINT app_public_profiles_public_id_check CHECK ((public_id ~ '^[a-z2-9]{10}$'::text))
);


--
-- Name: app_user_email_changes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.app_user_email_changes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    new_email text NOT NULL,
    token text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    consumed_at timestamp with time zone
);


--
-- Name: app_user_identities; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.app_user_identities (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    provider text NOT NULL,
    instance text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    subject text,
    email text,
    last_used_at timestamp with time zone
);


--
-- Name: app_users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.app_users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email text NOT NULL,
    password_hash text,
    name text,
    avatar_url text,
    email_verified_at timestamp with time zone,
    last_login_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    role text DEFAULT 'user'::text NOT NULL,
    auth_provider text,
    rout_id text,
    email_verified boolean DEFAULT false NOT NULL,
    is_verified_person boolean DEFAULT false NOT NULL,
    is_verified_business boolean DEFAULT false NOT NULL,
    is_influencer boolean DEFAULT false NOT NULL
);


--
-- Name: audit_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_log (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    actor_id uuid,
    actor_email text,
    action text NOT NULL,
    entity text NOT NULL,
    entity_id text,
    summary text,
    details jsonb
);


--
-- Name: blocked_dates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.blocked_dates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    date date NOT NULL,
    reason text DEFAULT 'Sluitingsdag'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: booking_assignments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.booking_assignments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    booking_id uuid NOT NULL,
    profile_id uuid NOT NULL,
    task text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: booking_notes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.booking_notes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    booking_id uuid NOT NULL,
    author_id uuid,
    author_name text DEFAULT ''::text NOT NULL,
    body text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: booking_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.booking_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    request_type text NOT NULL,
    client_name text NOT NULL,
    client_email text NOT NULL,
    organization_type text,
    status text DEFAULT 'pending'::text NOT NULL,
    details jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: booking_slot_rules; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.booking_slot_rules (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    formula_type text NOT NULL,
    weekday integer NOT NULL,
    start_time time without time zone NOT NULL,
    end_time time without time zone NOT NULL,
    max_capacity integer DEFAULT 1 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT booking_slot_rules_max_capacity_check CHECK ((max_capacity > 0)),
    CONSTRAINT booking_slot_rules_weekday_check CHECK (((weekday >= 0) AND (weekday <= 6)))
);


--
-- Name: booking_slots; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.booking_slots (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    formula_type text NOT NULL,
    date date NOT NULL,
    start_time time without time zone NOT NULL,
    end_time time without time zone NOT NULL,
    max_capacity integer DEFAULT 1 NOT NULL,
    booked_count integer DEFAULT 0 NOT NULL,
    is_blocked boolean DEFAULT false NOT NULL,
    note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT booking_slots_booked_count_check CHECK ((booked_count >= 0)),
    CONSTRAINT booking_slots_max_capacity_check CHECK ((max_capacity > 0))
);


--
-- Name: bookings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bookings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    reference text DEFAULT ('BK-'::text || upper(substr(md5((random())::text), 1, 6))) NOT NULL,
    type public.booking_type DEFAULT 'zaalverhuur'::public.booking_type NOT NULL,
    status public.booking_status DEFAULT 'nieuw'::public.booking_status NOT NULL,
    client_name text NOT NULL,
    client_org text,
    client_email text DEFAULT ''::text NOT NULL,
    client_phone text DEFAULT ''::text NOT NULL,
    event_date date NOT NULL,
    start_time time without time zone DEFAULT '09:00:00'::time without time zone NOT NULL,
    end_time time without time zone DEFAULT '17:00:00'::time without time zone NOT NULL,
    location_id text NOT NULL,
    guests_count integer DEFAULT 0 NOT NULL,
    options text[] DEFAULT '{}'::text[] NOT NULL,
    price numeric(10,2) DEFAULT 0 NOT NULL,
    day_status public.day_status DEFAULT 'verwacht'::public.day_status NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    lang text DEFAULT 'nl'::text NOT NULL,
    amount_cent integer DEFAULT 0 NOT NULL,
    payment_status text DEFAULT 'PENDING'::text NOT NULL,
    stripe_payment_intent_id text,
    paid_at timestamp with time zone,
    confirmation_sent_at timestamp with time zone,
    notes text,
    payment_id uuid,
    deleted_at timestamp with time zone,
    checked_in_at timestamp with time zone,
    CONSTRAINT bookings_lang_check CHECK ((lang = ANY (ARRAY['nl'::text, 'fr'::text, 'en'::text]))),
    CONSTRAINT bookings_payment_status_check CHECK ((payment_status = ANY (ARRAY['PENDING'::text, 'PAID'::text, 'FAILED'::text, 'CANCELLED'::text])))
);


--
-- Name: calendar_feed_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.calendar_feed_tokens (
    profile_id uuid NOT NULL,
    token text NOT NULL,
    include_assigned boolean DEFAULT true NOT NULL,
    include_schools boolean DEFAULT true NOT NULL,
    include_all boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: client_errors; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.client_errors (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    message text NOT NULL,
    error_name text,
    stack text,
    route text,
    boundary text,
    user_agent text,
    viewport text,
    language text,
    app_version text,
    user_id uuid,
    reported boolean DEFAULT false NOT NULL,
    contact_name text,
    contact_email text,
    contact_note text,
    resolved boolean DEFAULT false NOT NULL
);


--
-- Name: co_pilot_actions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.co_pilot_actions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    admin_email text,
    tool text NOT NULL,
    target_table text NOT NULL,
    target_id text,
    previous_value jsonb,
    new_value jsonb,
    undone_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: connections; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.connections (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    hub_id uuid NOT NULL,
    dataset_id uuid,
    name text NOT NULL,
    kind text DEFAULT 'api'::text NOT NULL,
    endpoint text,
    status text DEFAULT 'disconnected'::text NOT NULL,
    last_sync_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT connections_kind_check CHECK ((kind = ANY (ARRAY['api'::text, 'database'::text, 'webhook'::text, 'sftp'::text, 'file'::text]))),
    CONSTRAINT connections_status_check CHECK ((status = ANY (ARRAY['connected'::text, 'disconnected'::text, 'error'::text])))
);


--
-- Name: contact_routes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.contact_routes (
    key text NOT NULL,
    label text NOT NULL,
    recipients text[] DEFAULT '{}'::text[] NOT NULL,
    active boolean DEFAULT true NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by text
);


--
-- Name: datasets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.datasets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    hub_id uuid NOT NULL,
    name text NOT NULL,
    description text,
    format text DEFAULT 'csv'::text NOT NULL,
    record_count integer DEFAULT 0 NOT NULL,
    refreshed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT datasets_format_check CHECK ((format = ANY (ARRAY['csv'::text, 'json'::text, 'parquet'::text, 'postgres'::text, 'api'::text])))
);


--
-- Name: email_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    kind text NOT NULL,
    recipient_masked text NOT NULL,
    subject text,
    status text NOT NULL,
    error_code text,
    error_message text,
    duration_ms integer,
    smtp_host text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT email_events_status_check CHECK ((status = ANY (ARRAY['sent'::text, 'failed'::text, 'skipped'::text])))
);


--
-- Name: email_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    reference text,
    payment_id uuid,
    template text NOT NULL,
    lang text DEFAULT 'nl'::text NOT NULL,
    recipient text NOT NULL,
    subject text,
    status text DEFAULT 'pending'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    error_message text,
    provider_status integer,
    provider_message_id text,
    payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    sent_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT email_logs_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'sent'::text, 'failed'::text])))
);


--
-- Name: email_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_settings (
    key text NOT NULL,
    value text DEFAULT ''::text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by text
);


--
-- Name: email_template_media; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_template_media (
    template_id text NOT NULL,
    header_image_url text,
    banner_url text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by text
);


--
-- Name: event_registrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_registrations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    name text NOT NULL,
    email text NOT NULL,
    phone text DEFAULT ''::text NOT NULL,
    seats integer NOT NULL,
    note text DEFAULT ''::text NOT NULL,
    lang text DEFAULT 'nl'::text NOT NULL,
    status text NOT NULL,
    amount_cents integer DEFAULT 0 NOT NULL,
    stripe_session_id text,
    cancel_token text DEFAULT (md5(((random())::text || (clock_timestamp())::text)) || md5(((random())::text || (gen_random_uuid())::text))) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT event_registrations_seats_check CHECK (((seats >= 1) AND (seats <= 20))),
    CONSTRAINT event_registrations_status_check CHECK ((status = ANY (ARRAY['confirmed'::text, 'pending'::text, 'waitlist'::text, 'cancelled'::text])))
);


--
-- Name: events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title_nl text NOT NULL,
    title_fr text NOT NULL,
    title_en text NOT NULL,
    event_date date NOT NULL,
    start_time time without time zone NOT NULL,
    end_time time without time zone NOT NULL,
    location_id text NOT NULL,
    is_public boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    gallery_urls text[] DEFAULT '{}'::text[] NOT NULL,
    description_nl text DEFAULT ''::text NOT NULL,
    description_fr text DEFAULT ''::text NOT NULL,
    description_en text DEFAULT ''::text NOT NULL,
    capacity integer,
    price_cents integer DEFAULT 0 NOT NULL,
    registration_open boolean DEFAULT false NOT NULL,
    audience text DEFAULT ''::text NOT NULL,
    image_url text,
    CONSTRAINT events_location_check CHECK ((location_id = ANY (ARRAY['chalet'::text, 'zaal'::text, 'prairie'::text, 'boerderij'::text])))
);


--
-- Name: farm_zones; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.farm_zones (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    color text DEFAULT ''::text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: feature_flags; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.feature_flags (
    key text NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    label text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by text
);


--
-- Name: form_submissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.form_submissions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    form text NOT NULL,
    category text,
    name text,
    email text,
    subject text,
    message text,
    payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    recipients text[] DEFAULT '{}'::text[] NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    error text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    transport text,
    error_log text
);


--
-- Name: hubs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hubs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    slug text NOT NULL,
    name text NOT NULL,
    description text,
    owner_id text NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hubs_status_check CHECK ((status = ANY (ARRAY['active'::text, 'paused'::text, 'archived'::text])))
);


--
-- Name: infomaniak_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.infomaniak_events (
    id text NOT NULL,
    title text,
    starts_at timestamp with time zone,
    ends_at timestamp with time zone,
    location text,
    payload jsonb,
    synced_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: infomaniak_sync_state; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.infomaniak_sync_state (
    scope text NOT NULL,
    last_sync_at timestamp with time zone,
    last_status text,
    last_message text,
    item_count integer DEFAULT 0 NOT NULL
);


--
-- Name: locations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.locations (
    id text NOT NULL,
    name text NOT NULL,
    capacity integer DEFAULT 0 NOT NULL,
    base_price numeric(10,2) DEFAULT 0 NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL
);


--
-- Name: mastodon_apps; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.mastodon_apps (
    instance text NOT NULL,
    client_id text NOT NULL,
    client_secret text NOT NULL,
    redirect_uri text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: maxim_announcements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.maxim_announcements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text NOT NULL,
    body text DEFAULT ''::text NOT NULL,
    starts_at timestamp with time zone,
    ends_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: media_assets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.media_assets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    filename text NOT NULL,
    mime_type text NOT NULL,
    byte_size integer DEFAULT 0 NOT NULL,
    width integer,
    height integer,
    category text DEFAULT 'general'::text NOT NULL,
    title text DEFAULT ''::text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    alt_text text DEFAULT ''::text NOT NULL,
    data_base64 text,
    created_by text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    storage_url text,
    storage_key text
);


--
-- Name: opening_exceptions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.opening_exceptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    date_from date NOT NULL,
    date_to date NOT NULL,
    closed boolean DEFAULT true NOT NULL,
    open_time time without time zone,
    close_time time without time zone,
    reason_nl text DEFAULT ''::text NOT NULL,
    reason_fr text DEFAULT ''::text NOT NULL,
    reason_en text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: opening_hours; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.opening_hours (
    id integer NOT NULL,
    weekday integer NOT NULL,
    season text NOT NULL,
    is_open boolean DEFAULT false NOT NULL,
    open_time time without time zone,
    close_time time without time zone,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT opening_hours_season_check CHECK ((season = ANY (ARRAY['zomer'::text, 'winter'::text]))),
    CONSTRAINT opening_hours_weekday_check CHECK (((weekday >= 0) AND (weekday <= 6)))
);


--
-- Name: opening_hours_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.opening_hours_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: opening_hours_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.opening_hours_id_seq OWNED BY public.opening_hours.id;


--
-- Name: operational_hours; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.operational_hours (
    id integer NOT NULL,
    organisation_id integer NOT NULL,
    day_of_week integer NOT NULL,
    open_time time without time zone NOT NULL,
    close_time time without time zone NOT NULL,
    audience_type character varying(50) DEFAULT 'public'::character varying NOT NULL,
    CONSTRAINT operational_hours_day_of_week_check CHECK (((day_of_week >= 0) AND (day_of_week <= 6)))
);


--
-- Name: operational_hours_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.operational_hours_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: operational_hours_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.operational_hours_id_seq OWNED BY public.operational_hours.id;


--
-- Name: order_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_items (
    id integer NOT NULL,
    order_id integer NOT NULL,
    product_id integer,
    quantity integer NOT NULL,
    price_at_purchase_cents integer NOT NULL
);


--
-- Name: order_items_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.order_items_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: order_items_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.order_items_id_seq OWNED BY public.order_items.id;


--
-- Name: order_notification_recipients; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_notification_recipients (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    label text NOT NULL,
    email text,
    phone text,
    notify_email boolean DEFAULT true NOT NULL,
    notify_sms boolean DEFAULT false NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: order_status_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_status_history (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id integer NOT NULL,
    status text NOT NULL,
    note text,
    changed_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: orders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.orders (
    id integer NOT NULL,
    organisation_id integer NOT NULL,
    structured_communication character varying(30) NOT NULL,
    total_price_cents integer NOT NULL,
    pickup_slot timestamp with time zone NOT NULL,
    payment_status character varying(50) DEFAULT 'pending'::character varying NOT NULL,
    payment_method character varying(50),
    customer_email character varying(255),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    stripe_payment_intent_id text,
    lang text DEFAULT 'nl'::text NOT NULL,
    customer_name text,
    paid_at timestamp with time zone,
    reference text,
    order_reference text,
    invoice_url text,
    invoice_number text,
    pickup_uuid uuid DEFAULT gen_random_uuid() NOT NULL,
    packaging_option text DEFAULT 'BYO'::text NOT NULL,
    fulfilled_at timestamp with time zone,
    fulfilled_by text,
    pickup_code text DEFAULT public.gen_pickup_code(),
    printed_at timestamp with time zone,
    printed_by uuid
);


--
-- Name: orders_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.orders_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: orders_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.orders_id_seq OWNED BY public.orders.id;


--
-- Name: organisations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.organisations (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    slug character varying(100) NOT NULL,
    email character varying(255) NOT NULL,
    phone character varying(50),
    street character varying(255) NOT NULL,
    house_number character varying(20) NOT NULL,
    postal_code character varying(20) NOT NULL,
    city character varying(100) NOT NULL,
    country character varying(100) DEFAULT 'Belgium'::character varying,
    iban character varying(34),
    bic character varying(11),
    vision text,
    lat numeric(9,6),
    lon numeric(9,6),
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: organisations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.organisations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: organisations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.organisations_id_seq OWNED BY public.organisations.id;


--
-- Name: packages_pricing; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.packages_pricing (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    category text NOT NULL,
    title_nl text NOT NULL,
    title_fr text DEFAULT ''::text NOT NULL,
    description_nl text DEFAULT ''::text NOT NULL,
    description_fr text DEFAULT ''::text NOT NULL,
    base_price numeric(10,2) DEFAULT 0 NOT NULL,
    price_unit text DEFAULT 'per persoon'::text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: page_content_blocks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.page_content_blocks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    page_key text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    active boolean DEFAULT true NOT NULL,
    image_url text,
    title_nl text DEFAULT ''::text NOT NULL,
    title_fr text DEFAULT ''::text NOT NULL,
    title_en text DEFAULT ''::text NOT NULL,
    text_nl text DEFAULT ''::text NOT NULL,
    text_fr text DEFAULT ''::text NOT NULL,
    text_en text DEFAULT ''::text NOT NULL,
    price numeric,
    price_label_nl text DEFAULT ''::text NOT NULL,
    price_label_fr text DEFAULT ''::text NOT NULL,
    price_label_en text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by text
);


--
-- Name: page_content_pages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.page_content_pages (
    page_key text NOT NULL,
    hero_image_url text,
    hero_title_nl text DEFAULT ''::text NOT NULL,
    hero_title_fr text DEFAULT ''::text NOT NULL,
    hero_title_en text DEFAULT ''::text NOT NULL,
    hero_text_nl text DEFAULT ''::text NOT NULL,
    hero_text_fr text DEFAULT ''::text NOT NULL,
    hero_text_en text DEFAULT ''::text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by text,
    gallery_urls text[] DEFAULT '{}'::text[] NOT NULL
);


--
-- Name: payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    kind text NOT NULL,
    reference text NOT NULL,
    stripe_payment_intent_id text,
    status text DEFAULT 'pending'::text NOT NULL,
    amount_cent integer DEFAULT 0 NOT NULL,
    vat_rate numeric(5,2) DEFAULT 21 NOT NULL,
    currency text DEFAULT 'eur'::text NOT NULL,
    customer_name text,
    customer_email text NOT NULL,
    lang text DEFAULT 'nl'::text NOT NULL,
    description text,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    paid_at timestamp with time zone,
    confirmation_sent_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT payments_kind_check CHECK ((kind = ANY (ARRAY['donation'::text, 'ticket'::text, 'invoice'::text, 'shop'::text]))),
    CONSTRAINT payments_lang_check CHECK ((lang = ANY (ARRAY['nl'::text, 'fr'::text, 'en'::text]))),
    CONSTRAINT payments_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'paid'::text, 'failed'::text, 'refunded'::text])))
);


--
-- Name: playing_with_neon; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.playing_with_neon (
    id integer NOT NULL,
    name text NOT NULL,
    value real
);


--
-- Name: playing_with_neon_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.playing_with_neon_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: playing_with_neon_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.playing_with_neon_id_seq OWNED BY public.playing_with_neon.id;


--
-- Name: portal_admins; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.portal_admins (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email text NOT NULL,
    role text DEFAULT 'admin'::text NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: pricing_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pricing_items (
    key text NOT NULL,
    amount numeric DEFAULT 0 NOT NULL,
    label_nl text DEFAULT ''::text NOT NULL,
    label_fr text DEFAULT ''::text NOT NULL,
    label_en text DEFAULT ''::text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by text
);


--
-- Name: product_images; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_images (
    id bigint NOT NULL,
    product_id bigint NOT NULL,
    media_id text,
    url text,
    alt text,
    "position" integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    is_primary boolean DEFAULT false NOT NULL,
    is_hover boolean DEFAULT false NOT NULL,
    file_key text
);


--
-- Name: product_images_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.product_images ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.product_images_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: products; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.products (
    id integer NOT NULL,
    organisation_id integer NOT NULL,
    title character varying(255) NOT NULL,
    description text,
    image_url character varying(512),
    price_cents integer NOT NULL,
    stock_quantity integer DEFAULT 0 NOT NULL,
    is_packaging_free boolean DEFAULT true NOT NULL,
    c2c_eligible boolean DEFAULT false NOT NULL,
    c2c_refund_value_cents integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    title_nl text,
    title_fr text,
    title_en text,
    desc_nl text,
    desc_fr text,
    desc_en text,
    is_catalog boolean DEFAULT true NOT NULL,
    availability text DEFAULT 'available'::text NOT NULL,
    required_level smallint,
    deleted_at timestamp with time zone,
    CONSTRAINT products_availability_check CHECK ((availability = ANY (ARRAY['available'::text, 'coming_soon'::text, 'out_of_stock'::text])))
);


--
-- Name: products_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.products_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: products_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.products_id_seq OWNED BY public.products.id;


--
-- Name: profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.profiles (
    id uuid NOT NULL,
    full_name text,
    avatar_url text,
    email text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    behaalde_badges jsonb DEFAULT '[]'::jsonb NOT NULL,
    phone text,
    street text,
    postal_code text,
    city text,
    notify_orders boolean DEFAULT true NOT NULL,
    notify_academy boolean DEFAULT true NOT NULL,
    notify_newsletter boolean DEFAULT false NOT NULL,
    hoefjes_balance integer DEFAULT 0 NOT NULL,
    role text,
    active boolean DEFAULT true NOT NULL,
    first_name text,
    last_name text
);


--
-- Name: rate_limits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.rate_limits (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    bucket text NOT NULL,
    identifier text NOT NULL,
    occurred_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: role_meta; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.role_meta (
    role text NOT NULL,
    label_nl text NOT NULL,
    label_fr text NOT NULL,
    label_en text NOT NULL,
    builtin boolean DEFAULT false NOT NULL,
    sort_order integer DEFAULT 100 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: role_permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.role_permissions (
    role public.app_role NOT NULL,
    permission text NOT NULL,
    allowed boolean DEFAULT false NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: services; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.services (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title_fr text NOT NULL,
    title_nl text NOT NULL,
    title_en text NOT NULL,
    desc_fr text DEFAULT ''::text NOT NULL,
    desc_nl text DEFAULT ''::text NOT NULL,
    desc_en text DEFAULT ''::text NOT NULL,
    price numeric(10,2) DEFAULT 0 NOT NULL,
    location_id text NOT NULL,
    active boolean DEFAULT true NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT services_location_check CHECK ((location_id = ANY (ARRAY['chalet'::text, 'zaal'::text, 'prairie'::text, 'boerderij'::text])))
);


--
-- Name: site_announcements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.site_announcements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    active boolean DEFAULT false NOT NULL,
    tone text DEFAULT 'info'::text NOT NULL,
    message_nl text DEFAULT ''::text NOT NULL,
    message_fr text DEFAULT ''::text NOT NULL,
    message_en text DEFAULT ''::text NOT NULL,
    link_url text,
    link_label_nl text,
    link_label_fr text,
    link_label_en text,
    starts_at timestamp with time zone,
    ends_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by text
);


--
-- Name: site_pages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.site_pages (
    key text NOT NULL,
    status text DEFAULT 'visible'::text NOT NULL,
    visible_from timestamp with time zone,
    visible_to timestamp with time zone,
    notice_nl text,
    notice_fr text,
    notice_en text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by text
);


--
-- Name: site_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.site_settings (
    key text NOT NULL,
    value_nl text DEFAULT ''::text NOT NULL,
    value_fr text DEFAULT ''::text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    value jsonb DEFAULT '{}'::jsonb NOT NULL,
    updated_by text
);


--
-- Name: smtp_config; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.smtp_config (
    id boolean DEFAULT true NOT NULL,
    host text,
    port integer,
    username text,
    password text,
    from_address text,
    from_name text,
    secure boolean,
    updated_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT smtp_config_id_check CHECK (id)
);


--
-- Name: social_hidden_posts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.social_hidden_posts (
    id bigint NOT NULL,
    platform text NOT NULL,
    post_id text NOT NULL,
    hidden_by text,
    reden text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: social_hidden_posts_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.social_hidden_posts ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.social_hidden_posts_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: social_posts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.social_posts (
    id bigint NOT NULL,
    platform text DEFAULT 'eigen'::text NOT NULL,
    tekst_nl text DEFAULT ''::text NOT NULL,
    tekst_fr text DEFAULT ''::text NOT NULL,
    tekst_en text DEFAULT ''::text NOT NULL,
    media_url text,
    media_id uuid,
    link text,
    gepubliceerd_op timestamp with time zone DEFAULT now() NOT NULL,
    actief boolean DEFAULT true NOT NULL,
    created_by text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: social_posts_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.social_posts ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.social_posts_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: sponsorships; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sponsorships (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    animal_id integer,
    animal_name text NOT NULL,
    tier text NOT NULL,
    amount_cents integer NOT NULL,
    "interval" text DEFAULT 'month'::text NOT NULL,
    sponsor_name text NOT NULL,
    sponsor_email text NOT NULL,
    lang text DEFAULT 'nl'::text NOT NULL,
    stripe_session_id text,
    stripe_subscription_id text,
    status text DEFAULT 'pending'::text NOT NULL,
    certificate_id text,
    paid_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: stages_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.stages_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title_nl text NOT NULL,
    title_fr text DEFAULT ''::text NOT NULL,
    season text DEFAULT ''::text NOT NULL,
    start_date date NOT NULL,
    end_date date NOT NULL,
    age_range text DEFAULT ''::text NOT NULL,
    max_capacity integer DEFAULT 0 NOT NULL,
    booked_count integer DEFAULT 0 NOT NULL,
    price numeric(10,2) DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL
);


--
-- Name: tasks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tasks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    zone_id uuid,
    title text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    status text DEFAULT 'open'::text NOT NULL,
    priority text DEFAULT 'normaal'::text NOT NULL,
    assigned_to uuid,
    due_date date,
    completed_at timestamp with time zone,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT tasks_priority_check CHECK ((priority = ANY (ARRAY['laag'::text, 'normaal'::text, 'hoog'::text]))),
    CONSTRAINT tasks_status_check CHECK ((status = ANY (ARRAY['open'::text, 'bezig'::text, 'afgerond'::text, 'geannuleerd'::text])))
);


--
-- Name: team_avatars; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.team_avatars (
    person_key text NOT NULL,
    image_url text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by text
);


--
-- Name: transparency_docs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.transparency_docs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title_nl text NOT NULL,
    title_fr text DEFAULT ''::text NOT NULL,
    year integer NOT NULL,
    category text NOT NULL,
    pdf_url text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: user_permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_permissions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    email text NOT NULL,
    role text NOT NULL,
    scopes text[] DEFAULT '{}'::text[] NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT user_permissions_role_check CHECK ((role = ANY (ARRAY['super_admin'::text, 'admin'::text, 'staff'::text])))
);


--
-- Name: user_roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    role public.app_role NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: user_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_tokens (
    user_id uuid NOT NULL,
    provider text NOT NULL,
    access_token text,
    refresh_token text,
    scope text,
    expires_at timestamp with time zone,
    last_sync_at timestamp with time zone,
    last_status text,
    last_message text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: webauthn_challenges; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.webauthn_challenges (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email text,
    user_id uuid,
    challenge text NOT NULL,
    purpose text NOT NULL,
    expires_at timestamp with time zone DEFAULT (now() + '00:05:00'::interval) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: webauthn_credentials; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.webauthn_credentials (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    credential_id text NOT NULL,
    public_key text NOT NULL,
    counter bigint DEFAULT 0 NOT NULL,
    transports text[] DEFAULT '{}'::text[] NOT NULL,
    device_name text,
    backed_up boolean DEFAULT false NOT NULL,
    last_used_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: welcome_mail_sent; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.welcome_mail_sent (
    email text NOT NULL,
    sent_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: animals id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.animals ALTER COLUMN id SET DEFAULT nextval('public.animals_id_seq'::regclass);


--
-- Name: opening_hours id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.opening_hours ALTER COLUMN id SET DEFAULT nextval('public.opening_hours_id_seq'::regclass);


--
-- Name: operational_hours id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.operational_hours ALTER COLUMN id SET DEFAULT nextval('public.operational_hours_id_seq'::regclass);


--
-- Name: order_items id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items ALTER COLUMN id SET DEFAULT nextval('public.order_items_id_seq'::regclass);


--
-- Name: orders id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders ALTER COLUMN id SET DEFAULT nextval('public.orders_id_seq'::regclass);


--
-- Name: organisations id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organisations ALTER COLUMN id SET DEFAULT nextval('public.organisations_id_seq'::regclass);


--
-- Name: playing_with_neon id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.playing_with_neon ALTER COLUMN id SET DEFAULT nextval('public.playing_with_neon_id_seq'::regclass);


--
-- Name: products id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products ALTER COLUMN id SET DEFAULT nextval('public.products_id_seq'::regclass);


--
-- Name: academies academies_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.academies
    ADD CONSTRAINT academies_pkey PRIMARY KEY (id);


--
-- Name: academies academies_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.academies
    ADD CONSTRAINT academies_slug_key UNIQUE (slug);


--
-- Name: academy_pogingen academy_pogingen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.academy_pogingen
    ADD CONSTRAINT academy_pogingen_pkey PRIMARY KEY (id);


--
-- Name: academy_publish_requests academy_publish_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.academy_publish_requests
    ADD CONSTRAINT academy_publish_requests_pkey PRIMARY KEY (id);


--
-- Name: academy_vraag_stats academy_vraag_stats_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.academy_vraag_stats
    ADD CONSTRAINT academy_vraag_stats_pkey PRIMARY KEY (vraag_id, taal, doelgroep);


--
-- Name: academy_vragen academy_vragen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.academy_vragen
    ADD CONSTRAINT academy_vragen_pkey PRIMARY KEY (id);


--
-- Name: album_photos album_photos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.album_photos
    ADD CONSTRAINT album_photos_pkey PRIMARY KEY (id);


--
-- Name: allowed_emails allowed_emails_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.allowed_emails
    ADD CONSTRAINT allowed_emails_pkey PRIMARY KEY (email);


--
-- Name: animal_care_logs animal_care_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.animal_care_logs
    ADD CONSTRAINT animal_care_logs_pkey PRIMARY KEY (id);


--
-- Name: animals animals_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.animals
    ADD CONSTRAINT animals_pkey PRIMARY KEY (id);


--
-- Name: animals animals_qr_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.animals
    ADD CONSTRAINT animals_qr_hash_key UNIQUE (qr_hash);


--
-- Name: api_keys api_keys_key_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.api_keys
    ADD CONSTRAINT api_keys_key_hash_key UNIQUE (key_hash);


--
-- Name: api_keys api_keys_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.api_keys
    ADD CONSTRAINT api_keys_pkey PRIMARY KEY (id);


--
-- Name: app_auth_tokens app_auth_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_auth_tokens
    ADD CONSTRAINT app_auth_tokens_pkey PRIMARY KEY (token);


--
-- Name: app_follows app_follows_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_follows
    ADD CONSTRAINT app_follows_pkey PRIMARY KEY (follower_id, followee_id);


--
-- Name: app_mfa_codes app_mfa_codes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_mfa_codes
    ADD CONSTRAINT app_mfa_codes_pkey PRIMARY KEY (id);


--
-- Name: app_mfa app_mfa_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_mfa
    ADD CONSTRAINT app_mfa_pkey PRIMARY KEY (user_id);


--
-- Name: app_public_profiles app_public_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_public_profiles
    ADD CONSTRAINT app_public_profiles_pkey PRIMARY KEY (user_id);


--
-- Name: app_public_profiles app_public_profiles_public_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_public_profiles
    ADD CONSTRAINT app_public_profiles_public_id_key UNIQUE (public_id);


--
-- Name: app_public_profiles app_public_profiles_username_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_public_profiles
    ADD CONSTRAINT app_public_profiles_username_key UNIQUE (username);


--
-- Name: app_user_email_changes app_user_email_changes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_user_email_changes
    ADD CONSTRAINT app_user_email_changes_pkey PRIMARY KEY (id);


--
-- Name: app_user_email_changes app_user_email_changes_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_user_email_changes
    ADD CONSTRAINT app_user_email_changes_token_key UNIQUE (token);


--
-- Name: app_user_identities app_user_identities_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_user_identities
    ADD CONSTRAINT app_user_identities_pkey PRIMARY KEY (id);


--
-- Name: app_user_identities app_user_identities_user_id_provider_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_user_identities
    ADD CONSTRAINT app_user_identities_user_id_provider_key UNIQUE (user_id, provider);


--
-- Name: app_users app_users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_users
    ADD CONSTRAINT app_users_pkey PRIMARY KEY (id);


--
-- Name: audit_log audit_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_log
    ADD CONSTRAINT audit_log_pkey PRIMARY KEY (id);


--
-- Name: blocked_dates blocked_dates_date_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blocked_dates
    ADD CONSTRAINT blocked_dates_date_key UNIQUE (date);


--
-- Name: blocked_dates blocked_dates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blocked_dates
    ADD CONSTRAINT blocked_dates_pkey PRIMARY KEY (id);


--
-- Name: booking_assignments booking_assignments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_assignments
    ADD CONSTRAINT booking_assignments_pkey PRIMARY KEY (id);


--
-- Name: booking_notes booking_notes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_notes
    ADD CONSTRAINT booking_notes_pkey PRIMARY KEY (id);


--
-- Name: booking_requests booking_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_requests
    ADD CONSTRAINT booking_requests_pkey PRIMARY KEY (id);


--
-- Name: booking_slot_rules booking_slot_rules_formula_type_weekday_start_time_end_time_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_slot_rules
    ADD CONSTRAINT booking_slot_rules_formula_type_weekday_start_time_end_time_key UNIQUE (formula_type, weekday, start_time, end_time);


--
-- Name: booking_slot_rules booking_slot_rules_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_slot_rules
    ADD CONSTRAINT booking_slot_rules_pkey PRIMARY KEY (id);


--
-- Name: booking_slots booking_slots_formula_type_date_start_time_end_time_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_slots
    ADD CONSTRAINT booking_slots_formula_type_date_start_time_end_time_key UNIQUE (formula_type, date, start_time, end_time);


--
-- Name: booking_slots booking_slots_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_slots
    ADD CONSTRAINT booking_slots_pkey PRIMARY KEY (id);


--
-- Name: bookings bookings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bookings
    ADD CONSTRAINT bookings_pkey PRIMARY KEY (id);


--
-- Name: calendar_feed_tokens calendar_feed_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.calendar_feed_tokens
    ADD CONSTRAINT calendar_feed_tokens_pkey PRIMARY KEY (profile_id);


--
-- Name: calendar_feed_tokens calendar_feed_tokens_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.calendar_feed_tokens
    ADD CONSTRAINT calendar_feed_tokens_token_key UNIQUE (token);


--
-- Name: certificaten certificaten_academy_id_volgnummer_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.certificaten
    ADD CONSTRAINT certificaten_academy_id_volgnummer_key UNIQUE (academy_id, volgnummer);


--
-- Name: certificaten certificaten_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.certificaten
    ADD CONSTRAINT certificaten_pkey PRIMARY KEY (id);


--
-- Name: client_errors client_errors_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.client_errors
    ADD CONSTRAINT client_errors_pkey PRIMARY KEY (id);


--
-- Name: co_pilot_actions co_pilot_actions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.co_pilot_actions
    ADD CONSTRAINT co_pilot_actions_pkey PRIMARY KEY (id);


--
-- Name: connections connections_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.connections
    ADD CONSTRAINT connections_pkey PRIMARY KEY (id);


--
-- Name: contact_routes contact_routes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contact_routes
    ADD CONSTRAINT contact_routes_pkey PRIMARY KEY (key);


--
-- Name: datasets datasets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.datasets
    ADD CONSTRAINT datasets_pkey PRIMARY KEY (id);


--
-- Name: email_events email_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_events
    ADD CONSTRAINT email_events_pkey PRIMARY KEY (id);


--
-- Name: email_logs email_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_logs
    ADD CONSTRAINT email_logs_pkey PRIMARY KEY (id);


--
-- Name: email_settings email_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_settings
    ADD CONSTRAINT email_settings_pkey PRIMARY KEY (key);


--
-- Name: email_template_media email_template_media_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_template_media
    ADD CONSTRAINT email_template_media_pkey PRIMARY KEY (template_id);


--
-- Name: event_registrations event_registrations_cancel_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_registrations
    ADD CONSTRAINT event_registrations_cancel_token_key UNIQUE (cancel_token);


--
-- Name: event_registrations event_registrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_registrations
    ADD CONSTRAINT event_registrations_pkey PRIMARY KEY (id);


--
-- Name: events events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.events
    ADD CONSTRAINT events_pkey PRIMARY KEY (id);


--
-- Name: farm_zones farm_zones_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.farm_zones
    ADD CONSTRAINT farm_zones_pkey PRIMARY KEY (id);


--
-- Name: feature_flags feature_flags_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.feature_flags
    ADD CONSTRAINT feature_flags_pkey PRIMARY KEY (key);


--
-- Name: form_submissions form_submissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_submissions
    ADD CONSTRAINT form_submissions_pkey PRIMARY KEY (id);


--
-- Name: hubs hubs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hubs
    ADD CONSTRAINT hubs_pkey PRIMARY KEY (id);


--
-- Name: hubs hubs_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hubs
    ADD CONSTRAINT hubs_slug_key UNIQUE (slug);


--
-- Name: infomaniak_events infomaniak_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.infomaniak_events
    ADD CONSTRAINT infomaniak_events_pkey PRIMARY KEY (id);


--
-- Name: infomaniak_sync_state infomaniak_sync_state_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.infomaniak_sync_state
    ADD CONSTRAINT infomaniak_sync_state_pkey PRIMARY KEY (scope);


--
-- Name: locations locations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.locations
    ADD CONSTRAINT locations_pkey PRIMARY KEY (id);


--
-- Name: mastodon_apps mastodon_apps_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mastodon_apps
    ADD CONSTRAINT mastodon_apps_pkey PRIMARY KEY (instance);


--
-- Name: maxim_announcements maxim_announcements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.maxim_announcements
    ADD CONSTRAINT maxim_announcements_pkey PRIMARY KEY (id);


--
-- Name: media_assets media_assets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.media_assets
    ADD CONSTRAINT media_assets_pkey PRIMARY KEY (id);


--
-- Name: opening_exceptions opening_exceptions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.opening_exceptions
    ADD CONSTRAINT opening_exceptions_pkey PRIMARY KEY (id);


--
-- Name: opening_hours opening_hours_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.opening_hours
    ADD CONSTRAINT opening_hours_pkey PRIMARY KEY (id);


--
-- Name: opening_hours opening_hours_weekday_season_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.opening_hours
    ADD CONSTRAINT opening_hours_weekday_season_key UNIQUE (weekday, season);


--
-- Name: operational_hours operational_hours_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.operational_hours
    ADD CONSTRAINT operational_hours_pkey PRIMARY KEY (id);


--
-- Name: order_items order_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_pkey PRIMARY KEY (id);


--
-- Name: order_notification_recipients order_notification_recipients_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_notification_recipients
    ADD CONSTRAINT order_notification_recipients_pkey PRIMARY KEY (id);


--
-- Name: order_status_history order_status_history_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_status_history
    ADD CONSTRAINT order_status_history_pkey PRIMARY KEY (id);


--
-- Name: orders orders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_pkey PRIMARY KEY (id);


--
-- Name: orders orders_structured_communication_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_structured_communication_key UNIQUE (structured_communication);


--
-- Name: organisations organisations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organisations
    ADD CONSTRAINT organisations_pkey PRIMARY KEY (id);


--
-- Name: organisations organisations_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organisations
    ADD CONSTRAINT organisations_slug_key UNIQUE (slug);


--
-- Name: packages_pricing packages_pricing_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.packages_pricing
    ADD CONSTRAINT packages_pricing_pkey PRIMARY KEY (id);


--
-- Name: page_content_blocks page_content_blocks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.page_content_blocks
    ADD CONSTRAINT page_content_blocks_pkey PRIMARY KEY (id);


--
-- Name: page_content_pages page_content_pages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.page_content_pages
    ADD CONSTRAINT page_content_pages_pkey PRIMARY KEY (page_key);


--
-- Name: payments payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_pkey PRIMARY KEY (id);


--
-- Name: payments payments_reference_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_reference_key UNIQUE (reference);


--
-- Name: payments payments_stripe_payment_intent_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_stripe_payment_intent_id_key UNIQUE (stripe_payment_intent_id);


--
-- Name: playing_with_neon playing_with_neon_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.playing_with_neon
    ADD CONSTRAINT playing_with_neon_pkey PRIMARY KEY (id);


--
-- Name: portal_admins portal_admins_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.portal_admins
    ADD CONSTRAINT portal_admins_email_key UNIQUE (email);


--
-- Name: portal_admins portal_admins_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.portal_admins
    ADD CONSTRAINT portal_admins_pkey PRIMARY KEY (id);


--
-- Name: pricing_items pricing_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pricing_items
    ADD CONSTRAINT pricing_items_pkey PRIMARY KEY (key);


--
-- Name: product_images product_images_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_images
    ADD CONSTRAINT product_images_pkey PRIMARY KEY (id);


--
-- Name: products products_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_pkey PRIMARY KEY (id);


--
-- Name: profiles profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);


--
-- Name: rate_limits rate_limits_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rate_limits
    ADD CONSTRAINT rate_limits_pkey PRIMARY KEY (id);


--
-- Name: role_meta role_meta_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_meta
    ADD CONSTRAINT role_meta_pkey PRIMARY KEY (role);


--
-- Name: role_permissions role_permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_pkey PRIMARY KEY (role, permission);


--
-- Name: services services_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.services
    ADD CONSTRAINT services_pkey PRIMARY KEY (id);


--
-- Name: site_announcements site_announcements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.site_announcements
    ADD CONSTRAINT site_announcements_pkey PRIMARY KEY (id);


--
-- Name: site_pages site_pages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.site_pages
    ADD CONSTRAINT site_pages_pkey PRIMARY KEY (key);


--
-- Name: site_settings site_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.site_settings
    ADD CONSTRAINT site_settings_pkey PRIMARY KEY (key);


--
-- Name: smtp_config smtp_config_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.smtp_config
    ADD CONSTRAINT smtp_config_pkey PRIMARY KEY (id);


--
-- Name: social_hidden_posts social_hidden_posts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.social_hidden_posts
    ADD CONSTRAINT social_hidden_posts_pkey PRIMARY KEY (id);


--
-- Name: social_hidden_posts social_hidden_posts_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.social_hidden_posts
    ADD CONSTRAINT social_hidden_posts_unique UNIQUE (platform, post_id);


--
-- Name: social_posts social_posts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.social_posts
    ADD CONSTRAINT social_posts_pkey PRIMARY KEY (id);


--
-- Name: sponsorships sponsorships_certificate_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sponsorships
    ADD CONSTRAINT sponsorships_certificate_id_key UNIQUE (certificate_id);


--
-- Name: sponsorships sponsorships_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sponsorships
    ADD CONSTRAINT sponsorships_pkey PRIMARY KEY (id);


--
-- Name: sponsorships sponsorships_stripe_session_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sponsorships
    ADD CONSTRAINT sponsorships_stripe_session_id_key UNIQUE (stripe_session_id);


--
-- Name: stages_events stages_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stages_events
    ADD CONSTRAINT stages_events_pkey PRIMARY KEY (id);


--
-- Name: tasks tasks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_pkey PRIMARY KEY (id);


--
-- Name: team_avatars team_avatars_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.team_avatars
    ADD CONSTRAINT team_avatars_pkey PRIMARY KEY (person_key);


--
-- Name: transparency_docs transparency_docs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transparency_docs
    ADD CONSTRAINT transparency_docs_pkey PRIMARY KEY (id);


--
-- Name: user_permissions user_permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_permissions
    ADD CONSTRAINT user_permissions_pkey PRIMARY KEY (id);


--
-- Name: user_permissions user_permissions_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_permissions
    ADD CONSTRAINT user_permissions_user_id_key UNIQUE (user_id);


--
-- Name: user_roles user_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_pkey PRIMARY KEY (id);


--
-- Name: user_roles user_roles_user_id_role_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_user_id_role_key UNIQUE (user_id, role);


--
-- Name: user_tokens user_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_tokens
    ADD CONSTRAINT user_tokens_pkey PRIMARY KEY (user_id, provider);


--
-- Name: webauthn_challenges webauthn_challenges_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.webauthn_challenges
    ADD CONSTRAINT webauthn_challenges_pkey PRIMARY KEY (id);


--
-- Name: webauthn_credentials webauthn_credentials_credential_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.webauthn_credentials
    ADD CONSTRAINT webauthn_credentials_credential_id_key UNIQUE (credential_id);


--
-- Name: webauthn_credentials webauthn_credentials_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.webauthn_credentials
    ADD CONSTRAINT webauthn_credentials_pkey PRIMARY KEY (id);


--
-- Name: welcome_mail_sent welcome_mail_sent_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.welcome_mail_sent
    ADD CONSTRAINT welcome_mail_sent_pkey PRIMARY KEY (email);


--
-- Name: academies_korte_code_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX academies_korte_code_key ON public.academies USING btree (korte_code);


--
-- Name: academy_pogingen_academy_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX academy_pogingen_academy_idx ON public.academy_pogingen USING btree (academy_id, gestart_op DESC);


--
-- Name: academy_pogingen_filter_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX academy_pogingen_filter_idx ON public.academy_pogingen USING btree (doelgroep, taal, gestart_op DESC);


--
-- Name: academy_vragen_academy_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX academy_vragen_academy_id_idx ON public.academy_vragen USING btree (academy_id);


--
-- Name: academy_vragen_doelgroep_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX academy_vragen_doelgroep_idx ON public.academy_vragen USING btree (academy_id, doelgroep);


--
-- Name: academy_vragen_spoor_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX academy_vragen_spoor_idx ON public.academy_vragen USING btree (academy_id, doelgroep, module);


--
-- Name: album_photos_album_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX album_photos_album_idx ON public.album_photos USING btree (album_key, "position");


--
-- Name: animal_care_logs_animal_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX animal_care_logs_animal_idx ON public.animal_care_logs USING btree (animal_id, logged_on DESC);


--
-- Name: animals_organisation_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX animals_organisation_id_idx ON public.animals USING btree (organisation_id);


--
-- Name: animals_organisation_id_idx1; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX animals_organisation_id_idx1 ON public.animals USING btree (organisation_id);


--
-- Name: animals_organisation_id_idx2; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX animals_organisation_id_idx2 ON public.animals USING btree (organisation_id);


--
-- Name: animals_organisation_id_idx3; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX animals_organisation_id_idx3 ON public.animals USING btree (organisation_id);


--
-- Name: animals_organisation_id_idx4; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX animals_organisation_id_idx4 ON public.animals USING btree (organisation_id);


--
-- Name: animals_organisation_id_idx5; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX animals_organisation_id_idx5 ON public.animals USING btree (organisation_id);


--
-- Name: animals_organisation_id_idx6; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX animals_organisation_id_idx6 ON public.animals USING btree (organisation_id);


--
-- Name: animals_organisation_id_idx7; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX animals_organisation_id_idx7 ON public.animals USING btree (organisation_id);


--
-- Name: animals_organisation_id_idx8; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX animals_organisation_id_idx8 ON public.animals USING btree (organisation_id);


--
-- Name: animals_organisation_id_idx9; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX animals_organisation_id_idx9 ON public.animals USING btree (organisation_id);


--
-- Name: api_keys_key_hash_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX api_keys_key_hash_idx ON public.api_keys USING btree (key_hash);


--
-- Name: app_auth_tokens_email_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX app_auth_tokens_email_idx ON public.app_auth_tokens USING btree (lower(email), kind);


--
-- Name: app_auth_tokens_expires_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX app_auth_tokens_expires_idx ON public.app_auth_tokens USING btree (expires_at);


--
-- Name: app_follows_followee_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX app_follows_followee_idx ON public.app_follows USING btree (followee_id);


--
-- Name: app_mfa_codes_pending_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX app_mfa_codes_pending_idx ON public.app_mfa_codes USING btree (kind, status, created_at DESC);


--
-- Name: app_mfa_codes_tg_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX app_mfa_codes_tg_idx ON public.app_mfa_codes USING btree (tg_chat_id) WHERE (kind = 'telegram'::text);


--
-- Name: app_mfa_codes_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX app_mfa_codes_user_idx ON public.app_mfa_codes USING btree (user_id, created_at DESC);


--
-- Name: app_user_email_changes_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX app_user_email_changes_user_idx ON public.app_user_email_changes USING btree (user_id);


--
-- Name: app_user_identities_provider_subject_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX app_user_identities_provider_subject_key ON public.app_user_identities USING btree (provider, subject) WHERE (subject IS NOT NULL);


--
-- Name: app_user_identities_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX app_user_identities_user_idx ON public.app_user_identities USING btree (user_id);


--
-- Name: app_users_email_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX app_users_email_key ON public.app_users USING btree (lower(email));


--
-- Name: app_users_rout_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX app_users_rout_id_key ON public.app_users USING btree (rout_id) WHERE (rout_id IS NOT NULL);


--
-- Name: audit_log_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX audit_log_created_idx ON public.audit_log USING btree (created_at DESC);


--
-- Name: audit_log_entity_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX audit_log_entity_idx ON public.audit_log USING btree (entity, entity_id);


--
-- Name: booking_assignments_booking_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX booking_assignments_booking_idx ON public.booking_assignments USING btree (booking_id);


--
-- Name: booking_assignments_profile_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX booking_assignments_profile_idx ON public.booking_assignments USING btree (profile_id);


--
-- Name: booking_assignments_unique_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX booking_assignments_unique_idx ON public.booking_assignments USING btree (booking_id, profile_id, task);


--
-- Name: booking_notes_booking_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX booking_notes_booking_idx ON public.booking_notes USING btree (booking_id);


--
-- Name: booking_requests_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX booking_requests_created_idx ON public.booking_requests USING btree (created_at DESC);


--
-- Name: booking_slots_formula_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX booking_slots_formula_date_idx ON public.booking_slots USING btree (formula_type, date);


--
-- Name: bookings_client_email_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX bookings_client_email_idx ON public.bookings USING btree (client_email);


--
-- Name: bookings_deleted_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX bookings_deleted_idx ON public.bookings USING btree (deleted_at);


--
-- Name: bookings_event_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX bookings_event_date_idx ON public.bookings USING btree (event_date);


--
-- Name: bookings_pi_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX bookings_pi_idx ON public.bookings USING btree (stripe_payment_intent_id) WHERE (stripe_payment_intent_id IS NOT NULL);


--
-- Name: bookings_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX bookings_status_idx ON public.bookings USING btree (status);


--
-- Name: calendar_feed_tokens_token_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX calendar_feed_tokens_token_idx ON public.calendar_feed_tokens USING btree (token);


--
-- Name: certificaten_academy_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX certificaten_academy_id_idx ON public.certificaten USING btree (academy_id);


--
-- Name: certificaten_public_token_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX certificaten_public_token_key ON public.certificaten USING btree (public_token);


--
-- Name: certificaten_short_code_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX certificaten_short_code_idx ON public.certificaten USING btree (short_code);


--
-- Name: certificaten_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX certificaten_user_id_idx ON public.certificaten USING btree (user_id);


--
-- Name: client_errors_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX client_errors_created_at_idx ON public.client_errors USING btree (created_at DESC);


--
-- Name: co_pilot_actions_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX co_pilot_actions_created_idx ON public.co_pilot_actions USING btree (created_at DESC);


--
-- Name: connections_hub_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX connections_hub_id_idx ON public.connections USING btree (hub_id);


--
-- Name: datasets_hub_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX datasets_hub_id_idx ON public.datasets USING btree (hub_id);


--
-- Name: email_events_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX email_events_created_at_idx ON public.email_events USING btree (created_at DESC);


--
-- Name: email_logs_reference_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX email_logs_reference_idx ON public.email_logs USING btree (reference);


--
-- Name: email_logs_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX email_logs_status_idx ON public.email_logs USING btree (status, created_at DESC);


--
-- Name: event_registrations_event_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_registrations_event_idx ON public.event_registrations USING btree (event_id, status);


--
-- Name: events_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX events_date_idx ON public.events USING btree (event_date);


--
-- Name: farm_zones_sort_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX farm_zones_sort_idx ON public.farm_zones USING btree (sort_order);


--
-- Name: form_submissions_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_submissions_created_idx ON public.form_submissions USING btree (created_at DESC);


--
-- Name: form_submissions_email_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_submissions_email_idx ON public.form_submissions USING btree (lower(COALESCE(email, ''::text)));


--
-- Name: form_submissions_form_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_submissions_form_idx ON public.form_submissions USING btree (form);


--
-- Name: form_submissions_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_submissions_status_idx ON public.form_submissions USING btree (status);


--
-- Name: hubs_owner_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX hubs_owner_idx ON public.hubs USING btree (owner_id);


--
-- Name: media_assets_category_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX media_assets_category_idx ON public.media_assets USING btree (category);


--
-- Name: media_assets_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX media_assets_created_at_idx ON public.media_assets USING btree (created_at DESC);


--
-- Name: media_assets_deleted_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX media_assets_deleted_idx ON public.media_assets USING btree (deleted_at);


--
-- Name: opening_exceptions_range_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX opening_exceptions_range_idx ON public.opening_exceptions USING btree (date_from, date_to);


--
-- Name: operational_hours_organisation_id_day_of_week_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX operational_hours_organisation_id_day_of_week_idx ON public.operational_hours USING btree (organisation_id, day_of_week);


--
-- Name: operational_hours_organisation_id_day_of_week_idx1; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX operational_hours_organisation_id_day_of_week_idx1 ON public.operational_hours USING btree (organisation_id, day_of_week);


--
-- Name: operational_hours_organisation_id_day_of_week_idx2; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX operational_hours_organisation_id_day_of_week_idx2 ON public.operational_hours USING btree (organisation_id, day_of_week);


--
-- Name: operational_hours_organisation_id_day_of_week_idx3; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX operational_hours_organisation_id_day_of_week_idx3 ON public.operational_hours USING btree (organisation_id, day_of_week);


--
-- Name: operational_hours_organisation_id_day_of_week_idx4; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX operational_hours_organisation_id_day_of_week_idx4 ON public.operational_hours USING btree (organisation_id, day_of_week);


--
-- Name: operational_hours_organisation_id_day_of_week_idx5; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX operational_hours_organisation_id_day_of_week_idx5 ON public.operational_hours USING btree (organisation_id, day_of_week);


--
-- Name: operational_hours_organisation_id_day_of_week_idx6; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX operational_hours_organisation_id_day_of_week_idx6 ON public.operational_hours USING btree (organisation_id, day_of_week);


--
-- Name: operational_hours_organisation_id_day_of_week_idx7; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX operational_hours_organisation_id_day_of_week_idx7 ON public.operational_hours USING btree (organisation_id, day_of_week);


--
-- Name: operational_hours_organisation_id_day_of_week_idx8; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX operational_hours_organisation_id_day_of_week_idx8 ON public.operational_hours USING btree (organisation_id, day_of_week);


--
-- Name: operational_hours_organisation_id_day_of_week_idx9; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX operational_hours_organisation_id_day_of_week_idx9 ON public.operational_hours USING btree (organisation_id, day_of_week);


--
-- Name: order_items_order_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX order_items_order_idx ON public.order_items USING btree (order_id);


--
-- Name: order_status_history_order_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX order_status_history_order_idx ON public.order_status_history USING btree (order_id, created_at DESC);


--
-- Name: orders_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX orders_created_idx ON public.orders USING btree (created_at DESC);


--
-- Name: orders_email_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX orders_email_idx ON public.orders USING btree (customer_email);


--
-- Name: orders_invoice_number_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX orders_invoice_number_idx ON public.orders USING btree (invoice_number);


--
-- Name: orders_order_reference_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX orders_order_reference_key ON public.orders USING btree (order_reference) WHERE (order_reference IS NOT NULL);


--
-- Name: orders_order_reference_search_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX orders_order_reference_search_idx ON public.orders USING btree (lower(COALESCE(order_reference, ''::text)));


--
-- Name: orders_pickup_code_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX orders_pickup_code_idx ON public.orders USING btree (pickup_code);


--
-- Name: orders_pickup_uuid_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX orders_pickup_uuid_idx ON public.orders USING btree (pickup_uuid);


--
-- Name: orders_reference_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX orders_reference_key ON public.orders USING btree (reference) WHERE (reference IS NOT NULL);


--
-- Name: page_content_blocks_page_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX page_content_blocks_page_idx ON public.page_content_blocks USING btree (page_key, sort_order);


--
-- Name: payments_email_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payments_email_idx ON public.payments USING btree (lower(customer_email));


--
-- Name: payments_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payments_status_idx ON public.payments USING btree (status);


--
-- Name: product_images_position_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX product_images_position_idx ON public.product_images USING btree (product_id, "position");


--
-- Name: product_images_product_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX product_images_product_id_idx ON public.product_images USING btree (product_id);


--
-- Name: product_images_product_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX product_images_product_idx ON public.product_images USING btree (product_id, "position");


--
-- Name: products_deleted_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_deleted_idx ON public.products USING btree (deleted_at);


--
-- Name: products_org_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_org_idx ON public.products USING btree (organisation_id);


--
-- Name: products_organisation_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_organisation_id_idx ON public.products USING btree (organisation_id);


--
-- Name: products_organisation_id_idx1; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_organisation_id_idx1 ON public.products USING btree (organisation_id);


--
-- Name: products_organisation_id_idx2; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_organisation_id_idx2 ON public.products USING btree (organisation_id);


--
-- Name: products_organisation_id_idx3; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_organisation_id_idx3 ON public.products USING btree (organisation_id);


--
-- Name: products_organisation_id_idx4; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_organisation_id_idx4 ON public.products USING btree (organisation_id);


--
-- Name: products_organisation_id_idx5; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_organisation_id_idx5 ON public.products USING btree (organisation_id);


--
-- Name: products_organisation_id_idx6; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_organisation_id_idx6 ON public.products USING btree (organisation_id);


--
-- Name: products_organisation_id_idx7; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_organisation_id_idx7 ON public.products USING btree (organisation_id);


--
-- Name: products_organisation_id_idx8; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_organisation_id_idx8 ON public.products USING btree (organisation_id);


--
-- Name: products_organisation_id_idx9; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_organisation_id_idx9 ON public.products USING btree (organisation_id);


--
-- Name: products_organisation_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_organisation_idx ON public.products USING btree (organisation_id);


--
-- Name: profiles_email_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX profiles_email_unique ON public.profiles USING btree (email);


--
-- Name: rate_limits_lookup_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX rate_limits_lookup_idx ON public.rate_limits USING btree (bucket, identifier, occurred_at DESC);


--
-- Name: services_active_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX services_active_idx ON public.services USING btree (active, sort_order);


--
-- Name: services_sort_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX services_sort_idx ON public.services USING btree (sort_order);


--
-- Name: site_announcements_active_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX site_announcements_active_idx ON public.site_announcements USING btree (active, starts_at, ends_at);


--
-- Name: social_hidden_posts_platform_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX social_hidden_posts_platform_idx ON public.social_hidden_posts USING btree (platform);


--
-- Name: social_posts_actief_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX social_posts_actief_idx ON public.social_posts USING btree (actief);


--
-- Name: social_posts_gepubliceerd_op_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX social_posts_gepubliceerd_op_idx ON public.social_posts USING btree (gepubliceerd_op DESC);


--
-- Name: social_posts_platform_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX social_posts_platform_idx ON public.social_posts USING btree (platform);


--
-- Name: sponsorships_email_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sponsorships_email_idx ON public.sponsorships USING btree (sponsor_email);


--
-- Name: sponsorships_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sponsorships_status_idx ON public.sponsorships USING btree (status);


--
-- Name: tasks_assignee_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tasks_assignee_idx ON public.tasks USING btree (assigned_to);


--
-- Name: tasks_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tasks_status_idx ON public.tasks USING btree (status);


--
-- Name: tasks_zone_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tasks_zone_idx ON public.tasks USING btree (zone_id);


--
-- Name: user_permissions_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_permissions_user_id_idx ON public.user_permissions USING btree (user_id);


--
-- Name: webauthn_challenges_lookup_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX webauthn_challenges_lookup_idx ON public.webauthn_challenges USING btree (purpose, email);


--
-- Name: webauthn_credentials_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX webauthn_credentials_user_id_idx ON public.webauthn_credentials USING btree (user_id);


--
-- Name: allowed_emails allowed_emails_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER allowed_emails_touch BEFORE UPDATE ON public.allowed_emails FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: animal_care_logs animal_care_logs_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER animal_care_logs_updated_at BEFORE UPDATE ON public.animal_care_logs FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: app_users app_users_sync_profile; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER app_users_sync_profile AFTER INSERT OR UPDATE OF email, name, avatar_url ON public.app_users FOR EACH ROW EXECUTE FUNCTION public.sync_app_user_to_profile();


--
-- Name: bookings bookings_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER bookings_touch BEFORE UPDATE ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: profiles guard_profile_self_update; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER guard_profile_self_update BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.guard_profile_self_update();


--
-- Name: order_notification_recipients order_recipients_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER order_recipients_touch BEFORE UPDATE ON public.order_notification_recipients FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: profiles profiles_enforce_master_admin; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER profiles_enforce_master_admin BEFORE INSERT OR UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.enforce_master_admin();


--
-- Name: profiles profiles_grant_superadmin; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER profiles_grant_superadmin AFTER INSERT ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.grant_superadmin_on_signup();


--
-- Name: profiles profiles_sync_full_name; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER profiles_sync_full_name BEFORE INSERT OR UPDATE OF first_name, last_name ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.sync_profile_full_name();


--
-- Name: profiles profiles_sync_master_admin_role; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER profiles_sync_master_admin_role AFTER INSERT OR UPDATE OF email ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.sync_master_admin_role();


--
-- Name: smtp_config smtp_config_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER smtp_config_touch BEFORE UPDATE ON public.smtp_config FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: academy_publish_requests touch_academy_publish_requests; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_academy_publish_requests BEFORE UPDATE ON public.academy_publish_requests FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: academies update_academies_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_academies_updated_at BEFORE UPDATE ON public.academies FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: academy_vragen update_academy_vragen_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_academy_vragen_updated_at BEFORE UPDATE ON public.academy_vragen FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: profiles update_profiles_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: user_permissions update_user_permissions_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_user_permissions_updated_at BEFORE UPDATE ON public.user_permissions FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: user_roles user_roles_protect_master; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER user_roles_protect_master BEFORE DELETE OR UPDATE ON public.user_roles FOR EACH ROW EXECUTE FUNCTION public.protect_master_admin_role();


--
-- Name: webauthn_credentials webauthn_credentials_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER webauthn_credentials_touch BEFORE UPDATE ON public.webauthn_credentials FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: academy_pogingen academy_pogingen_academy_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.academy_pogingen
    ADD CONSTRAINT academy_pogingen_academy_id_fkey FOREIGN KEY (academy_id) REFERENCES public.academies(id) ON DELETE CASCADE;


--
-- Name: academy_publish_requests academy_publish_requests_academy_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.academy_publish_requests
    ADD CONSTRAINT academy_publish_requests_academy_id_fkey FOREIGN KEY (academy_id) REFERENCES public.academies(id) ON DELETE CASCADE;


--
-- Name: academy_vraag_stats academy_vraag_stats_vraag_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.academy_vraag_stats
    ADD CONSTRAINT academy_vraag_stats_vraag_id_fkey FOREIGN KEY (vraag_id) REFERENCES public.academy_vragen(id) ON DELETE CASCADE;


--
-- Name: academy_vragen academy_vragen_academy_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.academy_vragen
    ADD CONSTRAINT academy_vragen_academy_id_fkey FOREIGN KEY (academy_id) REFERENCES public.academies(id) ON DELETE CASCADE;


--
-- Name: animal_care_logs animal_care_logs_animal_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.animal_care_logs
    ADD CONSTRAINT animal_care_logs_animal_id_fkey FOREIGN KEY (animal_id) REFERENCES public.animals(id) ON DELETE CASCADE;


--
-- Name: animals animals_organisation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.animals
    ADD CONSTRAINT animals_organisation_id_fkey FOREIGN KEY (organisation_id) REFERENCES public.organisations(id) ON DELETE CASCADE;


--
-- Name: app_auth_tokens app_auth_tokens_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_auth_tokens
    ADD CONSTRAINT app_auth_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE CASCADE;


--
-- Name: app_follows app_follows_followee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_follows
    ADD CONSTRAINT app_follows_followee_id_fkey FOREIGN KEY (followee_id) REFERENCES public.app_users(id) ON DELETE CASCADE;


--
-- Name: app_follows app_follows_follower_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_follows
    ADD CONSTRAINT app_follows_follower_id_fkey FOREIGN KEY (follower_id) REFERENCES public.app_users(id) ON DELETE CASCADE;


--
-- Name: app_mfa_codes app_mfa_codes_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_mfa_codes
    ADD CONSTRAINT app_mfa_codes_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE CASCADE;


--
-- Name: app_mfa app_mfa_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_mfa
    ADD CONSTRAINT app_mfa_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE CASCADE;


--
-- Name: app_public_profiles app_public_profiles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_public_profiles
    ADD CONSTRAINT app_public_profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE CASCADE;


--
-- Name: app_user_email_changes app_user_email_changes_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_user_email_changes
    ADD CONSTRAINT app_user_email_changes_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE CASCADE;


--
-- Name: app_user_identities app_user_identities_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_user_identities
    ADD CONSTRAINT app_user_identities_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE CASCADE;


--
-- Name: booking_assignments booking_assignments_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_assignments
    ADD CONSTRAINT booking_assignments_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.bookings(id) ON DELETE CASCADE;


--
-- Name: booking_assignments booking_assignments_profile_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_assignments
    ADD CONSTRAINT booking_assignments_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: booking_notes booking_notes_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_notes
    ADD CONSTRAINT booking_notes_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.bookings(id) ON DELETE CASCADE;


--
-- Name: bookings bookings_location_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bookings
    ADD CONSTRAINT bookings_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(id);


--
-- Name: calendar_feed_tokens calendar_feed_tokens_profile_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.calendar_feed_tokens
    ADD CONSTRAINT calendar_feed_tokens_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: certificaten certificaten_academy_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.certificaten
    ADD CONSTRAINT certificaten_academy_id_fkey FOREIGN KEY (academy_id) REFERENCES public.academies(id) ON DELETE CASCADE;


--
-- Name: connections connections_dataset_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.connections
    ADD CONSTRAINT connections_dataset_id_fkey FOREIGN KEY (dataset_id) REFERENCES public.datasets(id) ON DELETE SET NULL;


--
-- Name: connections connections_hub_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.connections
    ADD CONSTRAINT connections_hub_id_fkey FOREIGN KEY (hub_id) REFERENCES public.hubs(id) ON DELETE CASCADE;


--
-- Name: datasets datasets_hub_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.datasets
    ADD CONSTRAINT datasets_hub_id_fkey FOREIGN KEY (hub_id) REFERENCES public.hubs(id) ON DELETE CASCADE;


--
-- Name: event_registrations event_registrations_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_registrations
    ADD CONSTRAINT event_registrations_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE CASCADE;


--
-- Name: operational_hours operational_hours_organisation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.operational_hours
    ADD CONSTRAINT operational_hours_organisation_id_fkey FOREIGN KEY (organisation_id) REFERENCES public.organisations(id) ON DELETE CASCADE;


--
-- Name: order_items order_items_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: order_items order_items_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);


--
-- Name: order_status_history order_status_history_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_status_history
    ADD CONSTRAINT order_status_history_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: orders orders_organisation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_organisation_id_fkey FOREIGN KEY (organisation_id) REFERENCES public.organisations(id) ON DELETE CASCADE;


--
-- Name: product_images product_images_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_images
    ADD CONSTRAINT product_images_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: products products_organisation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_organisation_id_fkey FOREIGN KEY (organisation_id) REFERENCES public.organisations(id) ON DELETE CASCADE;


--
-- Name: services services_location_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.services
    ADD CONSTRAINT services_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(id);


--
-- Name: tasks tasks_zone_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_zone_id_fkey FOREIGN KEY (zone_id) REFERENCES public.farm_zones(id) ON DELETE SET NULL;


--
-- PostgreSQL database dump complete
--

\unrestrict W8hYaT87Xq3lidGCGUqf8Gl94ZxenMITX5TgKy5sAZRYc2uoymIZVLj3QX33bpo

