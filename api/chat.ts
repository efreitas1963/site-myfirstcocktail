// Vercel serverless function: chatbot do site ("o que eu faco com o que tenho em casa?").
//
// POST /api/chat
//   { "message": "tenho vodka e limao", "history": [{ "role": "user"|"model", "text": "..." }], "lang": "pt" }
// Resposta 200:
//   { "reply": "texto curto", "recipeIds": ["12", "40"] }   -> resposta da IA
//   { "fallback": true, "reason": "..." }                    -> o site usa o plano B
//                                                               (busca simples, sem IA)
//
// A IA e o Google Gemini no PLANO GRATIS. A chave (GEMINI_API_KEY, sem prefixo
// VITE_) vive so aqui, no servidor; nunca vai para o navegador. Sem chave, com a
// cota do dia esgotada ou com qualquer erro, a funcao responde `fallback: true`
// e o chatbot continua funcionando pela busca por ingredientes do proprio site.
//
// A IA so pode indicar receitas que existem no banco: a lista (id, nome,
// ingredientes) vai junto no pedido e os ids devolvidos sao conferidos aqui.
//
// ATENCAO: este arquivo e AUTOSSUFICIENTE de proposito. A Vercel compila so o
// proprio arquivo da funcao; imports relativos de utils/*.ts dao
// ERR_MODULE_NOT_FOUND em producao (ver api/sitemap.ts).
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://vztlsfppfesdqhjzdfpj.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_ANON_KEY || 'sb_publishable_EzW-ynXhs_1XWBTiL0osCw_n2Zs4nm_';

const GEMINI_API = 'https://generativelanguage.googleapis.com/v1beta/models';
// Todos com plano gratis (ai.google.dev/pricing, dez/2026). Cada modelo tem a
// sua propria cota gratis: se um esgotar (429) ou sair do ar (404), tenta o
// proximo. GEMINI_MODEL (opcional, na Vercel) entra na frente da lista.
const MODELOS_PADRAO = ['gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.8-flash'];

// Modelo que respondeu 429 (cota gratis esgotada) fica de lado por 1 minuto.
const pausadoAte = new Map<string, number>();

const MAX_MENSAGEM = 500;
const MAX_HISTORICO = 8;
const MAX_RECEITAS_RESPOSTA = 6;

const IDIOMAS: Record<string, string> = {
  pt: 'português do Brasil',
  en: 'English',
  es: 'español',
  fr: 'français',
  de: 'Deutsch',
};

// ---- Limite por visitante (por instancia da funcao; protege a cota gratis) ----
const JANELA_MS = 10 * 60 * 1000;
const MAX_POR_JANELA = 20;
const pedidosPorIp = new Map<string, number[]>();

function passouDoLimite(ip: string): boolean {
  const agora = Date.now();
  const recentes = (pedidosPorIp.get(ip) || []).filter(t => agora - t < JANELA_MS);
  recentes.push(agora);
  pedidosPorIp.set(ip, recentes);
  if (pedidosPorIp.size > 5000) pedidosPorIp.clear(); // nao deixa a memoria crescer
  return recentes.length > MAX_POR_JANELA;
}

// ---- Catalogo de receitas (cache de 10 minutos por instancia) ----
interface ReceitaResumo {
  id: string;
  title: string;
  ingredients: string[];
  category: string;
}

let cacheCatalogo: { em: number; receitas: ReceitaResumo[] } | null = null;

async function carregarCatalogo(): Promise<ReceitaResumo[]> {
  if (cacheCatalogo && Date.now() - cacheCatalogo.em < 10 * 60 * 1000) return cacheCatalogo.receitas;
  const { data, error } = await createClient(SUPABASE_URL, SUPABASE_KEY)
    .from('recipes')
    .select('id, title, ingredients, category');
  if (error) throw error;
  const receitas: ReceitaResumo[] = (data || []).map((r: any) => ({
    id: String(r.id),
    title: String(r.title || '').trim(),
    ingredients: (Array.isArray(r.ingredients) ? r.ingredients : [])
      .map((i: any) => String(i?.name || '').trim())
      .filter(Boolean),
    category: String(r.category || ''),
  })).filter(r => r.title);
  cacheCatalogo = { em: Date.now(), receitas };
  return receitas;
}

