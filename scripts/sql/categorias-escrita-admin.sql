-- ============================================================================
-- CATEGORIAS: LEITURA PUBLICA, ESCRITA SO DO ADMINISTRADOR
-- ============================================================================
-- Execute no Supabase: Dashboard > SQL Editor > New query > cole tudo > Run
--   https://supabase.com/dashboard/project/vztlsfppfesdqhjzdfpj/sql/new
--
-- A tabela `categories` ficou de fora de restringir_escrita_ao_admin.sql.
-- Este script aplica a ela a mesma regra das demais. Nao altera nenhum dado.
-- ============================================================================
DO $$
DECLARE p record;
BEGIN
  FOR p IN SELECT policyname FROM pg_policies
           WHERE schemaname = 'public' AND tablename = 'categories'
  LOOP
    EXECUTE format('DROP POLICY %I ON public.categories', p.policyname);
  END LOOP;
END $$;

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

CREATE POLICY "leitura publica" ON public.categories
  FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY "escrita do admin" ON public.categories
  FOR ALL TO authenticated
  USING ((auth.jwt() ->> 'email') = 'efreitas1963@gmail.com')
  WITH CHECK ((auth.jwt() ->> 'email') = 'efreitas1963@gmail.com');

-- CONFERENCIA: devem aparecer 2 linhas.
SELECT policyname AS policy, cmd AS operacao, qual AS condicao
FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'categories';
