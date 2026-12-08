// Vercel serverless function: importacao de receitas via Firecrawl.
//
// A chave do Firecrawl (FIRECRAWL_API_KEY, SEM prefixo VITE_) vive so aqui, no
// servidor. Antes ela era lida no navegador e ia parar no bundle publico, onde
// qualquer pessoa podia extrai-la e gastar os creditos.
//
// POST /api/extract-recipe  (Authorization: Bearer <token do Supabase Auth>)
//   { "action": "extract", "url": "https://..." }  -> receita estruturada
//   { "action": "search", "query": "negroni", "limit": 5 } -> resultados da busca
//
// So o admin logado pode usar: o token e validado no servidor e o e-mail tem
// de ser o da conta administradora.
//
// ATENCAO: este arquivo e AUTOSSUFICIENTE de proposito. A Vercel compila so o
// proprio arquivo da funcao; imports relativos de utils/*.ts dao
// ERR_MODULE_NOT_FOUND em producao (ver api/sitemap.ts).
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://vztlsfppfesdqhjzdfpj.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_ANON_KEY || 'sb_publishable_EzW-ynXhs_1XWBTiL0osCw_n2Zs4nm_';
// Mesmo e-mail de services/authService.ts (EMAIL_ADMIN). Mude nos dois.
const EMAIL_ADMIN = 'efreitas1963@gmail.com';

const FIRECRAWL_API = 'https://api.firecrawl.dev/v2';

// ---- copia do schema/prompt de services/firecrawlService.ts (antes do front) ----
const RECIPE_SCHEMA = {
  type: 'object',
  properties: {
    // O titulo NAO e traduzido: nome de drink e nome proprio.
    title: { type: 'string', description: 'The cocktail/drink recipe name EXACTLY as written on the source page, in its original language. Never translate it: drink names are proper names (e.g. keep "Sugar Cookie Cocktail", "Moscow Mule", "Dark \'n\' Stormy" as-is). Only strip site boilerplate around it, such as a trailing "Recipe" or the site name.' },
    ingredients: {
      type: 'array',
      description: 'Each real ingredient with its amount and name from the recipe\'s own ingredient list — never substitutions, equipment, or marketing/navigation text. Do not include the garnish here, it goes in the separate "garnish" field. Never include plain ice ("ice", "gelo", "crushed ice", "ice cubes") as an ingredient, even if the ingredient list mentions it — it is assumed and may still be described in the instructions. Translate the ingredient name to Brazilian Portuguese unless it is a brand/product name.',
      items: {
        type: 'object',
        properties: {
          amount: { type: 'string', description: 'Quantity and unit exactly as written (e.g. "60 ml", "2 oz", "1/2", "6"), or empty string if the ingredient just tops up the drink with no fixed amount' },
          name: { type: 'string', description: 'Ingredient name only, without the amount, in Brazilian Portuguese (keep brand/product names as-is)' },
        },
        required: ['name'],
      },
    },
    instructions: {
      type: 'array',
      description: 'Each real preparation step in order, translated into natural, fluent Brazilian Portuguese, as plain text. No navigation/marketing/ad/comment text, no step numbers or bullet markers.',
      items: { type: 'string' },
    },
    garnish: { type: 'string', description: "The drink's garnish/decoration, in Brazilian Portuguese, as just the item (e.g. \"Fatia de laranja\"), empty string if there is none" },
    method: { type: 'string', enum: ['Batido', 'Mexido', 'Montado'], description: 'Batido = shaken in a cocktail shaker; Mexido = stirred with a bar spoon; Montado = built/poured directly, no shaking or stirring' },
    isAlcoholic: { type: 'boolean', description: 'true if any ingredient contains alcohol (spirits, liqueurs, wine, beer, bitters with alcohol, etc), false if the recipe is entirely non-alcoholic (mocktail)' },
    imageUrl: { type: 'string', description: 'URL of the main photo of the finished drink, empty string if none found' },
    // Tempo e dificuldade so valem se a PAGINA os informa (senao o LLM chuta).
    prepTimeMinutes: { type: 'integer', description: 'Time to make the drink, in minutes, ONLY if the page explicitly states it (prep time, or total time if that is the only one given). Convert hours to minutes. Use 0 if the page does not state any time. Never guess or estimate.' },
    difficulty: { type: 'string', enum: ['Fácil', 'Média', 'Difícil', ''], description: 'Difficulty level ONLY if the page explicitly states one (e.g. "Easy"/"Beginner"/"Simple"/"Fácil" = Fácil; "Medium"/"Intermediate"/"Média" = Média; "Hard"/"Advanced"/"Difícil" = Difícil). Use an empty string if the page does not state a difficulty. Never infer it from the number of ingredients or steps.' },
  },
  required: ['title', 'ingredients', 'instructions'],
};

const RECIPE_PROMPT =
  'Extract this cocktail/drink recipe\'s structured data. Output the ingredient names, instructions ' +
  'and garnish in natural, fluent Brazilian Portuguese — translate from the source language if it is ' +
  'not already Portuguese, but keep brand/product names (e.g. "Smirnoff", "Rivi Gin", ' +
  '"Angostura Bitters") as-is rather than translating them. The title is the one exception: keep it ' +
  'EXACTLY as written on the page, in its original language, because a drink name is a proper name. ' +
  'Ignore navigation, ads, discounts, related products, comments, equipment lists, and any other ' +
  'content that is not the recipe itself.';

