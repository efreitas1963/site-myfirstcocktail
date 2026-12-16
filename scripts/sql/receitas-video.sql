-- Campo opcional "Vídeo de preparo" das receitas.
-- Rodar no Supabase (SQL Editor) antes de publicar o recurso.
-- Valor padrao vazio: nenhuma receita atual ganha video; a secao so aparece
-- nas receitas em que o link for preenchido.
-- Enquanto a coluna nao existir, o site funciona normalmente e o formulario
-- avisa que o video ainda nao pode ser salvo.

alter table public.recipes
  add column if not exists video_url text;
