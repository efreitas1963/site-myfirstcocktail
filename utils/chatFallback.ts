// Plano B do chatbot: quando a IA (api/chat) nao responde — sem chave, cota
// gratis do dia esgotada, erro de rede — o chatbot procura, sem IA, as receitas
// do site que usam os ingredientes citados na mensagem.
import { DrinkRecipe } from '../types.ts';

export function normalizar(texto: string): string {
  return (texto || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

// Palavras comuns (nos 5 idiomas do site) que nao sao ingredientes.
const IGNORAR = new Set([
  // pt
  'tenho', 'temos', 'quero', 'queria', 'com', 'sem', 'que', 'para', 'pra', 'uma', 'umas', 'uns', 'algo', 'alguma',
  'algum', 'coisa', 'fazer', 'faco', 'posso', 'pode', 'casa', 'aqui', 'drink', 'drinks', 'drinque', 'bebida',
  'receita', 'receitas', 'sugere', 'sugestao', 'qual', 'quais', 'como', 'mais', 'tambem', 'muito', 'pouco',
  'gelo', 'agua', 'esta', 'isso', 'isto', 'dele', 'dela', 'meu', 'minha', 'favor', 'obrigado', 'obrigada',
  // en
  'have', 'with', 'without', 'and', 'the', 'some', 'what', 'can', 'make', 'want', 'home', 'drink', 'cocktail',
  'cocktails', 'recipe', 'recipes', 'please', 'got',
  // es
  'tengo', 'con', 'sin', 'puedo', 'hacer', 'quiero', 'algo', 'receta', 'recetas', 'bebida',
  // fr
  'avec', 'sans', 'quoi', 'faire', 'veux', 'peux', 'recette', 'recettes', 'boisson',
  // de
  'habe', 'mit', 'ohne', 'und', 'was', 'kann', 'machen', 'rezept', 'rezepte', 'getrank',
]);

/** Palavras da mensagem que podem ser ingredientes ("limões" vira tambem "limao"). */
function termosDaMensagem(mensagem: string): string[] {
  const palavras = normalizar(mensagem).split(/[^a-z0-9]+/).filter(p => p.length >= 3 && !IGNORAR.has(p));
  const termos = new Set<string>();
  for (const p of palavras) {
    termos.add(p);
    if (p.endsWith('oes')) termos.add(p.slice(0, -3) + 'ao');
    else if (p.endsWith('aes')) termos.add(p.slice(0, -3) + 'ao');
    else if (p.endsWith('es') && p.length > 4) termos.add(p.slice(0, -2));
    if (p.endsWith('s') && p.length > 3) termos.add(p.slice(0, -1));
  }
  return [...termos];
}

function contemPalavra(nomeNormalizado: string, termo: string): boolean {
  return nomeNormalizado.split(/[^a-z0-9]+/).includes(termo);
}

export interface ResultadoPlanoB {
  /** Ingredientes reconhecidos na mensagem, com o nome como aparece no site. */
  ingredientes: string[];
  receitas: DrinkRecipe[];
}

export function sugerirSemIA(mensagem: string, receitas: DrinkRecipe[], limite = 6): ResultadoPlanoB {
  const termos = termosDaMensagem(mensagem);
  if (termos.length === 0) return { ingredientes: [], receitas: [] };

  // Para cada termo, quais nomes de ingrediente do site ele cobre.
  const nomes = new Map<string, string>(); // normalizado -> original
  for (const r of receitas) for (const i of r.ingredients) if (i?.name) nomes.set(normalizar(i.name), i.name);

  const termosAchados: string[] = [];
  const exemploPorTermo = new Map<string, string>();
  for (const termo of termos) {
    let melhor: string | undefined;
    for (const [norm, original] of nomes) {
      if (!contemPalavra(norm, termo)) continue;
      // Prefere o nome mais curto ("Limão" em vez de "Suco de limão taiti").
      if (!melhor || original.length < melhor.length) melhor = original;
    }
    if (melhor) {
      termosAchados.push(termo);
      exemploPorTermo.set(termo, melhor);
    }
  }
  if (termosAchados.length === 0) return { ingredientes: [], receitas: [] };

  const pontuadas = receitas
    .map(r => {
      const ingr = r.ingredients.map(i => normalizar(i?.name || ''));
      const acertos = termosAchados.filter(t => ingr.some(n => contemPalavra(n, t))).length;
      return { r, acertos, faltam: r.ingredients.length - acertos };
    })
    .filter(x => x.acertos > 0)
    .sort((a, b) => b.acertos - a.acertos || a.faltam - b.faltam || a.r.title.localeCompare(b.r.title));

  // "limao" e "limoes" sao o mesmo ingrediente: mostra cada nome uma vez so.
  const ingredientes = [...new Set(termosAchados.map(t => exemploPorTermo.get(t)!))];
  return { ingredientes, receitas: pontuadas.slice(0, limite).map(x => x.r) };
}
