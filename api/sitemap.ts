// Vercel serverless function: serve /sitemap.xml (e partes/indice) lendo o banco
// a cada pedido, com cache na borda de 1 hora. Assim o sitemap acompanha
// qualquer receita, licor, xarope ou ingrediente criado, editado ou removido,
// sem precisar de um novo deploy. Rotas em vercel.json.
import { createClient } from '@supabase/supabase-js';
import { collectEntries, buildSitemapFiles } from '../utils/sitemap.ts';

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
