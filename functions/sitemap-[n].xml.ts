import handler from '../api/sitemap';
import { viraFuncaoCloudflare } from './_vercelAdapter';
export const onRequest = (ctx: any) => viraFuncaoCloudflare(handler, { file: `sitemap-${ctx.params.n}.xml` })(ctx);
