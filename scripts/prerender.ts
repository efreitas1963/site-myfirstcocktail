// Pos-build: grava um index.html por rota dentro de dist/, com o conteudo ja
// escrito no HTML (receitas, licores, xaropes, ingredientes e as listas).
// A Vercel serve arquivo estatico antes do rewrite de SPA; depois o React monta
// por cima e tudo segue igual (busca, filtros, favoritos, login).
//
// Se o Supabase nao responder, o script avisa e termina sem erro: o site segue
// como SPA e o deploy nao fica refem do banco.
import { createClient } from '@supabase/supabase-js';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { buildSlugMap } from '../utils/slug.ts';
import {
  renderRecipe, renderPreMade, renderIngredient, renderList, renderGlasses,
  PreRecipe, PrePreMade, PreIngredient,
} from '../utils/prerenderHtml.ts';

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://vztlsfppfesdqhjzdfpj.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_ANON_KEY || 'sb_publishable_EzW-ynXhs_1XWBTiL0osCw_n2Zs4nm_';
const DIST = 'dist';

// Mesma regra de services/supabaseService.ts (mapImageUrl).
const mapImageUrl = (url?: string): string => {
  if (!url) return '';
  if (url.startsWith('http') || url.startsWith('/uploads')) return url;
  return `/uploads/${url}`;
};

async function tabela(supabase: ReturnType<typeof createClient>, nome: string): Promise<any[]> {
  const { data, error } = await supabase.from(nome).select('*');
  if (error) throw new Error(`${nome}: ${error.message}`);
  return data || [];
}

function gravar(rota: string, template: string, conteudo: string) {
  const html = template.replace('<div id="root"></div>', `<div id="root">${conteudo}</div>`);
  if (html === template) throw new Error('template sem <div id="root"></div>');
  const arquivo = join(DIST, rota === '/' ? '' : rota, 'index.html');
  mkdirSync(dirname(arquivo), { recursive: true });
  writeFileSync(arquivo, html);
}

async function main() {
  const template = readFileSync(join(DIST, 'index.html'), 'utf8');
  const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

  const [r, l, s, i] = await Promise.all([
    tabela(supabase, 'recipes'), tabela(supabase, 'liqueurs'),
    tabela(supabase, 'syrups'), tabela(supabase, 'ingredients'),
  ]);

  // Mesmos campos e valores padrao que o app usa (getRecipes etc.), porque o
  // slug depende de id, titulo e categoria.
  const recipes = r.map(x => ({
    id: String(x.id), title: x.title as string, category: (x.category || 'Popular') as string,
    description: x.description || '', method: x.method || 'Batido', garnish: x.garnish || '',
    author: x.autor || 'Internet', imageUrl: mapImageUrl(x.imageurl),
    ingredients: Array.isArray(x.ingredients) ? x.ingredients : [],
    instructions: Array.isArray(x.instructions) ? x.instructions : [],
  }));
  const preMade = (lista: any[]) => lista.map(x => ({
    id: x.id, title: x.title as string, description: x.description || '',
    ingredients: x.ingredients || [], instructions: x.instructions || [],
    yield_ml: x.yield_ml || '', storage: x.storage || '', validity: x.validity || '',
    imageUrl: mapImageUrl(x.imageurl),
  }));
  const liqueurs = preMade(l);
  const syrups = preMade(s);
  const ingredients = i.map(x => ({
    id: String(x.id), name: x.name as string, category: x.category || '',
    description: x.description || '', imageUrl: mapImageUrl(x.imageurl),
  }));

  const rs = buildSlugMap(recipes, x => x.title, x => x.category);
  const ls = buildSlugMap(liqueurs, x => x.title);
  const ss = buildSlugMap(syrups, x => x.title);
  const is = buildSlugMap(ingredients, x => x.name, x => x.category);

  let total = 0;
  const pagina = (rota: string, html: string) => { gravar(rota, template, html); total++; };

  const itensReceita = recipes.map(x => ({ slug: rs.byId.get(x.id)!, title: x.title, imageUrl: x.imageUrl }));
  itensReceita.sort((a, b) => a.title.localeCompare(b.title));
  for (const x of recipes) {
    const slug = rs.byId.get(x.id)!;
    pagina(`/receitas/${slug}`, renderRecipe({ ...x, slug } as PreRecipe));
  }
  for (const x of liqueurs) {
    const slug = ls.byId.get(String(x.id))!;
    pagina(`/licores/${slug}`, renderPreMade({ ...x, slug } as PrePreMade));
  }
  for (const x of syrups) {
    const slug = ss.byId.get(String(x.id))!;
    pagina(`/xaropes/${slug}`, renderPreMade({ ...x, slug } as PrePreMade));
  }
  for (const x of ingredients) {
    const slug = is.byId.get(x.id)!;
    pagina(`/ingredientes/${slug}`, renderIngredient({ slug, title: x.name, category: x.category, description: x.description, imageUrl: x.imageUrl } as PreIngredient));
  }

  const lista = (t: string, base: string, arr: { id: any; title: string; imageUrl: string }[], m: typeof ls) =>
    renderList(t, base, arr.map(x => ({ slug: m.byId.get(String(x.id))!, title: x.title, imageUrl: x.imageUrl }))
      .sort((a, b) => a.title.localeCompare(b.title)), '');

  const listaReceitas = renderList('Receitas de Drinks', '/receitas', itensReceita,
    'Receitas de drinks e coquetéis para fazer em casa.');
  pagina('/', listaReceitas);
  pagina('/receitas', listaReceitas);
  pagina('/licores', lista('Licores Artesanais', '/licores', liqueurs, ls));
  pagina('/xaropes', lista('Xaropes de Bar', '/xaropes', syrups, ss));
  pagina('/ingredientes', renderList('Ingredientes', '/ingredientes',
    ingredients.map(x => ({ slug: is.byId.get(x.id)!, title: x.name, imageUrl: x.imageUrl }))
      .sort((a, b) => a.title.localeCompare(b.title))));
  pagina('/copos', renderGlasses());

  console.log(`[prerender] ${total} paginas geradas em ${DIST}/ (${recipes.length} receitas, ${liqueurs.length} licores, ${syrups.length} xaropes, ${ingredients.length} ingredientes)`);
}

main().catch(err => {
  console.warn(`[prerender] AVISO: pre-renderizacao ignorada, o site segue como SPA. Motivo: ${err.message}`);
});
