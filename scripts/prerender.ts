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
import { relatedRecipes } from '../utils/relatedRecipes.ts';
import { collectEntries, buildSitemapFiles } from '../utils/sitemap.ts';
import { headHtml, recipeMeta, preMadeMeta, ingredientMeta, collectionMeta, NOT_FOUND_META, STATIC_META, PageMeta } from '../utils/seoMeta.ts';
import { COLECOES, receitasDaColecao } from '../data/colecoes.ts';
import {
  renderRecipe, renderPreMade, renderIngredient, renderList, renderGlasses, renderNotFound,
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

const titulosUsados = new Map<string, number>();

function gravar(rota: string, template: string, conteudo: string, meta: PageMeta) {
  // Nenhuma pagina repete o title de outra: nomes realmente iguais (ou cortados
  // no mesmo ponto) ganham um numero antes do sufixo.
  const n = (titulosUsados.get(meta.title) || 0) + 1;
  titulosUsados.set(meta.title, n);
  if (n > 1) meta = { ...meta, title: meta.title.replace(" — ", ` (${n}) — `) };
  const comMeta = template.replace(/<title>[^<]*<\/title>/, headHtml(meta));
  if (comMeta === template) throw new Error('template sem <title>');
  const html = comMeta.replace('<div id="root"></div>', `<div id="root">${conteudo}</div>`);
  if (html === comMeta) throw new Error('template sem <div id="root"></div>');
  // '/404' vira dist/404.html: a Vercel serve esse arquivo, com status 404,
  // para endereco sem arquivo e fora do rewrite do SPA.
  const arquivo = rota === '/404' ? join(DIST, '404.html') : join(DIST, rota === '/' ? '' : rota, 'index.html');
  mkdirSync(dirname(arquivo), { recursive: true });
  writeFileSync(arquivo, html);
}

// Paginas que existem mesmo sem o banco: cada colecao (so com titulo e
// descricao; com o banco, a lista de receitas entra logo abaixo) e o 404.html.
// Na Vercel, /colecoes/<slug> sem arquivo aqui responde 404 (ver vercel.json),
// entao as colecoes nao podem depender do Supabase responder.
function paginasSemBanco(template: string) {
  for (const c of COLECOES) {
    gravar(`/colecoes/${c.slug}`, template, renderList(c.titulo, '/receitas', [], c.descricao), collectionMeta(c));
  }
  gravar('/404', template, renderNotFound(), NOT_FOUND_META);
}

async function main() {
  const template = readFileSync(join(DIST, 'index.html'), 'utf8');
  // O app puro (sem conteudo pre-renderizado): api/pagina.ts o serve para
  // enderecos validos que ainda nao tem pagina estatica.
  writeFileSync(join(DIST, 'app-shell.html'), template);
  paginasSemBanco(template);
  titulosUsados.clear();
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
    author: (x.autor && x.autor.trim().toLowerCase() !== 'internet' ? x.autor : 'MyFirstCocktail'), imageUrl: mapImageUrl(x.imageurl),
    prepTimeMinutes: x.prep_time_minutes ?? undefined,
    difficulty: x.difficulty ?? undefined,
    ingredients: Array.isArray(x.ingredients) ? x.ingredients : [],
    instructions: Array.isArray(x.instructions) ? x.instructions : [],
  }));
  const preMade = (lista: any[], padrao: string) => lista.map(x => ({
    id: x.id, title: x.title as string, description: x.description || '',
    ingredients: x.ingredients || [], instructions: x.instructions || [],
    yield_ml: x.yield_ml || '', storage: x.storage || '', validity: x.validity || '',
    imageUrl: mapImageUrl(x.imageurl) || padrao,
  }));
  const liqueurs = preMade(l, '/img/licor-padrao.svg');
  const syrups = preMade(s, '/img/xarope-padrao.svg');
  const ingredients = i.map(x => ({
    id: String(x.id), name: x.name as string, category: x.category || '',
    description: x.description || '', imageUrl: mapImageUrl(x.imageurl),
  }));

  // Estrelas (scripts/sql/avaliacoes-receitas.sql). Sem a funcao no banco, ou
  // se ela falhar, as paginas saem sem nota: nunca inventamos avaliacao.
  const notas = new Map<string, { ratingValue: number; ratingCount: number }>();
  {
    const { data, error } = await supabase.rpc('recipe_rating_summary', { p_recipe_id: null });
    if (error) console.warn(`[prerender] avaliacoes indisponiveis: ${error.message}`);
    for (const n of (data as any[]) || []) {
      if (Number(n.total) > 0) notas.set(String(n.recipe_id), { ratingValue: Number(n.average), ratingCount: Number(n.total) });
    }
  }

  const rs = buildSlugMap(recipes, x => x.title, x => x.category);
  const ls = buildSlugMap(liqueurs, x => x.title);
  const ss = buildSlugMap(syrups, x => x.title);
  const is = buildSlugMap(ingredients, x => x.name, x => x.category);

  let total = 0;
  const pagina = (rota: string, html: string, meta: PageMeta) => { gravar(rota, template, html, meta); total++; };

  const itensReceita = recipes.map(x => ({ slug: rs.byId.get(x.id)!, title: x.title, imageUrl: x.imageUrl }));
  itensReceita.sort((a, b) => a.title.localeCompare(b.title));
  for (const x of recipes) {
    const slug = rs.byId.get(x.id)!;
    const related = relatedRecipes(x, recipes)
      .map(o => ({ slug: rs.byId.get(o.id)!, title: o.title, imageUrl: o.imageUrl }));
    const aggregateRating = notas.get(x.id);
    pagina(`/receitas/${slug}`, renderRecipe({ ...x, slug, related, rating: aggregateRating } as PreRecipe), recipeMeta({ ...x, aggregateRating }, slug));
  }
  for (const x of liqueurs) {
    const slug = ls.byId.get(String(x.id))!;
    pagina(`/licores/${slug}`, renderPreMade({ ...x, slug } as PrePreMade), preMadeMeta('licores', x, slug));
  }
  for (const x of syrups) {
    const slug = ss.byId.get(String(x.id))!;
    pagina(`/xaropes/${slug}`, renderPreMade({ ...x, slug } as PrePreMade), preMadeMeta('xaropes', x, slug));
  }
  for (const x of ingredients) {
    const slug = is.byId.get(x.id)!;
    pagina(`/ingredientes/${slug}`, renderIngredient({ slug, title: x.name, category: x.category, description: x.description, imageUrl: x.imageUrl } as PreIngredient), ingredientMeta(x, slug));
  }

  const lista = (t: string, base: string, arr: { id: any; title: string; imageUrl: string }[], m: typeof ls) =>
    renderList(t, base, arr.map(x => ({ slug: m.byId.get(String(x.id))!, title: x.title, imageUrl: x.imageUrl }))
      .sort((a, b) => a.title.localeCompare(b.title)), '');

  const listaReceitas = renderList('Receitas de Drinks', '/receitas', itensReceita,
    'Receitas de drinks e coquetéis para fazer em casa.');
  pagina('/', listaReceitas, STATIC_META['/']);
  pagina('/receitas', listaReceitas, STATIC_META['/receitas']);
  pagina('/licores', lista('Licores Artesanais', '/licores', liqueurs, ls), STATIC_META['/licores']);
  pagina('/xaropes', lista('Xaropes de Bar', '/xaropes', syrups, ss), STATIC_META['/xaropes']);
  pagina('/ingredientes', renderList('Ingredientes', '/ingredientes',
    ingredients.map(x => ({ slug: is.byId.get(x.id)!, title: x.name, imageUrl: x.imageUrl }))
      .sort((a, b) => a.title.localeCompare(b.title))), STATIC_META['/ingredientes']);
  pagina('/copos', renderGlasses(), STATIC_META['/copos']);

  for (const c of COLECOES) {
    const itens = receitasDaColecao(c, recipes, x => rs.byId.get(x.id))
      .map(x => ({ slug: rs.byId.get(x.id)!, title: x.title, imageUrl: x.imageUrl }));
    const faltando = (c.receitas || []).filter(s => !rs.bySlug.has(s));
    if (faltando.length) console.warn(`[prerender] AVISO: colecao "${c.slug}" cita receitas que nao existem: ${faltando.join(', ')}`);
    pagina(`/colecoes/${c.slug}`, renderList(c.titulo, '/receitas', itens, c.descricao), collectionMeta(c, itens));
  }

  // Na Vercel o sitemap vem de api/sitemap.ts (sempre atual); um arquivo estatico
  // em dist/ passaria na frente da rota. Fora dela (teste local), grava o arquivo.
  if (!process.env.VERCEL) {
    const arquivos = buildSitemapFiles(await collectEntries(supabase as any));
    for (const [nome, xml] of Object.entries(arquivos)) writeFileSync(join(DIST, nome), xml);
    console.log(`[prerender] sitemap: ${Object.keys(arquivos).join(', ')}`);
  }

  console.log(`[prerender] ${total} paginas geradas em ${DIST}/ (${recipes.length} receitas, ${liqueurs.length} licores, ${syrups.length} xaropes, ${ingredients.length} ingredientes)`);
}

main().catch(err => {
  console.warn(`[prerender] AVISO: pre-renderizacao ignorada, o site segue como SPA. Motivo: ${err.message}`);
});