/** Aceita so minutos inteiros plausiveis (1–240); 0, vazio ou lixo viram undefined. */
function sanitizePrepTime(value: unknown): number | undefined {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n >= 1 && n <= 240 ? n : undefined;
}

// Barra enderecos internos/locais. O fetch sai dos servidores do Firecrawl, nao
// daqui, mas nao ha por que aceitar esses alvos.
function isPublicHttpUrl(raw: string): boolean {
  if (raw.length > 2048) return false;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
  if (u.username || u.password) return false;

  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  if (!host.includes('.') && !host.includes(':')) return false; // "localhost", nomes de rede interna
  if (host.includes(':') || host.startsWith('[')) return false; // IPv6 literal
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') ||
      host.endsWith('.internal') || host.endsWith('.lan') || host.endsWith('.home.arpa')) return false;

  const ip = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ip) {
    const [a, b] = [Number(ip[1]), Number(ip[2])];
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 169 && b === 254) return false; // link-local / metadata
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 100 && b >= 64 && b <= 127) return false; // CGNAT
  } else if (/^\d+$/.test(host.replace(/\./g, '')) || /^0x/i.test(host)) {
    return false; // IPs em formato decimal/hex
  }
  return true;
}

async function firecrawl(path: string, body: unknown, apiKey: string): Promise<any> {
  const response = await fetch(`${FIRECRAWL_API}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify(body),
  });
  const payload: any = await response.json().catch(() => ({}));
  if (!response.ok || payload?.success === false) {
    // Nunca devolve o corpo bruto nem cabecalhos: so uma mensagem curta.
    throw new Error(payload?.error || `Firecrawl respondeu ${response.status}`);
  }
  return payload;
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Metodo nao permitido' });
    return;
  }

  const apiKey = process.env.FIRECRAWL_API_KEY;
  if (!apiKey) {
    res.status(503).json({ error: 'Firecrawl nao configurado no servidor.' });
    return;
  }

  // --- So o admin logado ---
  const authHeader = String(req.headers?.authorization || '');
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: 'Faca login como administrador.' });
    return;
  }
  const { data: userData, error: authError } = await createClient(SUPABASE_URL, SUPABASE_KEY).auth.getUser(token);
  if (authError || !userData?.user) {
    res.status(401).json({ error: 'Sessao invalida ou expirada. Entre novamente.' });
    return;
  }
  if (userData.user.email?.toLowerCase() !== EMAIL_ADMIN) {
    res.status(403).json({ error: 'Acesso restrito ao administrador.' });
    return;
  }

  const body = typeof req.body === 'string' ? safeJson(req.body) : req.body || {};

  try {
    if (body.action === 'search') {
      const query = typeof body.query === 'string' ? body.query.trim() : '';
      if (!query || query.length > 200) {
        res.status(400).json({ error: 'Busca invalida.' });
        return;
      }
      const limit = Math.min(Math.max(Math.trunc(Number(body.limit)) || 5, 1), 10);
      const payload = await firecrawl('/search', { query: `${query} cocktail recipe`, limit }, apiKey);
      const results = Array.isArray(payload.data) ? payload.data : payload.data?.web || [];
      res.status(200).json({ results });
      return;
    }

    if (body.action === 'extract') {
      const url = typeof body.url === 'string' ? body.url.trim() : '';
      if (!isPublicHttpUrl(url)) {
        res.status(400).json({ error: 'URL invalida: use um endereco http:// ou https:// publico.' });
        return;
      }

      // waitFor: sites com conteudo carregado por JavaScript (ex.: lojas VTEX)
      // chegam vazios sem a espera, e o LLM inventaria a receita do zero.
      const payload = await firecrawl('/scrape', {
        url,
        formats: [{ type: 'json', schema: RECIPE_SCHEMA, prompt: RECIPE_PROMPT }],
        waitFor: 5000,
        timeout: 45000,
      }, apiKey);

      const data = payload.data?.json;
      if (!data || !data.title || !Array.isArray(data.ingredients) || data.ingredients.length === 0) {
        res.status(422).json({ error: 'Não consegui identificar uma receita nessa página.' });
        return;
      }

      res.status(200).json({
        title: data.title,
        ingredients: data.ingredients,
        instructions: Array.isArray(data.instructions) ? data.instructions : [],
        garnish: data.garnish || '',
        method: ['Batido', 'Mexido', 'Montado'].includes(data.method) ? data.method : undefined,
        isAlcoholic: typeof data.isAlcoholic === 'boolean' ? data.isAlcoholic : undefined,
        imageUrl: data.imageUrl || payload.data?.metadata?.ogImage || undefined,
        prepTimeMinutes: sanitizePrepTime(data.prepTimeMinutes),
        difficulty: ['Fácil', 'Média', 'Difícil'].find(d => d === data.difficulty),
      });
      return;
    }

    res.status(400).json({ error: 'Acao desconhecida.' });
  } catch (error: any) {
    res.status(502).json({ error: error?.message || 'Falha ao consultar o Firecrawl.' });
  }
}

function safeJson(text: string): any {
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}
