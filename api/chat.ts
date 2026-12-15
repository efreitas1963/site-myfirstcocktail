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

const REGRAS_GERAIS = (idioma: string) => `- Responda sempre em ${idioma}, de forma curta e simpática (no máximo 4 frases). Texto simples, sem markdown.
- Não escreva o modo de preparo: o visitante verá a receita completa ao clicar nela.
- Nunca diga para o visitante "criar" ou "inventar" um drink.
- Fale apenas de drinks, coquetéis e ingredientes. Para outros assuntos, diga educadamente que só ajuda com drinks.
- Incentive o consumo responsável. Se o visitante disser que é menor de 18 anos, indique apenas receitas da categoria "Sem Álcool".
- Devolva os ids das receitas indicadas em "recipeIds", na ordem em que aparecem no texto.`;

/** Com ingredientes reconhecidos: a IA so escolhe entre as receitas ja filtradas. */
function instrucoesComCandidatas(
  candidatas: ReceitaResumo[],
  ingredientes: string[],
  idioma: string,
  trocas: ResultadoPlanoB['trocas'] = {},
): string {
  const linhas = candidatas
    .map(r => {
      const obs = (trocas[r.id] || []).map(t => ` | ATENÇÃO: usa ${t.usa}, não ${t.pediu}`).join('');
      return `${r.id} | ${r.title} | ${r.ingredients.join(', ')} | ${r.category}${obs}`;
    })
    .join('\n');
  return `Você é o assistente de drinks do site MyFirstCocktail.
O visitante tem estes ingredientes: ${ingredientes.join(', ')}.
A lista abaixo são as receitas do site que usam esses ingredientes, das que usam mais para as que usam menos.

Regras:
- Indique SOMENTE receitas desta lista, pelo id, no máximo ${MAX_RECEITAS_RESPOSTA}. Nunca cite nenhum outro drink.
- Comece pelas primeiras da lista. Para cada uma, diga em poucas palavras o que falta comprar, olhando os ingredientes dela.
- Não afirme que uma receita usa um ingrediente que não aparece na linha dela.
- Se a linha tiver "ATENÇÃO: usa X, não Y", diga ao visitante que essa receita leva X e não Y.
${REGRAS_GERAIS(idioma)}

Receitas (id | nome | ingredientes | categoria):
${linhas}`;
}

/** Sem ingrediente reconhecido (ex.: "um drink sem álcool para festa"): catalogo inteiro. */
function instrucoesCatalogo(receitas: ReceitaResumo[], idioma: string): string {
  const linhas = receitas
    .map(r => `${r.id} | ${r.title} | ${r.ingredients.join(', ')} | ${r.category}`)
    .join('\n');
  return `Você é o assistente de drinks do site MyFirstCocktail.
Sua função: ajudar o visitante a descobrir drinks do site. O melhor é ele contar quais ingredientes tem em casa; se ele não disse, peça isso de forma simpática, e se ele pediu um tipo de drink (ex.: sem álcool, clássico), indique receitas do catálogo que combinem de verdade.

Regras:
- Indique SOMENTE receitas do catálogo abaixo, pelo id, no máximo ${MAX_RECEITAS_RESPOSTA}. Nunca invente receitas nem cite drinks fora do catálogo.
- Não afirme que uma receita usa um ingrediente que não aparece na linha dela. Se não tiver certeza, não indique nada.
${REGRAS_GERAIS(idioma)}

Catálogo (id | nome | ingredientes | categoria):
${linhas}`;
}

// ---- copia de utils/chatFallback.ts (busca por ingredientes, sem IA) ----
// O servidor escolhe as receitas por esta busca e a IA so comenta sobre elas:
// deixando a IA escolher sozinha no catalogo inteiro, ela inventava ligacoes
// (ex.: indicar uma receita de tequila para quem pediu vodka). Ao mudar a
// regra la, mude aqui tambem.
interface ReceitaBusca {
  id: string;
  title: string;
  ingredients: Array<{ name: string }>;
}

