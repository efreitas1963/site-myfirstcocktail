-- Campos novos da receita: tempo de preparo (minutos) e dificuldade.
-- NAO APLICADO. Rodar no Supabase so na fase de producao, depois de aprovado.
-- Enquanto nao existir, o site usa os padroes (5 min, Facil) nos dados estruturados.

alter table public.recipes
  add column if not exists prep_time_minutes integer not null default 5
    check (prep_time_minutes > 0),
  add column if not exists difficulty text not null default 'Fácil'
    check (difficulty in ('Fácil', 'Média', 'Difícil'));
