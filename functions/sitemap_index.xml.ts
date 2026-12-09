import handler from '../api/sitemap';
import { viraFuncaoCloudflare } from './_vercelAdapter';
export const onRequest = viraFuncaoCloudflare(handler, { file: 'sitemap_index.xml' });
