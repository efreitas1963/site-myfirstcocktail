// Tabela de rotas do site. O App continua guiado por `viewState`; este arquivo
// so traduz entre "tela + item selecionado" e a URL, nos dois sentidos.
import { ViewState, DrinkCategory } from '../types.ts';
import { CATEGORIES } from '../constants.ts';
import { slugify } from './slug.ts';

export interface ParsedRoute {
  view: ViewState;
  slug?: string;
  category?: DrinkCategory;
  q?: string;
}

export interface PathContext {
  recipeSlug?: string;
  preMadeSlug?: string;
  ingredientSlug?: string;
  collectionSlug?: string;
  category?: DrinkCategory;
  q?: string;
}

// 'Alcoólico' -> 'alcoolico', 'Sem Álcool' -> 'sem-alcool'...
const CATEGORY_TO_SLUG = new Map<string, string>(
  CATEGORIES.filter(c => c !== 'Todos').map(c => [c, slugify(c)]),
);
const SLUG_TO_CATEGORY = new Map<string, DrinkCategory>(
  CATEGORIES.filter(c => c !== 'Todos').map(c => [slugify(c), c as DrinkCategory]),
);

/** URL -> tela. Devolve null para endereco desconhecido (o App volta para a home). */
export function parseRoute(pathname: string, search = ''): ParsedRoute | null {
  const segs = pathname.split('/').filter(Boolean).map(s => {
    try { return decodeURIComponent(s); } catch { return s; }
  });
  const [a, b, c] = segs;

  if (segs.length === 0) return { view: 'LIST' };

  switch (a) {
    case 'receitas':
      if (segs.length === 1) return { view: 'LIST' };
      if (b === 'categoria' && segs.length === 3) {
        const cat = SLUG_TO_CATEGORY.get(c);
        return cat ? { view: 'LIST', category: cat } : null;
      }
      return segs.length === 2 ? { view: 'DETAIL', slug: b } : null;
    case 'licores':
      if (segs.length === 1) return { view: 'LIQUORS_LIST' };
      return segs.length === 2 ? { view: 'LIQUOR_DETAIL', slug: b } : null;
    case 'xaropes':
      if (segs.length === 1) return { view: 'SYRUPS_LIST' };
      return segs.length === 2 ? { view: 'SYRUP_DETAIL', slug: b } : null;
    case 'ingredientes':
      if (segs.length === 1) return { view: 'INGREDIENT_EXPLORER' };
      return segs.length === 2 ? { view: 'INGREDIENT_DETAIL', slug: b } : null;
    case 'copos':
      return segs.length === 1 ? { view: 'GLASS_GUIDE' } : null;
    case 'colecoes':
      // Coleção que nao existe tambem abre a tela (ela mostra "nao encontrada");
      // na Vercel essa URL ja chega com status 404.
      return segs.length === 2 ? { view: 'COLLECTION', slug: b } : null;
    case 'newsletter':
      // Link de cancelamento dos e-mails; o ?email=... fica na URL.
      return segs.length === 2 && b === 'cancelar' ? { view: 'NEWSLETTER_CANCEL' } : null;
    case 'busca':
      return segs.length === 1
        ? { view: 'LIST', q: new URLSearchParams(search).get('q') ?? '' }
        : null;
    default:
      return null;
  }
}

/**
 * Tela -> URL. Devolve null para telas sem endereco publico (formularios e
 * telas de admin): nessas a URL fica como estava.
 */
export function buildPath(view: ViewState, ctx: PathContext = {}): string | null {
  switch (view) {
    case 'LIST': {
      if (ctx.q) return `/busca?q=${encodeURIComponent(ctx.q)}`;
      const cat = ctx.category && ctx.category !== 'Todos' ? CATEGORY_TO_SLUG.get(ctx.category) : undefined;
      return cat ? `/receitas/categoria/${cat}` : '/';
    }
    case 'DETAIL':
      return ctx.recipeSlug ? `/receitas/${ctx.recipeSlug}` : null;
    case 'LIQUORS_LIST':
      return '/licores';
    case 'LIQUOR_DETAIL':
      return ctx.preMadeSlug ? `/licores/${ctx.preMadeSlug}` : null;
    case 'SYRUPS_LIST':
      return '/xaropes';
    case 'SYRUP_DETAIL':
      return ctx.preMadeSlug ? `/xaropes/${ctx.preMadeSlug}` : null;
    case 'INGREDIENT_EXPLORER':
      return '/ingredientes';
    case 'INGREDIENT_DETAIL':
      return ctx.ingredientSlug ? `/ingredientes/${ctx.ingredientSlug}` : null;
    case 'GLASS_GUIDE':
      return '/copos';
    case 'COLLECTION':
      return ctx.collectionSlug ? `/colecoes/${ctx.collectionSlug}` : null;
    default:
      return null;
  }
}
