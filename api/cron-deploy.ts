// Vercel Cron: refaz o build do site todo dia (ver "crons" no vercel.json).
//
// O agendamento do GitHub Actions (deploy-diario-vercel.yml) foi pulado pelo
// GitHub em 09/12 e 10/12, então o disparo diário passou a ser feito pela
// própria Vercel. O workflow do GitHub continua como reserva e para rodar na mão.
//
// Variáveis de ambiente necessárias na Vercel (Production):
//   VERCEL_DEPLOY_HOOK_URL  URL do Deploy Hook (a mesma do secret do GitHub)
//   CRON_SECRET             texto secreto qualquer; a Vercel o envia sozinha
//                           no cabeçalho Authorization ao chamar o cron.
export default async function handler(req: any, res: any) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers?.authorization !== `Bearer ${secret}`) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const hookUrl = process.env.VERCEL_DEPLOY_HOOK_URL;
  if (!hookUrl) {
    res.status(500).json({ error: 'VERCEL_DEPLOY_HOOK_URL não configurado' });
    return;
  }

  try {
    const r = await fetch(hookUrl, { method: 'POST' });
    if (!r.ok) {
      res.status(502).json({ error: `Deploy hook respondeu ${r.status}` });
      return;
    }
    res.status(200).json({ ok: true });
  } catch (error: any) {
    res.status(502).json({ error: error?.message || 'Falha ao chamar o deploy hook' });
  }
}
