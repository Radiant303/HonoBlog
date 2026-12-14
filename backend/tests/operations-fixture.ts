import { createHash } from 'node:crypto';
import { createApp, type CreateAppOptions } from '../src/app';
import { HealthService } from '../src/services';
import { AuthService } from '../src/services/auth';
import { AdminPostService } from '../src/services/posts/admin';
import { ModelConfigService } from '../src/services/models';
import { createOperations } from '../src/services/operations';
import { createTestContext, postInput } from './helpers';

export async function operationsFixture(options: Partial<CreateAppOptions> = {}) {
  const context = await createTestContext(false, true);
  const { database, write, repository, query, site } = context;
  const post = await write.createPublished(postInput());
  const env = { GITHUB_CLIENT_ID: 'test', GITHUB_CLIENT_SECRET: 'test', SESSION_SECRET: 'x'.repeat(40),
    GITHUB_CALLBACK_URL: 'http://localhost/api/auth/github/callback', ADMIN_PASSWORD_MD5: createHash('md5').update('test-setup').digest('hex') };
  const auth = new AuthService(database, { env, cookieSecure: false, fetch: (async (url, init) => {
    if (String(url).includes('access_token')) return Response.json({ access_token: JSON.parse(String(init?.body)).code });
    const name = new Headers(init?.headers).get('authorization')!.slice(7);
    return Response.json({ id: name === 'owner' ? 1 : 2, login: name, name: `昵称-${name}`, avatar_url: `https://avatars.githubusercontent.com/${name}` });
  }) as typeof fetch });
  const operations = createOperations(database, { loginAvailable: () => auth.configured() });
  const app = createApp({ healthService: new HealthService(database), postQueryService: query, siteQueryService: site, authService: auth,
    adminPostService: new AdminPostService(database, repository, write), modelConfigService: new ModelConfigService(database, {}), operations, ...options });
  const call = async (path: string, cookie = '', body?: unknown, method = body == null ? 'GET' : 'POST') => {
    const response = await app.request(path,{ method, headers: { origin: 'http://localhost', cookie, 'content-type':'application/json' }, body: JSON.stringify(body) });
    return { status: response.status, data: await response.json() as any, cookie: response.headers.get('set-cookie')?.split(';')[0] ?? '' };
  };
  async function login(code: string, guest = '', returnTo = '/admin/posts') {
    const begin = await call('/api/auth/github','',{ returnTo, ...(code === 'owner' ? { setupPassword:'test-setup' } : {}) });
    const state = new URL(begin.data.authorizationUrl).searchParams.get('state');
    const res = await app.request(`/api/auth/github/callback?state=${state}&code=${code}`,{ headers:{cookie:`${begin.cookie}; ${guest}`} });
    if (res.status !== 302 || !res.headers.get('set-cookie')) throw new Error('Test OAuth callback failed');
    return { cookie: res.headers.get('set-cookie')!.split(';')[0]!, location:res.headers.get('location') };
  }
  const admin = (await login('owner')).cookie;
  return { ...context, app, post, call, login, admin, operations };
}
