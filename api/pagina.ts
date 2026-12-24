// Vercel serverless function: decide se um endereco existe e devolve o status
// HTTP certo. Entra em acao so quando NAO ha arquivo estatico para a URL
// (as paginas pre-renderizadas, como /receitas/negroni, sao servidas antes, sem
// passar por aqui). Rota em vercel.json (ultimo rewrite). /colecoes/* nao
// passa por aqui: as colecoes sao fixas no codigo e sempre tem arquivo
// estatico; colecao inexistente cai no dist/404.html.
//
//  - Endereco valido (ex.: receita criada depois do ultimo deploy, /busca,
//    /receitas/categoria/classico): 200 com o app (app-shell.html).
//  - Endereco que nao existe (rota desconhecida ou slug que nao esta no banco):
//    404 com uma pagina amigavel de "nao encontrado".
//  - Se o banco nao responder: 200 com o app, como era antes (melhor do que
//    dar 404 numa receita que existe).
//
// ATENCAO: este arquivo e AUTOSSUFICIENTE de proposito (a Vercel compila so o
// proprio arquivo da funcao; imports de utils/*.ts davam ERR_MODULE_NOT_FOUND).
// As copias abaixo vem de utils/slug.ts e utils/routes.ts: ao mudar uma regra
// de slug ou de rota la, mude aqui tambem.
import { createClient } from '@supabase/supabase-js';

