-- Caixa "Mostrar no site" de cada parceiro (Apoio & Parceiros).
-- NAO APLICADO. Rodar no Supabase (SQL Editor) na fase de producao.
-- Valor padrao true: todos os parceiros atuais continuam aparecendo.
-- Enquanto a coluna nao existir, o site mostra todos e a tela de edicao avisa.

alter table public.sponsors
  add column if not exists visible boolean not null default true;
