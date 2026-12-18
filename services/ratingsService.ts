// Avaliacao com estrelas (1 a 5), sem login.
// Banco: scripts/sql/avaliacoes-receitas.sql (tabela recipe_ratings + funcoes
// rate_recipe e recipe_rating_summary). O site nunca acessa a tabela direto.
//
// Um voto por navegador por receita: o navegador guarda um codigo aleatorio
// (voter_id) e a nota dada a cada receita. Votar de novo troca a nota.
import { useEffect, useState } from 'react';
import { supabase } from './supabaseService';

export interface RatingSummary {
  average: number; // 0 quando ainda nao ha votos
  total: number;
}

const VOTER_KEY = 'mfc_voter_id';
const VOTES_KEY = 'mfc_recipe_votes';

// Media ja buscada nesta visita: o App usa para o JSON-LD da receita aberta.
const cache = new Map<string, RatingSummary>();
export const cachedRating = (recipeId: string) => cache.get(recipeId);

function uuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  // Navegadores antigos: uuid v4 com Math.random.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function voterId(): string {
  let id = '';
  try { id = localStorage.getItem(VOTER_KEY) || ''; } catch { /* modo privado sem storage */ }
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    id = uuid();
    try { localStorage.setItem(VOTER_KEY, id); } catch { /* segue so nesta visita */ }
  }
  return id;
}

function lerVotos(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(VOTES_KEY) || '{}') || {}; } catch { return {}; }
}

/** Nota que este navegador ja deu para a receita (0 = ainda nao votou). */
export function myRating(recipeId: string): number {
  const n = Number(lerVotos()[recipeId]);
  return n >= 1 && n <= 5 ? n : 0;
}

const normalizar = (linha: any): RatingSummary => ({
  average: Number(linha?.average) || 0,
  total: Number(linha?.total) || 0,
});

/** Media e quantidade de votos. null = recurso indisponivel (SQL ainda nao rodado ou falha de rede). */
export async function getRatingSummary(recipeId: string): Promise<RatingSummary | null> {
  const { data, error } = await supabase.rpc('recipe_rating_summary', { p_recipe_id: recipeId });
  if (error) {
    console.warn('[avaliacoes] indisponivel:', error.message);
    return null;
  }
  const resumo = normalizar(Array.isArray(data) ? data[0] : data);
  cache.set(recipeId, resumo);
  avisar();
  return resumo;
}

/** Grava (ou troca) a nota deste navegador e devolve a media atualizada. */
export async function rateRecipe(recipeId: string, rating: number): Promise<RatingSummary> {
  const { data, error } = await supabase.rpc('rate_recipe', {
    p_recipe_id: recipeId,
    p_voter_id: voterId(),
    p_rating: rating,
  });
  if (error) throw new Error(error.message);
  const votos = lerVotos();
  votos[recipeId] = rating;
  try { localStorage.setItem(VOTES_KEY, JSON.stringify(votos)); } catch { /* sem storage */ }
  const resumo = normalizar(Array.isArray(data) ? data[0] : data);
  cache.set(recipeId, resumo);
  avisar();
  return resumo;
}

// ---------------------------------------------------------------------------
// Médias de TODAS as receitas, para os cards das listas. Busca uma vez por
// visita; um voto atualiza o card da receita na hora.
// ---------------------------------------------------------------------------
type Ouvinte = () => void;
const ouvintes = new Set<Ouvinte>();
let todasPedidas = false;
const avisar = () => ouvintes.forEach(f => f());

function carregarTodas() {
  if (todasPedidas) return;
  todasPedidas = true;
  supabase.rpc('recipe_rating_summary', { p_recipe_id: null }).then(({ data, error }) => {
    if (error) { console.warn('[avaliacoes] medias indisponiveis:', error.message); return; }
    for (const linha of (data as any[]) || []) {
      const id = String(linha.recipe_id);
      if (!cache.has(id)) cache.set(id, normalizar(linha));
    }
    avisar();
  });
}

/** Média da receita para o card (undefined = sem votos ou ainda carregando). */
export function useRecipeRating(recipeId: string): RatingSummary | undefined {
  const [, forcar] = useState(0);
  useEffect(() => {
    carregarTodas();
    const f = () => forcar(n => n + 1);
    ouvintes.add(f);
    return () => { ouvintes.delete(f); };
  }, []);
  const r = cache.get(recipeId);
  return r && r.total > 0 ? r : undefined;
}
