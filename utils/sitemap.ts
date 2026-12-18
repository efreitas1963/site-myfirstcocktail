// Sitemap gerado a partir do banco. Usado por:
//  - api/sitemap.ts (producao): le o banco a cada pedido, com cache de 1 hora,
//    entao receita/licor/xarope/ingrediente novo, editado ou removido aparece
//    sozinho, sem novo deploy;
//  - scripts/prerender.ts: grava dist/sitemap.xml no build (teste local e
//    plano B).
import { buildSlugMap } from './slug.ts';
import { SITE_URL } from './seoMeta.ts';
import { COLECOES } from '../data/colecoes.ts';

export interface SitemapEntry {
  loc: string;
  lastmod?: string; // ISO 8601
}

export const MAX_URLS_PER_SITEMAP = 50000;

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
export async function collectEntries(supabase: Cliente): Promise<SitemapEntry[]> {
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
  for (const c of COLECOES) e.push({ loc: `${SITE_URL}/colecoes/${c.slug}`, lastmod: maisRecente(r) });
  for (const x of receitas) e.push({ loc: `${SITE_URL}/receitas/${rs.byId.get(x.id)}`, lastmod: lm(x.raw) });
  for (const x of licores) e.push({ loc: `${SITE_URL}/licores/${ls.byId.get(x.id)}`, lastmod: lm(x.raw) });
  for (const x of xaropes) e.push({ loc: `${SITE_URL}/xaropes/${ss.byId.get(x.id)}`, lastmod: lm(x.raw) });
  for (const x of ingredientes) e.push({ loc: `${SITE_URL}/ingredientes/${is.byId.get(x.id)}`, lastmod: lm(x.raw) });
  return e;
}

export function urlsetXml(entries: SitemapEntry[]): string {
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
export function buildSitemapFiles(entries: SitemapEntry[], max = MAX_URLS_PER_SITEMAP): Record<string, string> {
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
