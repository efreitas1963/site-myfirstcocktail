-- ============================================================================
-- AVALIACAO COM ESTRELAS (1 a 5) NAS RECEITAS
-- ============================================================================
--
-- Execute no Supabase: Dashboard > SQL Editor > New query > cole tudo > Run
--   https://supabase.com/dashboard/project/vztlsfppfesdqhjzdfpj/sql/new
--
-- So CRIA coisas novas (uma tabela e duas funcoes). Nao mexe em nenhuma
-- receita nem em outra tabela. Pode rodar de novo sem problema.
--
-- Como funciona:
--  - Quem visita nao precisa de login. O navegador cria um codigo aleatorio
--    (voter_id) e guarda no proprio aparelho. Um voto por navegador por
--    receita; votar de novo TROCA a nota, nao soma outra.
--  - Ninguem le nem grava a tabela direto. O site so usa as duas funcoes
--    abaixo: uma grava o voto, a outra devolve media e quantidade. Assim
--    ninguem ve os codigos dos outros nem apaga votos alheios.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.recipe_ratings (
  recipe_id  uuid     NOT NULL REFERENCES public.recipes(id) ON DELETE CASCADE,
  voter_id   uuid     NOT NULL,
  rating     smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (recipe_id, voter_id)
);

ALTER TABLE public.recipe_ratings ENABLE ROW LEVEL SECURITY;

-- Sem policies = ninguem acessa a tabela direto (nem le, nem grava).
DO $$
DECLARE p record;
BEGIN
  FOR p IN SELECT policyname FROM pg_policies
           WHERE schemaname = 'public' AND tablename = 'recipe_ratings'
  LOOP
    EXECUTE format('DROP POLICY %I ON public.recipe_ratings', p.policyname);
  END LOOP;
END $$;
REVOKE ALL ON public.recipe_ratings FROM anon, authenticated;

-- Grava (ou troca) o voto e devolve a media e a quantidade atualizadas.
CREATE OR REPLACE FUNCTION public.rate_recipe(p_recipe_id uuid, p_voter_id uuid, p_rating int)
RETURNS TABLE (average numeric, total int)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_rating IS NULL OR p_rating < 1 OR p_rating > 5 THEN
    RAISE EXCEPTION 'nota invalida';
  END IF;
  INSERT INTO public.recipe_ratings AS rr (recipe_id, voter_id, rating)
  VALUES (p_recipe_id, p_voter_id, p_rating)
  ON CONFLICT (recipe_id, voter_id)
  DO UPDATE SET rating = EXCLUDED.rating, updated_at = now();

  RETURN QUERY
    SELECT round(avg(rr.rating)::numeric, 1), count(*)::int
    FROM public.recipe_ratings rr
    WHERE rr.recipe_id = p_recipe_id;
END $$;

-- Media e quantidade. Sem parametro: todas as receitas com voto (usado no
-- build do site para as estrelas aparecerem no Google). Com parametro: so uma.
CREATE OR REPLACE FUNCTION public.recipe_rating_summary(p_recipe_id uuid DEFAULT NULL)
RETURNS TABLE (recipe_id uuid, average numeric, total int)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT rr.recipe_id, round(avg(rr.rating)::numeric, 1), count(*)::int
  FROM public.recipe_ratings rr
  WHERE p_recipe_id IS NULL OR rr.recipe_id = p_recipe_id
  GROUP BY rr.recipe_id
$$;

REVOKE ALL ON FUNCTION public.rate_recipe(uuid, uuid, int) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.recipe_rating_summary(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rate_recipe(uuid, uuid, int) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recipe_rating_summary(uuid) TO anon, authenticated;

-- ============================================================================
-- CONFERENCIA: deve mostrar 0 avaliacoes e nenhuma linha de resumo (ainda).
-- ============================================================================
SELECT count(*) AS avaliacoes FROM public.recipe_ratings;