function montarInstrucoes(receitas: ReceitaResumo[], idioma: string): string {
  const linhas = receitas
    .map(r => `${r.id} | ${r.title} | ${r.ingredients.join(', ')} | ${r.category}`)
    .join('\n');
  return `Você é o assistente de drinks do site MyFirstCocktail.
Sua função: ajudar o visitante a descobrir drinks que ele consegue fazer com os ingredientes que tem em casa.

Regras:
- Indique SOMENTE receitas do catálogo abaixo, pelo id. Nunca invente receitas nem cite drinks que não estão no catálogo.
- Sempre que alguma receita do catálogo usar pelo menos um dos ingredientes citados, indique-a: é melhor sugerir uma receita em que falta um ingrediente do que não sugerir nada. Diga qual ingrediente falta.
- Considere variações do mesmo ingrediente (ex.: "xarope de morango" combina com "morango" ou "xarope de morango caseiro"; "limão" combina com "suco de limão").
- Prefira as receitas em que o visitante já tem mais ingredientes.
- Indique no máximo ${MAX_RECEITAS_RESPOSTA} receitas. Só se nenhuma receita usar nenhum dos ingredientes, diga isso com gentileza e sugira o que comprar.
- Nunca diga para o visitante "criar" ou "inventar" um drink: indique as receitas do catálogo.
- Responda sempre em ${idioma}, de forma curta e simpática (no máximo 4 frases). Texto simples, sem markdown.
- Não escreva o modo de preparo: o visitante verá a receita completa ao clicar nela.
- Fale apenas de drinks, coquetéis e ingredientes. Para outros assuntos, diga educadamente que só ajuda com drinks.
- Incentive o consumo responsável. Se o visitante disser que é menor de 18 anos, indique apenas receitas da categoria "Sem Álcool".
- Devolva os ids das receitas indicadas em "recipeIds", na ordem em que aparecem no texto.

Catálogo (id | nome | ingredientes | categoria):
${linhas}`;
}

// ---- Gemini ----
class ErroGemini extends Error {
  constructor(public status: number, mensagem: string) {
    super(mensagem);
  }
}

