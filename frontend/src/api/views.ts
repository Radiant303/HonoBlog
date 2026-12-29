import { json, request } from './request';
import { withoutTrailingSlashes } from '../utils/sitePath';

export async function reportView(path:string) {
  try {
    const eventId = crypto.randomUUID();
    await request('/api/public/views',{...json('POST',{eventId,path:withoutTrailingSlashes(path) || '/'}),keepalive:true});
  } catch { /* 浏览上报失败不影响内容浏览。 */ }
}
