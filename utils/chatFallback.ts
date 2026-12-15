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

// Palavras de ligacao dentro dos nomes ("Xarope de Morango" -> xarope, morango).
const LIGACAO = new Set(['de', 'da', 'do', 'das', 'dos', 'com', 'e', 'em', 'a', 'o']);

function palavras(texto: string): string[] {
  return normalizar(texto).split(/[^a-z0-9]+/).filter(Boolean);
}

/** Singular aproximado: "limoes" -> "limao", "morangos" -> "morango". */
function variantes(p: string): string[] {
  const v = [p];
  if (p.endsWith('oes') || p.endsWith('aes')) v.push(p.slice(0, -3) + 'ao');
  else if (p.endsWith('es') && p.length > 4) v.push(p.slice(0, -2));
  if (p.endsWith('s') && p.length > 3) v.push(p.slice(0, -1));
  return v;
}

/** Palavras-chave de um nome de ingrediente, sem as de ligacao. */
function chaves(nome: string): string[] {
  return palavras(nome).filter(p => !LIGACAO.has(p));
}

export interface ResultadoPlanoB {
  /** Ingredientes reconhecidos na mensagem, com o nome como aparece no site. */
  ingredientes: string[];
  receitas: DrinkRecipe[];
}

/**
 * 1) Procura nomes completos de ingrediente cujas palavras estao TODAS na
 *    mensagem ("vodka, xarope morango" -> "Vodka", "Xarope de Morango" e
 *    "Morango"; nunca "Xarope de Mel", porque "mel" nao foi escrito).
 * 2) Palavras que sobraram (ex.: "rum" quando o site so tem "Rum branco")
 *    valem se aparecerem dentro de algum nome.
 * Um grupo tambem vale para nomes que o contem ("Limão" -> "Suco de limão").
 * Cada pedido do visitante vira um "grupo"; a receita ganha um ponto por grupo.
 */
export function sugerirSemIA(mensagem: string, receitas: DrinkRecipe[], limite = 6): ResultadoPlanoB {
  const escritas = new Set<string>();
  for (const p of palavras(mensagem)) {
    if (p.length < 3 || IGNORAR.has(p) || LIGACAO.has(p)) continue;
    for (const v of variantes(p)) escritas.add(v);
  }
  if (escritas.size === 0) return { ingredientes: [], receitas: [] };

  const nomes = new Map<string, string>(); // normalizado -> original
  for (const r of receitas) for (const i of r.ingredients) if (i?.name) nomes.set(normalizar(i.name).trim(), i.name);

  // 1) Nomes completos
  const completos = [...nomes.entries()]
    .map(([norm, original]) => ({ norm, original, k: chaves(original) }))
    .filter(n => n.k.length > 0 && n.k.every(p => escritas.has(p)));
  // Mais especificos primeiro: "Xarope de Morango" vira grupo; "Morango" entra nele.
  completos.sort((a, b) => b.k.length - a.k.length);
  const grupos: Array<{ rotulo: string; nomes: Set<string>; termos: string[] }> = [];
  for (const n of completos) {
    const dono = grupos.find(g => n.k.every(p => chaves(g.rotulo).includes(p)));
    if (dono) dono.nomes.add(n.norm);
    else grupos.push({ rotulo: n.original, nomes: new Set([n.norm]), termos: [] });
  }

  // 2) Palavras que sobraram
  const cobertas = new Set(completos.flatMap(n => n.k));
  const sobras = [...escritas].filter(p => !cobertas.has(p));
  for (const termo of sobras) {
    if (![...nomes.keys()].some(norm => palavras(norm).includes(termo))) continue;
    // Rotulo e a propria palavra escrita ("Xarope"), nao um nome qualquer
    // que a contenha (antes aparecia "Xarope de Mel" sem o visitante pedir).
    grupos.push({ rotulo: termo.charAt(0).toUpperCase() + termo.slice(1), nomes: new Set(), termos: [termo] });
  }
  if (grupos.length === 0) return { ingredientes: [], receitas: [] };

  const pontuadas = receitas
    .map(r => {
      const ingr = r.ingredients.map(i => normalizar(i?.name || '').trim());
      const acertos = grupos.filter(g =>
        ingr.some(n => {
          if (g.nomes.has(n)) return true;
          const pn = palavras(n);
          // "Limão" tambem vale para "Suco de limão".
          if (g.termos.length === 0) return chaves(g.rotulo).every(k => pn.includes(k));
          return g.termos.some(t => pn.includes(t));
        }),
      ).length;
      return { r, acertos, faltam: r.ingredients.length - acertos };
    })
    .filter(x => x.acertos > 0)
    .sort((a, b) => b.acertos - a.acertos || a.faltam - b.faltam || a.r.title.localeCompare(b.r.title));

  return { ingredientes: grupos.map(g => g.rotulo), receitas: pontuadas.slice(0, limite).map(x => x.r) };
}
