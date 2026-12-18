// Vercel serverless function: serve /sitemap.xml (e partes/indice) lendo o banco
// a cada pedido, com cache na borda de 1 hora. Assim o sitemap acompanha
// qualquer receita, licor, xarope ou ingrediente criado, editado ou removido,
// sem precisar de um novo deploy. Rotas em vercel.json.
//
// ATENCAO: este arquivo e AUTOSSUFICIENTE de proposito. A Vercel compila so o
// proprio arquivo da funcao; imports relativos de utils/*.ts davam
// ERR_MODULE_NOT_FOUND em producao. As secoes abaixo sao copias de
// utils/slug.ts e utils/sitemap.ts: ao mudar uma regra de slug la, mude aqui
// tambem (e o sitemap tem de bater com as URLs do site).
import { createClient } from '@supabase/supabase-js';

const SITE_URL = 'https://myfirstcocktail.com.br';

// Copia dos slugs de data/colecoes.ts (este arquivo nao pode importar de la).
// Coleção nova no site: acrescente o slug aqui tambem.
const COLECOES_SLUGS = ['natal', 'classicos', 'sem-alcool'];

// ---- copia de utils/slug.ts ----
// Slugs das URLs (/receitas/negroni). Calculados no codigo a partir do nome —
// o banco nao tem coluna `slug`. Por isso a mesma entrada precisa dar sempre o
// mesmo slug: nada de depender da ordem (aleatoria) em que a lista aparece.

/**
 * Minusculas, sem acento, e tudo que nao for letra/numero vira hifen.
 * "Gin & Tonic" -> "gin-tonic", "Acapulco´s Malibu" -> "acapulco-s-malibu",
 * "Tequila Sunrise Versão 2" -> "tequila-sunrise-versao-2".
 */
