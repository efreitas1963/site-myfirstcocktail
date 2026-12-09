import handler from '../../api/extract-recipe';
import { viraFuncaoCloudflare } from '../_vercelAdapter';
export const onRequest = viraFuncaoCloudflare(handler);