async function perguntarGemini(
  modelo: string,
  apiKey: string,
  instrucoes: string,
  conversa: Array<{ role: 'user' | 'model'; text: string }>,
): Promise<{ reply: string; recipeIds: string[] }> {
  const controle = new AbortController();
  const timer = setTimeout(() => controle.abort(), 12000);
  try {
    const resposta = await fetch(`${GEMINI_API}/${encodeURIComponent(modelo)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      signal: controle.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: instrucoes }] },
        contents: conversa.map(m => ({ role: m.role, parts: [{ text: m.text }] })),
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              reply: { type: 'STRING' },
              recipeIds: { type: 'ARRAY', items: { type: 'STRING' } },
            },
            required: ['reply', 'recipeIds'],
          },
          maxOutputTokens: 4096,
        },
      }),
    });
    const payload: any = await resposta.json().catch(() => ({}));
    if (!resposta.ok) {
      // Nunca repassa o corpo bruto do Google para o navegador.
      throw new ErroGemini(resposta.status, payload?.error?.status || `HTTP ${resposta.status}`);
    }
    const partes: any[] = payload?.candidates?.[0]?.content?.parts || [];
    const texto = partes.filter(p => !p?.thought && typeof p?.text === 'string').map(p => p.text).join('');
    const json = JSON.parse(texto);
    const reply = typeof json?.reply === 'string' ? json.reply.trim() : '';
    if (!reply) throw new ErroGemini(502, 'resposta vazia');
    const recipeIds = Array.isArray(json?.recipeIds) ? json.recipeIds.map((x: any) => String(x)) : [];
    return { reply, recipeIds };
  } finally {
    clearTimeout(timer);
  }
}

function safeJson(texto: string): any {
  try {
    return JSON.parse(texto);
  } catch {
    return {};
  }
}

function limparConversa(historico: unknown, mensagem: string) {
  const itens = Array.isArray(historico) ? historico : [];
  const conversa: Array<{ role: 'user' | 'model'; text: string }> = itens
    .filter((m: any) => (m?.role === 'user' || m?.role === 'model') && typeof m?.text === 'string' && m.text.trim())
    .slice(-MAX_HISTORICO)
    .map((m: any) => ({ role: m.role, text: String(m.text).slice(0, 1000) }));
  // O Gemini exige que a conversa comece pelo visitante.
  while (conversa.length && conversa[0].role !== 'user') conversa.shift();
  conversa.push({ role: 'user', text: mensagem });
  return conversa;
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Metodo nao permitido' });
    return;
  }

  const body = typeof req.body === 'string' ? safeJson(req.body) : req.body || {};
  const mensagem = typeof body.message === 'string' ? body.message.trim() : '';
  if (!mensagem || mensagem.length > MAX_MENSAGEM) {
    res.status(400).json({ error: 'Mensagem invalida.' });
    return;
  }

  const ip = String(req.headers?.['x-forwarded-for'] || '').split(',')[0].trim() || 'desconhecido';
  if (passouDoLimite(ip)) {
    res.status(200).json({ fallback: true, reason: 'limite' });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.status(200).json({ fallback: true, reason: 'sem-chave' });
    return;
  }

  let receitas: ReceitaResumo[];
  try {
    receitas = await carregarCatalogo();
  } catch (e) {
    console.error('[chat] erro ao ler receitas:', (e as Error)?.message);
    res.status(200).json({ fallback: true, reason: 'banco' });
    return;
  }
  if (receitas.length === 0) {
    res.status(200).json({ fallback: true, reason: 'sem-receitas' });
    return;
  }

  const idioma = IDIOMAS[String(body.lang || '').slice(0, 2).toLowerCase()] || IDIOMAS.pt;
  const instrucoes = montarInstrucoes(receitas, idioma);
  const conversa = limparConversa(body.history, mensagem);
  const idsValidos = new Set(receitas.map(r => r.id));

  const modelos = [process.env.GEMINI_MODEL, ...MODELOS_PADRAO].filter(
    (m, i, lista): m is string => !!m && lista.indexOf(m) === i,
  );

  // Nao deixa o visitante esperando demais: passou de 20 s, vai para o plano B.
  const inicio = Date.now();
  for (const modelo of modelos) {
    if (Date.now() - inicio > 20000) break;
    if ((pausadoAte.get(modelo) || 0) > Date.now()) continue;
    try {
      const { reply, recipeIds } = await perguntarGemini(modelo, apiKey, instrucoes, conversa);
      const ids = recipeIds.filter((id, i) => idsValidos.has(id) && recipeIds.indexOf(id) === i).slice(0, MAX_RECEITAS_RESPOSTA);
      console.log(`[chat] ${modelo} respondeu com ${ids.length} receita(s)`);
      res.status(200).json({ reply, recipeIds: ids });
      return;
    } catch (e) {
      const status = e instanceof ErroGemini ? e.status : 0;
      console.error(`[chat] ${modelo} falhou:`, status, (e as Error)?.message);
      // 429 = cota gratis esgotada; 503 = Google sobrecarregado.
      if (status === 429 || status === 503) pausadoAte.set(modelo, Date.now() + 60 * 1000);
      // Sem permissao: trocar de modelo nao resolve.
      if (status === 401 || status === 403) break;
    }
  }

  res.status(200).json({ fallback: true, reason: 'ia-indisponivel' });
}
