-- ============================================================================
-- NEWSLETTER "1 DRINK NOVO POR SEMANA" (lista de assinantes)
-- ============================================================================
--
-- Execute no Supabase: Dashboard > SQL Editor > New query > cole tudo > Run
--   https://supabase.com/dashboard/project/vztlsfppfesdqhjzdfpj/sql/new
--
-- So CRIA coisas novas (uma tabela e duas funcoes). Nao mexe em receitas nem
-- em outra tabela. Pode rodar de novo sem problema.
--
-- Como funciona:
--  - O site nunca le nem grava a tabela direto. So usa as duas funcoes:
--    newsletter_subscribe (assinar) e newsletter_unsubscribe (cancelar).
--    Assim nenhum visitante consegue ver a lista de e-mails.
--  - Voce (admin) ve a lista no painel: Table Editor > newsletter_subscribers.
--    Para baixar: botao "Export" > CSV. Envie so para quem esta 'ativo'.
--  - E-mail e guardado em minusculas e e unico: assinar de novo nao duplica.
--  - Quem cancelou e assina de novo volta a ficar 'ativo'.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.newsletter_subscribers (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  email        text        NOT NULL UNIQUE,
  origem       text        NOT NULL DEFAULT 'home'
                           CHECK (origem IN ('home', 'rodape', 'receita')),
  status       text        NOT NULL DEFAULT 'ativo'
                           CHECK (status IN ('ativo', 'cancelado')),
  idioma       text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz
);

ALTER TABLE public.newsletter_subscribers ENABLE ROW LEVEL SECURITY;

-- Sem policies = ninguem acessa a tabela direto pelo site (nem le, nem grava).
DO $$
DECLARE p record;
BEGIN
  FOR p IN SELECT policyname FROM pg_policies
           WHERE schemaname = 'public' AND tablename = 'newsletter_subscribers'
  LOOP
    EXECUTE format('DROP POLICY %I ON public.newsletter_subscribers', p.policyname);
  END LOOP;
END $$;
REVOKE ALL ON public.newsletter_subscribers FROM anon, authenticated;

-- Mesma regra de e-mail valido usada no site (services/newsletterService.ts).
CREATE OR REPLACE FUNCTION public.newsletter_email_valido(p_email text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT p_email IS NOT NULL
     AND length(p_email) BETWEEN 6 AND 254
     AND p_email ~ '^[a-z0-9._%+''-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$'
     AND p_email !~ '\.\.'
$$;

-- Assinar. Devolve: 'ok' (entrou), 'ja_inscrito' (ja estava ativo) ou
-- 'invalido' (e-mail com formato errado; nada e gravado).
CREATE OR REPLACE FUNCTION public.newsletter_subscribe(p_email text, p_origem text DEFAULT 'home', p_idioma text DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email  text := lower(btrim(coalesce(p_email, '')));
  v_origem text := CASE WHEN p_origem IN ('home', 'rodape', 'receita') THEN p_origem ELSE 'home' END;
  v_status text;
BEGIN
  IF NOT public.newsletter_email_valido(v_email) THEN
    RETURN 'invalido';
  END IF;

  SELECT status INTO v_status FROM public.newsletter_subscribers WHERE email = v_email;

  IF v_status = 'ativo' THEN
    RETURN 'ja_inscrito';
  ELSIF v_status = 'cancelado' THEN
    UPDATE public.newsletter_subscribers
       SET status = 'ativo', cancelled_at = NULL, origem = v_origem,
           idioma = coalesce(left(p_idioma, 10), idioma)
     WHERE email = v_email;
    RETURN 'ok';
  END IF;

  INSERT INTO public.newsletter_subscribers (email, origem, idioma)
  VALUES (v_email, v_origem, left(p_idioma, 10))
  ON CONFLICT (email) DO NOTHING;   -- dois cliques ao mesmo tempo
  RETURN 'ok';
END $$;

-- Cancelar. Devolve 'ok' sempre que o e-mail tem formato valido (exista ou
-- nao na lista, para ninguem descobrir quem esta inscrito) ou 'invalido'.
CREATE OR REPLACE FUNCTION public.newsletter_unsubscribe(p_email text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text := lower(btrim(coalesce(p_email, '')));
BEGIN
  IF NOT public.newsletter_email_valido(v_email) THEN
    RETURN 'invalido';
  END IF;
  UPDATE public.newsletter_subscribers
     SET status = 'cancelado', cancelled_at = now()
   WHERE email = v_email AND status <> 'cancelado';
  RETURN 'ok';
END $$;

REVOKE ALL ON FUNCTION public.newsletter_subscribe(text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.newsletter_unsubscribe(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.newsletter_subscribe(text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.newsletter_unsubscribe(text) TO anon, authenticated;

-- ============================================================================
-- CONFERENCIA: deve mostrar 0 assinantes (ainda).
-- ============================================================================
SELECT count(*) AS assinantes FROM public.newsletter_subscribers;
