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

/** Singular aproximado: "limoes" -> "limao", "morangos" -> "morango", "licores" -> "licor". */
function singular(p: string): string {
  if (p.length > 4 && (p.endsWith('oes') || p.endsWith('aes'))) return p.slice(0, -3) + 'ao';
  if (p.length > 4 && p.endsWith('es') && /[rzl]es$/.test(p)) return p.slice(0, -2);
  if (p.length > 3 && p.endsWith('s') && !p.endsWith('ss')) return p.slice(0, -1);
  return p;
}

/** Palavras do texto, sem acento e no singular (vale para a mensagem e para os nomes). */
function palavras(texto: string): string[] {
  return normalizar(texto).split(/[^a-z0-9]+/).filter(Boolean).map(singular);
}

/** Palavras-chave de um nome de ingrediente, sem as de ligacao. */
function chaves(nome: string): string[] {
  return palavras(nome).filter(p => !LIGACAO.has(p));
}

export interface ResultadoPlanoB {
  /** Ingredientes reconhecidos na mensagem, com o nome como aparece no site. */
  ingredientes: string[];
  receitas: DrinkRecipe[];
  /** Por id: pediu "Xarope de Morango" mas a receita usa "Morango". */
  trocas: Record<string, Array<{ pediu: string; usa: string }>>;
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
  const comoEscreveu = new Map<string, string>(); // "limao" -> "limões"
  for (const original of mensagem.split(/[^\p{L}\p{N}]+/u).filter(Boolean)) {
    const p = palavras(original)[0];
    if (!p || p.length < 3 || IGNORAR.has(p) || LIGACAO.has(p)) continue;
    escritas.add(p);
    if (!comoEscreveu.has(p)) comoEscreveu.set(p, original.toLowerCase());
  }
  if (escritas.size === 0) return { ingredientes: [], receitas: [], trocas: {} };

  const nomes = new Map<string, string>(); // normalizado -> original
  for (const r of receitas) for (const i of r.ingredients) if (i?.name) nomes.set(normalizar(i.name).trim(), i.name);

  // 1) Nomes completos
  // A mensagem e dividida em pedacos por virgula e por "e"/"and"/"y"/"et"/"und":
  // "vodka e limao" sao DOIS ingredientes, nunca "Vodka de Limao".
  const pedacos = normalizar(mensagem)
    .split(/[,;\n.+\/&]|\s(?:e|ou|and|or|y|o|et|und|oder)\s/)
    .map(t => ' ' + palavras(t).join(' ') + ' ')
    .filter(t => t.trim());
  const sozinhos = new Set([...nomes.values()].map(o => chaves(o)).filter(k => k.length === 1).map(k => k[0]));
  const casaNomeCompleto = (original: string, k: string[]) => {
    if (k.length <= 1) return k.every(p => escritas.has(p));
    const frase = ' ' + palavras(original).join(' ') + ' ';
    return pedacos.some(t => {
      if (!k.every(p => t.includes(' ' + p + ' '))) return false;
      // Escreveu o nome inteiro ("vodka de limao") -> nome composto.
      if (t.includes(frase)) return true;
      // "vodka limao": se cada palavra ja e um ingrediente sozinho, sao dois
      // ingredientes. "xarope morango" continua sendo "Xarope de Morango".
      return !k.every(p => sozinhos.has(p));
    });
  };
  const completos = [...nomes.entries()]
    .map(([norm, original]) => ({ norm, original, k: chaves(original) }))
    .filter(n => n.k.length > 0 && casaNomeCompleto(n.original, n.k));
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
    const escrito = comoEscreveu.get(termo) || termo;
    grupos.push({ rotulo: escrito.charAt(0).toUpperCase() + escrito.slice(1), nomes: new Set(), termos: [termo] });
  }
  if (grupos.length === 0) return { ingredientes: [], receitas: [], trocas: {} };

  const pontuadas = receitas
    .map(r => {
      const ingr = r.ingredients.map(i => normalizar(i?.name || '').trim());
      // Pontos por ingrediente da receita: um mesmo ingrediente ("Vodka de
      // Limao") nao conta duas vezes quando serve a dois pedidos ("vodka" e "limao").
      const pontosPorIngr = new Map<number, number>();
      const trocas: Array<{ pediu: string; usa: string }> = [];
      for (const g of grupos) {
        const k = chaves(g.rotulo);
        const rotuloNorm = normalizar(g.rotulo).trim();
        let melhor = -1;
        let peso = 0;
        ingr.forEach((n, idx) => {
          let w = 0;
          // Nome composto exato ("Xarope de Morango") vale mais que so "Morango".
          if (g.termos.length === 0 && n === rotuloNorm) w = k.length > 1 ? 1.5 : 1;
          else if (g.nomes.has(n)) w = 1;
          // "Limão" tambem vale para "Suco de limão".
          else if (g.termos.length === 0 ? k.every(x => palavras(n).includes(x)) : g.termos.some(t => palavras(n).includes(t))) w = 1;
          if (w > peso) { peso = w; melhor = idx; }
        });
        const casou = melhor >= 0;
        if (casou) pontosPorIngr.set(melhor, Math.max(pontosPorIngr.get(melhor) || 0, peso));
        // Casou so por um nome mais simples ("Morango" no lugar de "Xarope de
        // Morango"): avisa o visitante qual ingrediente a receita usa de fato.
        if (casou && g.termos.length === 0 && k.length > 1 && !ingr.some(n => k.every(x => palavras(n).includes(x)))) {
          const usa = r.ingredients.filter(i => g.nomes.has(normalizar(i?.name || '').trim())).map(i => i.name);
          if (usa.length > 0) trocas.push({ pediu: g.rotulo, usa: usa.join(', ') });
        }
      }
      const acertos = [...pontosPorIngr.values()].reduce((a, b) => a + b, 0);
      return { r, acertos, trocas, faltam: r.ingredients.length - pontosPorIngr.size };
    })
    .filter(x => x.acertos > 0)
    .sort((a, b) => b.acertos - a.acertos || a.faltam - b.faltam || a.r.title.localeCompare(b.r.title));

  const escolhidas = pontuadas.slice(0, limite);
  const trocas: ResultadoPlanoB['trocas'] = {};
  for (const x of escolhidas) if (x.trocas.length > 0) trocas[x.r.id] = x.trocas;
  return { ingredientes: grupos.map(g => g.rotulo), receitas: escolhidas.map(x => x.r), trocas };
}