function slugify(texto: string): string {
  return (texto || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

interface SlugMap<T> {
  byId: Map<string, string>;
  bySlug: Map<string, T>;
}

/**
 * Gera um slug unico para cada item. Se dois nomes colidirem, o desempate vem
 * de um diferenciador real (categoria, depois o comeco do id) — nunca
 * "nome-2". Os itens sao processados em ordem fixa (pelo id) para o resultado
 * nao mudar quando a lista e embaralhada ou reordenada.
 */
function buildSlugMap<T extends { id: string | number }>(
  items: T[],
  getText: (item: T) => string,
  getCategory?: (item: T) => string | undefined,
): SlugMap<T> {
  const byId = new Map<string, string>();
  const bySlug = new Map<string, T>();
  const ordenados = [...items].sort((a, b) => String(a.id).localeCompare(String(b.id)));

  for (const item of ordenados) {
    const id = String(item.id);
    const curto = slugify(id).slice(0, 6) || 'x';
    const base = slugify(getText(item)) || curto;
    const categoria = getCategory ? slugify(getCategory(item) || '') : '';

    const candidatos = [base];
    if (categoria) candidatos.push(`${base}-${categoria}`);
    candidatos.push(`${base}-${curto}`);

    let slug = candidatos.find(c => !bySlug.has(c));
    if (!slug) slug = `${base}-${slugify(id)}`;

    byId.set(id, slug);
    bySlug.set(slug, item);
  }

  return { byId, bySlug };
}

// ---- copia de utils/sitemap.ts ----
// Sitemap gerado a partir do banco. Usado por:
//  - api/sitemap.ts (producao): le o banco a cada pedido, com cache de 1 hora,
//    entao receita/licor/xarope/ingrediente novo, editado ou removido aparece
//    sozinho, sem novo deploy;
//  - scripts/prerender.ts: grava dist/sitemap.xml no build (teste local e
//    plano B).

interface SitemapEntry {
  loc: string;
  lastmod?: string; // ISO 8601
}

const MAX_URLS_PER_SITEMAP = 50000;

const esc = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

// Cliente do Supabase com o minimo que usamos (evita importar o tipo aqui).
type Cliente = { from: (t: string) => { select: (c: string) => PromiseLike<{ data: any[] | null; error: { message: string } | null }> } };

async function ler(supabase: Cliente, tabela: string): Promise<any[]> {
  const { data, error } = await supabase.from(tabela).select('*');
  if (error) throw new Error(`${tabela}: ${error.message}`);
  return data || [];
}

const dia = (v?: string | null) => {
  const d = v ? new Date(v) : null;
  return d && !isNaN(d.getTime()) ? d.toISOString() : undefined;
};

/**
 * Todas as URLs publicas: home, listas, cada receita, licor, xarope e
 * ingrediente. Nao entram login, conta nem telas de admin (nao tem URL propria).
 * Copos: so a pagina /copos, porque cada copo nao tem URL propria.
 * Os slugs saem do mesmo utils/slug.ts do site, com as mesmas regras de
 * desempate, entao batem com as URLs reais.
 */
async function collectEntries(supabase: Cliente): Promise<SitemapEntry[]> {
  const [r, l, s, i, g] = await Promise.all([
    ler(supabase, 'recipes'), ler(supabase, 'liqueurs'), ler(supabase, 'syrups'),
    ler(supabase, 'ingredients'), ler(supabase, 'glasses'),
  ]);

  const maisRecente = (lista: any[]) =>
    lista.map(x => dia(x.updated_at || x.created_at)).filter(Boolean).sort().pop();

  const receitas = r.map(x => ({ id: String(x.id), title: x.title as string, category: (x.category || 'Popular') as string, raw: x }));
  const licores = l.map(x => ({ id: String(x.id), title: x.title as string, raw: x }));
  const xaropes = s.map(x => ({ id: String(x.id), title: x.title as string, raw: x }));
  const ingredientes = i.map(x => ({ id: String(x.id), name: x.name as string, category: (x.category || '') as string, raw: x }));

  const rs = buildSlugMap(receitas, x => x.title, x => x.category);
  const ls = buildSlugMap(licores, x => x.title);
  const ss = buildSlugMap(xaropes, x => x.title);
  const is = buildSlugMap(ingredientes, x => x.name, x => x.category);

  const lm = (x: any) => dia(x.updated_at || x.created_at);
  const e: SitemapEntry[] = [
    { loc: `${SITE_URL}/`, lastmod: maisRecente(r) },
    { loc: `${SITE_URL}/receitas`, lastmod: maisRecente(r) },
    { loc: `${SITE_URL}/licores`, lastmod: maisRecente(l) },
    { loc: `${SITE_URL}/xaropes`, lastmod: maisRecente(s) },
    { loc: `${SITE_URL}/ingredientes`, lastmod: maisRecente(i) },
    { loc: `${SITE_URL}/copos`, lastmod: maisRecente(g) },
  ];
  for (const slug of COLECOES_SLUGS) e.push({ loc: `${SITE_URL}/colecoes/${slug}`, lastmod: maisRecente(r) });
  for (const x of receitas) e.push({ loc: `${SITE_URL}/receitas/${rs.byId.get(x.id)}`, lastmod: lm(x.raw) });
  for (const x of licores) e.push({ loc: `${SITE_URL}/licores/${ls.byId.get(x.id)}`, lastmod: lm(x.raw) });
  for (const x of xaropes) e.push({ loc: `${SITE_URL}/xaropes/${ss.byId.get(x.id)}`, lastmod: lm(x.raw) });
  for (const x of ingredientes) e.push({ loc: `${SITE_URL}/ingredientes/${is.byId.get(x.id)}`, lastmod: lm(x.raw) });
  return e;
}

function urlsetXml(entries: SitemapEntry[]): string {
  const urls = entries
    .map(e => `  <url><loc>${esc(e.loc)}</loc>${e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ''}</url>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

/**
 * Devolve os arquivos do sitemap. Ate 50 mil URLs: so `sitemap.xml`. Acima
 * disso: `sitemap.xml` vira o indice (tambem acessivel como sitemap_index.xml)
 * apontando para sitemap-1.xml, sitemap-2.xml...
 */
function buildSitemapFiles(entries: SitemapEntry[], max = MAX_URLS_PER_SITEMAP): Record<string, string> {
  if (entries.length <= max) return { 'sitemap.xml': urlsetXml(entries) };

  const files: Record<string, string> = {};
  const partes: string[] = [];
  for (let i = 0; i * max < entries.length; i++) {
    const nome = `sitemap-${i + 1}.xml`;
    const parte = entries.slice(i * max, (i + 1) * max);
    files[nome] = urlsetXml(parte);
    const lastmod = parte.map(p => p.lastmod).filter(Boolean).sort().pop();
    partes.push(`  <sitemap><loc>${SITE_URL}/${nome}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</sitemap>`);
  }
  const indice = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${partes.join('\n')}\n</sitemapindex>\n`;
  files['sitemap.xml'] = indice;
  files['sitemap_index.xml'] = indice;
  return files;
}

// ---- funcao ----

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://vztlsfppfesdqhjzdfpj.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_ANON_KEY || 'sb_publishable_EzW-ynXhs_1XWBTiL0osCw_n2Zs4nm_';

export default async function handler(req: any, res: any) {
  try {
    const arquivo = typeof req.query?.file === 'string' ? req.query.file : 'sitemap.xml';
    const entries = await collectEntries(createClient(SUPABASE_URL, SUPABASE_KEY) as any);
    const xml = buildSitemapFiles(entries)[arquivo];
    if (!xml) {
      res.status(404).send('Not found');
      return;
    }
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    res.status(200).send(xml);
  } catch (err) {
    res.status(500).send('Erro ao gerar o sitemap');
  }
}