function normalizar(texto: string): string {
  return (texto || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

// Palavras comuns (nos 5 idiomas do site) que nao sao ingredientes.
const IGNORAR = new Set([
  // pt
  'tenho', 'temos', 'quero', 'queria', 'com', 'sem', 'que', 'para', 'pra', 'uma', 'umas', 'uns', 'algo', 'alguma',
  'algum', 'coisa', 'fazer', 'faco', 'posso', 'pode', 'casa', 'aqui', 'drink', 'drinks', 'drinque', 'bebida',
  'receita', 'receitas', 'sugere', 'sugestao', 'qual', 'quais', 'como', 'mais', 'tambem', 'muito', 'pouco',
  'gelo', 'agua', 'esta', 'isso', 'isto', 'dele', 'dela', 'meu', 'minha', 'favor', 'obrigado', 'obrigada',
  // en
  'have', 'with', 'without', 'and', 'the', 'some', 'what', 'can', 'make', 'want', 'home', 'drink', 'cocktail',
  'cocktails', 'recipe', 'recipes', 'please', 'got',
  // es
  'tengo', 'con', 'sin', 'puedo', 'hacer', 'quiero', 'algo', 'receta', 'recetas', 'bebida',
  // fr
  'avec', 'sans', 'quoi', 'faire', 'veux', 'peux', 'recette', 'recettes', 'boisson',
  // de
  'habe', 'mit', 'ohne', 'und', 'was', 'kann', 'machen', 'rezept', 'rezepte', 'getrank',
]);

// Palavras de ligacao dentro dos nomes ("Xarope de Morango" -> xarope, morango).
const LIGACAO = new Set(['de', 'da', 'do', 'das', 'dos', 'com', 'e', 'em', 'a', 'o']);

/** Singular aproximado: "limoes" -> "limao", "morangos" -> "morango", "licores" -> "licor". */
function singular(p: string): string {
  if (p.length > 4 && (p.endsWith('oes') || p.endsWith('aes'))) return p.slice(0, -3) + 'ao';
  if (p.length > 4 && p.endsWith('es') && /[rzl]es$/.test(p)) return p.slice(0, -2);
  if (p.length > 3 && p.endsWith('s') && !p.endsWith('ss')) return p.slice(0, -1);
  return p;
}

/** Palavras do texto, sem acento e no singular (vale para a mensagem e para os nomes). */
function palavras(texto: string): string[] {
  return normalizar(texto).split(/[^a-z0-9]+/).filter(Boolean).map(singular);
}

/** Palavras-chave de um nome de ingrediente, sem as de ligacao. */
function chaves(nome: string): string[] {
  return palavras(nome).filter(p => !LIGACAO.has(p));
}

interface ResultadoPlanoB {
  ingredientes: string[];
  receitas: ReceitaBusca[];
  /** Por id: pediu "Xarope de Morango" mas a receita usa "Morango". */
  trocas: Record<string, Array<{ pediu: string; usa: string }>>;
}

/**
 * 1) Procura nomes completos de ingrediente cujas palavras estao TODAS na
 *    mensagem ("vodka, xarope morango" -> "Vodka", "Xarope de Morango" e
 *    "Morango"; nunca "Xarope de Mel", porque "mel" nao foi escrito).
 * 2) Palavras que sobraram (ex.: "rum" quando o site so tem "Rum branco")
 *    valem se aparecerem dentro de algum nome.
 * Um grupo tambem vale para nomes que o contem ("Limão" -> "Suco de limão").
 * Cada pedido do visitante vira um "grupo"; a receita ganha um ponto por grupo.
 */
function sugerirSemIA(mensagem: string, receitas: ReceitaBusca[], limite = 6): ResultadoPlanoB {
  const escritas = new Set<string>();
  const comoEscreveu = new Map<string, string>(); // "limao" -> "limões"
  for (const original of mensagem.split(/[^\p{L}\p{N}]+/u).filter(Boolean)) {
    const p = palavras(original)[0];
    if (!p || p.length < 3 || IGNORAR.has(p) || LIGACAO.has(p)) continue;
    escritas.add(p);
    if (!comoEscreveu.has(p)) comoEscreveu.set(p, original.toLowerCase());
  }
  if (escritas.size === 0) return { ingredientes: [], receitas: [], trocas: {} };

  const nomes = new Map<string, string>(); // normalizado -> original
  for (const r of receitas) for (const i of r.ingredients) if (i?.name) nomes.set(normalizar(i.name).trim(), i.name);

  // 1) Nomes completos
  // A mensagem e dividida em pedacos por virgula e por "e"/"and"/"y"/"et"/"und":
  // "vodka e limao" sao DOIS ingredientes, nunca "Vodka de Limao".
  const pedacos = normalizar(mensagem)
    .split(/[,;\n.+\/&]|\s(?:e|ou|and|or|y|o|et|und|oder)\s/)
    .map(t => ' ' + palavras(t).join(' ') + ' ')
    .filter(t => t.trim());
  const sozinhos = new Set([...nomes.values()].map(o => chaves(o)).filter(k => k.length === 1).map(k => k[0]));
  const casaNomeCompleto = (original: string, k: string[]) => {
    if (k.length <= 1) return k.every(p => escritas.has(p));
    const frase = ' ' + palavras(original).join(' ') + ' ';
    return pedacos.some(t => {
      if (!k.every(p => t.includes(' ' + p + ' '))) return false;
      // Escreveu o nome inteiro ("vodka de limao") -> nome composto.
      if (t.includes(frase)) return true;
      // "vodka limao": se cada palavra ja e um ingrediente sozinho, sao dois
      // ingredientes. "xarope morango" continua sendo "Xarope de Morango".
      return !k.every(p => sozinhos.has(p));
    });
  };
  const completos = [...nomes.entries()]
    .map(([norm, original]) => ({ norm, original, k: chaves(original) }))
    .filter(n => n.k.length > 0 && casaNomeCompleto(n.original, n.k));
  // Mais especificos primeiro: "Xarope de Morango" vira grupo; "Morango" entra nele.
  completos.sort((a, b) => b.k.length - a.k.length);
  const grupos: Array<{ rotulo: string; nomes: Set<string>; termos: string[] }> = [];
  for (const n of completos) {
    const dono = grupos.find(g => n.k.every(p => chaves(g.rotulo).includes(p)));
    if (dono) dono.nomes.add(n.norm);
    else grupos.push({ rotulo: n.original, nomes: new Set([n.norm]), termos: [] });
  }

  // 2) Palavras que sobraram
  const cobertas = new Set(completos.flatMap(n => n.k));
  const sobras = [...escritas].filter(p => !cobertas.has(p));
  for (const termo of sobras) {
    if (![...nomes.keys()].some(norm => palavras(norm).includes(termo))) continue;
    // Rotulo e a propria palavra escrita ("Xarope"), nao um nome qualquer
    // que a contenha (antes aparecia "Xarope de Mel" sem o visitante pedir).
    const escrito = comoEscreveu.get(termo) || termo;
    grupos.push({ rotulo: escrito.charAt(0).toUpperCase() + escrito.slice(1), nomes: new Set(), termos: [termo] });
  }
  if (grupos.length === 0) return { ingredientes: [], receitas: [], trocas: {} };

  const pontuadas = receitas
    .map(r => {
      const ingr = r.ingredients.map(i => normalizar(i?.name || '').trim());
      // Pontos por ingrediente da receita: um mesmo ingrediente ("Vodka de
      // Limao") nao conta duas vezes quando serve a dois pedidos ("vodka" e "limao").
      const pontosPorIngr = new Map<number, number>();
      const trocas: Array<{ pediu: string; usa: string }> = [];
      for (const g of grupos) {
        const k = chaves(g.rotulo);
        const rotuloNorm = normalizar(g.rotulo).trim();
        let melhor = -1;
        let peso = 0;
        ingr.forEach((n, idx) => {
          let w = 0;
          // Nome composto exato ("Xarope de Morango") vale mais que so "Morango".
          if (g.termos.length === 0 && n === rotuloNorm) w = k.length > 1 ? 1.5 : 1;
          else if (g.nomes.has(n)) w = 1;
          // "Limão" tambem vale para "Suco de limão".
          else if (g.termos.length === 0 ? k.every(x => palavras(n).includes(x)) : g.termos.some(t => palavras(n).includes(t))) w = 1;
          if (w > peso) { peso = w; melhor = idx; }
        });
        const casou = melhor >= 0;
        if (casou) pontosPorIngr.set(melhor, Math.max(pontosPorIngr.get(melhor) || 0, peso));
        // Casou so por um nome mais simples ("Morango" no lugar de "Xarope de
        // Morango"): avisa o visitante qual ingrediente a receita usa de fato.
        if (casou && g.termos.length === 0 && k.length > 1 && !ingr.some(n => k.every(x => palavras(n).includes(x)))) {
          const usa = r.ingredients.filter(i => g.nomes.has(normalizar(i?.name || '').trim())).map(i => i.name);
          if (usa.length > 0) trocas.push({ pediu: g.rotulo, usa: usa.join(', ') });
        }
      }
      const acertos = [...pontosPorIngr.values()].reduce((a, b) => a + b, 0);
      return { r, acertos, trocas, faltam: r.ingredients.length - pontosPorIngr.size };
    })
    .filter(x => x.acertos > 0)
    .sort((a, b) => b.acertos - a.acertos || a.faltam - b.faltam || a.r.title.localeCompare(b.r.title));

  const escolhidas = pontuadas.slice(0, limite);
  const trocas: ResultadoPlanoB['trocas'] = {};
  for (const x of escolhidas) if (x.trocas.length > 0) trocas[x.r.id] = x.trocas;
  return { ingredientes: grupos.map(g => g.rotulo), receitas: escolhidas.map(x => x.r), trocas };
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
  const conversa = limparConversa(body.history, mensagem);

  // O site escolhe as receitas; a IA so comenta. Primeiro pela mensagem atual,
  // depois por tudo que o visitante ja escreveu ("e se eu tiver gin tambem?").
  const paraBusca = receitas.map(r => ({ id: r.id, title: r.title, ingredients: r.ingredients.map(name => ({ name })) }));
  let busca = sugerirSemIA(mensagem, paraBusca, 12);
  if (busca.receitas.length === 0) {
    const tudo = conversa.filter(m => m.role === 'user').map(m => m.text).join(', ');
    busca = sugerirSemIA(tudo, paraBusca, 12);
  }
  const porId = new Map(receitas.map(r => [r.id, r]));
  const candidatas = busca.receitas.map(r => porId.get(r.id)!).filter(Boolean);
  const instrucoes = candidatas.length > 0
    ? instrucoesComCandidatas(candidatas, busca.ingredientes, idioma, busca.trocas)
    : instrucoesCatalogo(receitas, idioma);
  const idsValidos = new Set((candidatas.length > 0 ? candidatas : receitas).map(r => r.id));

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
      console.log(`[chat] ${modelo} respondeu com ${ids.length} receita(s); candidatas: ${candidatas.length}`);
      // Havia receitas com os ingredientes e a IA nao indicou nenhuma valida:
      // o texto dela nao e confiavel, entao o site mostra a busca simples.
      if (candidatas.length > 0 && ids.length === 0) {
        res.status(200).json({ fallback: true, reason: 'ia-sem-receita' });
        return;
      }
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
