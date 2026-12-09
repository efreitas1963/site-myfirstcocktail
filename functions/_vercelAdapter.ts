// Adaptador: roda os handlers de api/ (formato Vercel: req/res estilo Node)
// dentro do Cloudflare Pages Functions (Request/Response padrao da web).
// Assim api/*.ts continua sendo a unica copia do codigo, usada nas duas
// plataformas.
type Handler = (req: any, res: any) => unknown | Promise<unknown>;

export function viraFuncaoCloudflare(handler: Handler, extraQuery?: Record<string, string>) {
  return async (ctx: { request: Request; env: Record<string, string> }): Promise<Response> => {
    const { request, env } = ctx;
    const url = new URL(request.url);

    // Variaveis de ambiente do painel da Cloudflare -> process.env
    const proc: any = (globalThis as any).process || ((globalThis as any).process = { env: {} });
    proc.env = { ...(proc.env || {}), ...env };

    const query: Record<string, string> = {};
    url.searchParams.forEach((v, k) => { query[k] = v; });
    Object.assign(query, extraQuery);

    const headers: Record<string, string> = {};
    request.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });

    let body: any = undefined;
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      const texto = await request.text();
      body = (headers['content-type'] || '').includes('application/json') ? safeJson(texto) : texto;
    }

    const req = { method: request.method, url: url.pathname + url.search, headers, query, body };

    return new Promise<Response>((resolve) => {
      const out = new Headers();
      let status = 200;
      const finish = (payload: BodyInit | null) => resolve(new Response(payload, { status, headers: out }));
      const res: any = {
        setHeader: (k: string, v: string) => { out.set(k, String(v)); return res; },
        status: (s: number) => { status = s; return res; },
        json: (obj: unknown) => { out.set('Content-Type', 'application/json; charset=utf-8'); finish(JSON.stringify(obj)); },
        send: (data: any) => finish(typeof data === 'string' || data instanceof Uint8Array ? data : JSON.stringify(data)),
        end: () => finish(null),
      };
      Promise.resolve(handler(req, res)).catch((e: any) => {
        status = 500;
        finish(JSON.stringify({ error: e?.message || 'Erro interno' }));
      });
    });
  };
}

function safeJson(t: string): any {
  try { return JSON.parse(t); } catch { return {}; }
}
