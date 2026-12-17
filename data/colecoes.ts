// Coleções de receitas (/colecoes/<slug>) e a faixa de destaque da home.
//
// COMO EDITAR
//  - Uma coleção é só uma lista de endereços (slugs) de receitas que já existem
//    no site: o final da URL da receita, ex.: /receitas/negroni -> 'negroni'.
//    Slug que não existir mais é ignorado sem quebrar a página.
//  - Em vez da lista, dá para usar `categoria` + `limite` (as N primeiras da
//    categoria, na mesma ordem "Populares" da home).
//  - `titulo` e `descricao` são o texto em português usado no Google e no
//    compartilhamento. Na tela, o título e a descrição vêm das traduções
//    (i18n/locales/*.json, em "collections.items.<slug>"); se faltar a
//    tradução, aparece o texto em português daqui.
//  - Para trocar a faixa da home (Natal -> Carnaval...), mude COLECAO_DESTAQUE_HOME.
//    Use null para esconder a faixa.
//  - Coleção nova também precisa entrar em COLECOES_SLUGS de api/sitemap.ts
//    (aquele arquivo não pode importar este; ver o comentário lá).
import type { DrinkCategory } from '../types.ts';

export interface Colecao {
  slug: string;
  titulo: string;
  descricao: string;
  emoji?: string;
  receitas?: string[];
  categoria?: DrinkCategory;
  limite?: number;
}

export const COLECOES: Colecao[] = [
  {
    slug: 'natal',
    titulo: 'Coleção de Natal',
    descricao: 'Drinks natalinos para brindar com a família e os amigos: margaritas de Natal, coquetéis de inverno e até um mocktail sem álcool.',
    emoji: '🎄',
    receitas: [
      'white-christmas-margarita', 'christmas-margarita', 'christmas-collins', 'christmas-in-the-sand',
      'natal', 'polar-bear-cocktail', 'winter-paloma', 'blue-winter-wonderland', 'cherry-christmas-mocktail',
    ],
  },
  {
    slug: 'classicos',
    titulo: 'Clássicos',
    descricao: 'Os coquetéis clássicos que todo bartender caseiro precisa saber fazer: Negroni, Caipirinha, Margarita, Mojito, Daiquiri e Aperol Spritz.',
    emoji: '🍸',
    receitas: ['negroni', 'caipirinha', 'margarita', 'mojito', 'daiquiri', 'aperol-spritz'],
  },
  {
    slug: 'sem-alcool',
    titulo: 'Sem álcool',
    descricao: 'Drinks sem álcool (mocktails) cheios de sabor, para todas as idades e para quem não bebe.',
    emoji: '🍹',
    categoria: 'Sem Álcool',
    limite: 8,
  },
];

/** Coleção mostrada na faixa da home (null = sem faixa). */
export const COLECAO_DESTAQUE_HOME: string | null = 'natal';

/** Quantos cards a faixa da home mostra. */
export const CARDS_NA_FAIXA = 4;

export const colecaoPorSlug = (slug: string | undefined): Colecao | undefined =>
  COLECOES.find(c => c.slug === slug);

// Mesma ordem "Populares" da home: categoria Popular primeiro, depois A-Z.
const ordemPopular = <T extends { title: string; category: string }>(a: T, b: T) =>
  (a.category === 'Popular' ? 0 : 1) - (b.category === 'Popular' ? 0 : 1) || a.title.localeCompare(b.title);

/**
 * Receitas da coleção, na ordem definida. `slugDe` devolve o slug de cada
 * receita (o mesmo de utils/slug.ts).
 */
export function receitasDaColecao<T extends { title: string; category: string }>(
  c: Colecao,
  todas: T[],
  slugDe: (r: T) => string | undefined,
): T[] {
  if (c.receitas) {
    const porSlug = new Map<string, T>();
    for (const r of todas) { const s = slugDe(r); if (s) porSlug.set(s, r); }
    return c.receitas.map(s => porSlug.get(s)).filter((r): r is T => !!r);
  }
  const lista = c.categoria ? todas.filter(r => r.category === c.categoria) : [...todas];
  lista.sort(ordemPopular);
  return c.limite ? lista.slice(0, c.limite) : lista;
}
