import { IngredientItem } from '../types.ts';
import { normalizar } from './chatFallback.ts';

// 0 = nome comeca com o termo, 1 = alguma palavra do nome comeca com ele,
// 2 = aparece no meio do nome, 3 = so na descricao, -1 = nao encontrado.
function relevancia(item: IngredientItem, termo: string): number {
  const nome = normalizar(item.name).trim();
  if (nome.startsWith(termo)) return 0;
  if (nome.split(/[^a-z0-9]+/).some(palavra => palavra.startsWith(termo))) return 1;
  if (nome.includes(termo)) return 2;
  return normalizar(item.description || '').includes(termo) ? 3 : -1;
}

// Busca sem diferenciar acentos nem maiusculas. Quem tem o termo no nome vem
// antes de quem so o cita na descricao; empates mantem a ordem recebida.
export function searchIngredients(ingredients: IngredientItem[], search: string): IngredientItem[] {
  const termo = normalizar(search).trim();
  if (!termo) return ingredients;
  return ingredients
    .map(item => ({ item, nivel: relevancia(item, termo) }))
    .filter(r => r.nivel >= 0)
    .sort((a, b) => a.nivel - b.nivel)
    .map(r => r.item);
}