// ---- copia de utils/slug.ts ----
function slugify(texto: string): string {
  return (texto || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Mesmo algoritmo de buildSlugMap (utils/slug.ts), devolvendo so os slugs. */
function slugsDe<T extends { id: string | number }>(
  items: T[],
  getText: (item: T) => string,
  getCategory?: (item: T) => string | undefined,
): Set<string> {
  const usados = new Set<string>();
  const ordenados = [...items].sort((a, b) => String(a.id).localeCompare(String(b.id)));
  for (const item of ordenados) {
    const id = String(item.id);
    const curto = slugify(id).slice(0, 6) || 'x';
    const base = slugify(getText(item)) || curto;
    const categoria = getCategory ? slugify(getCategory(item) || '') : '';
    const candidatos = [base];
    if (categoria) candidatos.push(`${base}-${categoria}`);
    candidatos.push(`${base}-${curto}`);
    usados.add(candidatos.find(c => !usados.has(c)) || `${base}-${slugify(id)}`);
  }
  return usados;
}

// ---- copia de constants.ts (CATEGORIES, sem 'Todos') ----
const CATEGORIAS = new Set(['Alcoólico', 'Sem Álcool', 'Clássico', 'Popular', 'Shot'].map(slugify));

// ---- regras de rota (espelho de utils/routes.ts: parseRoute) ----

type Detalhe = { tabela: 'recipes' | 'liqueurs' | 'syrups' | 'ingredients'; slug: string };
type Rota = { tipo: 'ok' } | { tipo: 'detalhe'; detalhe: Detalhe } | { tipo: 'inexistente' };

const TABELA: Record<string, Detalhe['tabela']> = {
  receitas: 'recipes', licores: 'liqueurs', xaropes: 'syrups', ingredientes: 'ingredients',
};

export function classificar(pathname: string): Rota {
  const segs = pathname.split('/').filter(Boolean).map(s => {
    try { return decodeURIComponent(s); } catch { return s; }
  });
  const [a, b, c] = segs;
  if (segs.length === 0) return { tipo: 'ok' };

  if (a in TABELA) {
    if (segs.length === 1) return { tipo: 'ok' };
    if (a === 'receitas' && b === 'categoria' && segs.length === 3) {
      return CATEGORIAS.has(c) ? { tipo: 'ok' } : { tipo: 'inexistente' };
    }
    if (segs.length === 2) return { tipo: 'detalhe', detalhe: { tabela: TABELA[a], slug: b } };
    return { tipo: 'inexistente' };
  }
  if ((a === 'copos' || a === 'busca') && segs.length === 1) return { tipo: 'ok' };
  return { tipo: 'inexistente' };
}

// ---- consulta ao banco ----

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://vztlsfppfesdqhjzdfpj.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_ANON_KEY || 'sb_publishable_EzW-ynXhs_1XWBTiL0osCw_n2Zs4nm_';

/** true/false; lanca erro se o banco nao responder. */
async function existe({ tabela, slug }: Detalhe): Promise<boolean> {
  const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
  // So as colunas que formam o slug. Mesmos valores padrao do app.
  const colunas = tabela === 'ingredients' ? 'id,name,category' : tabela === 'recipes' ? 'id,title,category' : 'id,title';
  const { data, error } = await supabase.from(tabela).select(colunas);
  if (error) throw new Error(`${tabela}: ${error.message}`);
  const lista = (data || []) as any[];
  if (tabela === 'recipes') return slugsDe(lista, x => x.title, x => x.category || 'Popular').has(slug);
  if (tabela === 'ingredients') return slugsDe(lista, x => x.name, x => x.category || '').has(slug);
  return slugsDe(lista, x => x.title).has(slug);
}

// ---- paginas ----

/** Pagina "nao encontrado" (independe do banco e do app). */
export function paginaNaoEncontrada(): string {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta name="robots" content="noindex" />
<meta name="theme-color" content="#581c87" />
<title>Página não encontrada — MyFirstCocktail</title>
<link rel="icon" type="image/png" href="/img/logo.png" />
<style>
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;display:flex;flex-direction:column;font-family:Inter,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#faf5ff;color:#292524}
  header{background:#581c87;padding:14px 20px}
  header a{color:#fff;text-decoration:none;font-weight:700;font-size:18px;display:inline-flex;align-items:center;gap:10px}
  header img{width:32px;height:32px}
  main{flex:1;display:flex;align-items:center;justify-content:center;padding:40px 20px}
  .card{background:#fff;border:1px solid #e9d5ff;border-radius:24px;padding:40px 28px;max-width:480px;width:100%;text-align:center;box-shadow:0 10px 30px rgba(88,28,135,.08)}
  .emoji{font-size:56px;line-height:1}
  .codigo{display:inline-block;margin-top:16px;background:#f3e8ff;color:#7e22ce;font-weight:700;font-size:13px;padding:4px 12px;border-radius:999px}
  h1{font-family:Fraunces,Georgia,serif;font-size:28px;margin:14px 0 8px;color:#3b0764}
  p{color:#57534e;line-height:1.5;margin:0 0 24px}
  .botoes{display:flex;flex-wrap:wrap;gap:10px;justify-content:center}
  .botoes a{padding:12px 20px;border-radius:14px;border:2px solid transparent;font-weight:700;text-decoration:none;font-size:15px}
  .principal{background:#9333ea;color:#fff}
  .principal:hover{background:#7e22ce}
  .botoes .secundario{background:#fff;color:#7e22ce;border-color:#e9d5ff}
  .botoes .secundario:hover{background:#faf5ff}
</style>
</head>
<body>
<header><a href="/"><img src="/img/logo.png" alt="" />MyFirstCocktail</a></header>
<main>
  <div class="card">
    <div class="emoji">🍸</div>
    <span class="codigo">Erro 404</span>
    <h1>Página não encontrada</h1>
    <p>Esse drink saiu do cardápio, ou o endereço foi digitado errado. Que tal escolher outro?</p>
    <div class="botoes">
      <a class="principal" href="/">Ver todas as receitas</a>
      <a class="secundario" href="/busca">Buscar um drink</a>
    </div>
  </div>
</main>
</body>
</html>
`;
}

/** O app (index.html sem conteudo pre-renderizado), buscado no proprio deploy. */
async function appShell(req: any): Promise<string | null> {
  const host = req.headers?.['x-forwarded-host'] || req.headers?.host;
  if (!host) return null;
  const proto = req.headers?.['x-forwarded-proto'] || (String(host).startsWith('localhost') ? 'http' : 'https');
  const headers: Record<string, string> = {};
  // Previews protegidos da Vercel: repassa o login de quem esta vendo e, se
  // existir, o segredo de bypass de automacao.
  if (req.headers?.cookie) headers.cookie = req.headers.cookie;
  if (process.env.VERCEL_AUTOMATION_BYPASS_SECRET) headers['x-vercel-protection-bypass'] = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  for (const arquivo of ['/app-shell.html', '/index.html']) {
    try {
      const r = await fetch(`${proto}://${host}${arquivo}`, { headers });
      if (r.ok) return await r.text();
    } catch { /* tenta o proximo */ }
  }
  return null;
}

export default async function handler(req: any, res: any) {
  const caminho = typeof req.query?.path === 'string' ? req.query.path : '/';
  const rota = classificar(caminho);

  let ok = rota.tipo === 'ok';
  if (rota.tipo === 'detalhe') {
    try {
      ok = await existe(rota.detalhe);
    } catch (err: any) {
      console.warn(`[pagina] banco sem resposta, servindo o app: ${err?.message}`);
      ok = true;
    }
  }

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  if (!ok) {
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600');
    res.status(404).send(paginaNaoEncontrada());
    return;
  }

  const html = await appShell(req);
  if (!html) {
    // Sem o app nao da para mostrar a pagina; manda para a home.
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Location', '/');
    res.status(302).send('');
    return;
  }
  res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=600');
  res.status(200).send(html);
}
