import handler from '../../api/proxy-image';
import { viraFuncaoCloudflare } from '../_vercelAdapter';
export const onRequest = viraFuncaoCloudflare(handler);
