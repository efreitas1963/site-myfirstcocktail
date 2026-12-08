import { Difficulty } from '../types';
import { supabase } from './supabaseService';

// A chamada ao Firecrawl acontece na funcao serverless api/extract-recipe.ts,
// onde vive a chave (FIRECRAWL_API_KEY, sem prefixo VITE_). Aqui o navegador
// so envia o pedido com o token da sessao do admin; a chave nunca chega ao
// bundle publico. Schema e prompt de extracao tambem moram la.

export interface ExtractedRecipe {
  title: string;
  ingredients: Array<{ amount: string; name: string }>;
  instructions: string[];
  garnish?: string;
  method?: 'Batido' | 'Mexido' | 'Montado';
  isAlcoholic?: boolean;
  imageUrl?: string;
  /** Só quando a página informa; senão fica undefined e vale o padrão do cadastro. */
  prepTimeMinutes?: number;
  difficulty?: Difficulty;
}

async function callExtractApi<T>(payload: Record<string, unknown>): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Faça login como administrador para importar receitas.');

  let response: Response;
  try {
    response = await fetch('/api/extract-recipe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error('Falha ao extrair receita: erro de rede.');
  }

  const body: any = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(body?.error || `Falha ao extrair receita (${response.status}).`);
  }
  return body as T;
}

/**
 * Extrai uma receita estruturada (título, ingredientes, modo de preparo,
 * guarnição, método, imagem, tempo e dificuldade) de qualquer site de receita.
 */
export async function scrapeAndExtractRecipe(url: string): Promise<ExtractedRecipe> {
  return callExtractApi<ExtractedRecipe>({ action: 'extract', url });
}

/**
 * Search por receitas na web
 * Retorna URLs e conteúdo de múltiplas fontes
 */
export async function searchRecipes(query: string, limit = 5) {
  const { results } = await callExtractApi<{ results: any[] }>({ action: 'search', query, limit });
  return results || [];
}

/**
 * Capitaliza a primeira letra de cada frase (início do texto e após . ! ?)
 */
export function capitalizeSentences(text: string): string {
  return text.replace(/(^\s*|[.!?]\s+)([a-zà-ú])/g, (_, prefix, letter) => prefix + letter.toUpperCase());
}

/** A chave fica no servidor; o front não tem como saber, então sempre libera a tela. */
export function isFirecrawlConfigured(): boolean {
  return true;
}
