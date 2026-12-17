// "Você também pode gostar": escolhe receitas parecidas com a que está aberta.
// Função pura, usada pelo app (fim da página da receita) e pela
// pré-renderização (scripts/prerender.ts), para as duas mostrarem as MESMAS
// receitas.
//
// Critérios, nesta ordem de peso:
//  1. mesma bebida base (gin, vodka, rum, cachaça...);
//  2. mesma categoria (Clássico, Shot, Sem Álcool...);
//  3. ingredientes em comum.
// A própria receita nunca entra. Se faltar parecida, a lista completa com as
// melhores colocadas mesmo assim, então sempre vêm `limite` receitas (desde
// que o site tenha receitas suficientes).

export interface RelatedInput {
  id: string | number;
  title: string;
  category?: string;
  imageUrl?: string;
  ingredients?: { name: string }[];
}

const normalizar = (texto: string) =>
  (texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

// Bebidas base reconhecidas pelo nome do ingrediente (já normalizado).
// A ordem importa só para a legibilidade; uma receita pode ter mais de uma.
const BASES: [string, RegExp][] = [
  ['gin', /\bgin\b/],
  ['vodka', /\bvodka\b|\bsmirnoff\b|\babsolut\b/],
  ['rum', /\brum\b|\bmalibu\b|\bbacardi\b/],
  ['cachaca', /\bcachaca\b/],
  ['tequila', /\btequila\b/],
  ['mezcal', /\bmezcal\b/],
  ['whisky', /\bwhiske?y\b|\bbourbon\b|\bscotch\b|\bjack daniel/],
  ['conhaque', /\bconhaque\b|\bcognac\b|\bbrandy\b|\bcalvados\b/],
  ['pisco', /\bpisco\b/],
  ['espumante', /\bespumante\b|\bprosecco\b|\bchampagne\b|\bfrisante\b/],
  ['vinho', /\bvinho\b|\bjurupinga\b/],
  ['cerveja', /\bcerveja\b(?! de gengibre)/],
  ['saque', /\bsaque\b/],
  ['absinto', /\babsinto\b/],
];

// Ingredientes comuns demais para dizer que dois drinks são parecidos.
const GENERICOS = new Set(['gelo', 'agua', 'acucar', 'agua sem gas']);

function bases(r: RelatedInput): Set<string> {
  const achadas = new Set<string>();
  for (const ing of r.ingredients || []) {
    const nome = normalizar(ing.name);
    for (const [chave, re] of BASES) if (re.test(nome)) achadas.add(chave);
  }
  return achadas;
}

function ingredientes(r: RelatedInput): Set<string> {
  const set = new Set<string>();
  for (const ing of r.ingredients || []) {
    const nome = normalizar(ing.name).replace(/\b(de|da|do)\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (nome && !GENERICOS.has(nome)) set.add(nome);
  }
  return set;
}

// Desempate estável mas variado: depende do par (receita aberta, candidata),
// então receitas diferentes não mostram sempre as mesmas sugestões.
function hash(texto: string): number {
  let h = 2166136261;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function relatedRecipes<T extends RelatedInput>(atual: T, todas: T[], limite = 4): T[] {
  const idAtual = String(atual.id);
  const basesAtual = bases(atual);
  const ingsAtual = ingredientes(atual);
  const tituloAtual = normalizar(atual.title);

  const pontuadas = todas
    .filter(r => String(r.id) !== idAtual && normalizar(r.title) !== tituloAtual)
    .map(r => {
      let pontos = 0;
      const b = bases(r);
      if ([...b].some(x => basesAtual.has(x))) pontos += 1000;
      // Sem álcool com sem álcool também conta como "mesma base".
      if (basesAtual.size === 0 && b.size === 0) pontos += 500;
      if (atual.category && r.category === atual.category) pontos += 100;
      let comuns = 0;
      for (const ing of ingredientes(r)) if (ingsAtual.has(ing)) comuns++;
      pontos += Math.min(comuns, 9) * 10;
      if (r.imageUrl) pontos += 5; // com foto o card fica mais bonito
      return { r, pontos, desempate: hash(`${idAtual}|${r.id}`) };
    });

  pontuadas.sort((a, b) => b.pontos - a.pontos || a.desempate - b.desempate);
  return pontuadas.slice(0, limite).map(x => x.r);
}
