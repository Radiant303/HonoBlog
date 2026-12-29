import { afterEach, beforeEach, expect, test } from 'bun:test';
import { createHash, randomBytes } from 'node:crypto';
import { createApp } from '../src/app';
import { HealthService } from '../src/services';
import { AuthService } from '../src/services/auth';
import { AdminPostService } from '../src/services/posts/admin';
import { ModelConfigService } from '../src/services/models';
import { createOperations } from '../src/services/operations';
import { createTestContext, inputFromPost, postInput } from './helpers';
import { operationsFixture } from './operations-fixture';

let f: Awaited<ReturnType<typeof operationsFixture>>;
beforeEach(async () => { f = await operationsFixture(); });
afterEach(() => f.cleanup());
const path = '/posts/sample-post', list = `/api/comments?path=${path}`, review = '/api/admin/comments/review';
const submit = (user: string, content: string, parentId?: number, target = path) => f.call('/api/comments',user,{ path:target, content, parentId });
const like = (cookie: string, liked = true) => f.call('/api/comments/1/like',cookie,{ liked },'PUT');
const change = (status: string, version: number, user=f.admin) => f.call(review,user,{ items:[{ id:1, version }], status });

test('同一会话、资料同步、审核鉴权、筛选与搜索隔离',async () => {
  const { call, login, tools, runtime } = f;
  expect((await submit('','abc')).status).toBe(401);
  const { cookie } = await login('reader');
  const word = '独立评论青玉悬铃7391';
  expect((await submit(cookie,word)).data.status).toBe('pending');
  expect((await call(list)).data.total).toBe(0);
  expect((await call('/api/admin/comments')).status).toBe(401);
  expect((await change('approved',1,cookie)).status).toBe(403);
  const found = await call('/api/admin/comments?author=read&status=pending&article=示例&content=青玉',f.admin);
  expect(found.data.total).toBe(1);
  expect((await change('approved',1)).data.pending).toBe(0);
  expect((await call(list)).data.items[0].author).toBe('昵称-reader');
  const back = await login('renamed','',path+'#comments');
  expect(back.location).toBe(path+'#comments');
  const page = (await call(list,cookie)).data;
  expect(page.items[0]).toMatchObject({author:'昵称-renamed',avatar:'https://avatars.githubusercontent.com/renamed'});
  expect(page.viewer.displayName).toBe('昵称-renamed');
  const publicPage = JSON.stringify(page);
  for (const field of ['userId', 'role', 'reviewed', 'actor_key']) expect(publicPage).not.toContain(field);
  expect((await call(`/api/public/search?query=${word}`)).data.total).toBe(0);
  expect(tools.searchPosts.execute({query:word},runtime)).toMatchObject({total:0});
  expect((await change('spam',1)).status).toBe(409);
});

test('审核列表按直接回复对象展示摘要，筛选、分页和删除不泄露或错配原评论', async () => {
  const { call, admin, login } = f;
  f.siteImport.saveSettings({...f.site.getSettings(), requireLogin:false, moderateComments:false});
  await submit('', '游客的留言');
  await submit((await login('reader')).cookie, '回答'.repeat(80), 1);
  await submit(admin, '追问', 2);
  const query = (filter: string) => call('/api/admin/comments?pageSize=1&' + filter, admin);
  const nested = (await query('content=追问')).data;
  expect(nested.total).toBe(1);
  expect(nested.items[0]).toMatchObject({ parentId:2, parentAuthor:'昵称-reader', parentStatus:'approved',
    parentExcerpt:'回答'.repeat(60) + '…' });
  expect((await query('page=2')).data.items[0]).toMatchObject({ parentId:1, parentAuthor:'游客', parentExcerpt:'游客的留言' });
  expect((await query('page=3')).data.items[0]).toMatchObject({ parentId:null, parentAuthor:null, parentExcerpt:null });
  expect((await call(list)).data.items[1]).not.toHaveProperty('parentExcerpt');
  await change('spam',1);
  expect((await query('content=回答')).data.items[0].parentStatus).toBe('spam');
  await change('deleted',2);
  expect((await query('content=回答')).data.items[0]).toMatchObject({
    parentId:1, parentAuthor:null, parentStatus:null, parentExcerpt:null,
  });
});

test('游客重复点赞、取消、授权后同浏览器去重，热度及有效统计',async () => {
  f.siteImport.saveSettings({...f.site.getSettings(),moderateComments:false});
  const { call,admin,login } = f;
  await submit(admin,'one'); await submit(admin,'two');
  const guest = (await call(list)).cookie;
  for (const liked of [true,true,false,false,true]) expect((await like(guest,liked)).data).toEqual({liked,likes:Number(liked)});
  expect((await call(list+'&order=hot&pageSize=1',guest)).data.items[0]).toMatchObject({content:'one',liked:true});
  expect((await call(list)).data.items[0].content).toBe('two');
  const reader = (await login('reader')).cookie;
  expect((await like(reader)).data.likes).toBe(2);
  const back = await login('reader',guest,'/friends#comments');
  expect(back.location).toBe('/friends#comments');
  expect((await call(list+'&order=asc',back.cookie)).data.items[0]).toMatchObject({liked:true,likes:1});
  expect((await like(reader,false)).data.likes).toBe(0);
});

test('跨页回复拒绝、父链隐藏、恢复、页面改名、撤回、删除与审计原子性',async () => {
  const { call, admin, database } = f;
  f.siteImport.saveSettings({...f.site.getSettings(),requireLogin:false,moderateComments:false});
  await submit('','root'); await submit(admin,'reply',1); await submit('','nested',2);
  expect((await submit('','bad',1,'/friends')).status).toBe(404);
  await submit('','friends',undefined,'/friends');
  expect((await call('/api/comments?path=/friends')).data.total).toBe(1);
  expect((await call(review,admin,{items:[{id:1,version:1},{id:2,version:3}],status:'deleted'})).status).toBe(409);
  expect((await call(list)).data.total).toBe(3);
  await change('spam',1);
  expect((await call(list)).data.total).toBe(0);
  expect((await call('/api/comments/3/like','',{liked:true},'PUT')).status).toBe(404);
  await change('approved',2);
  const post = await f.write.editPost(f.post.id,inputFromPost(f.post,{slug:'new-name'}),f.post.version);
  const next = '/api/comments?path=/posts/new-name';
  expect((await call(next)).data.total).toBe(3);
  expect((await call(list)).status).toBe(404);
  await change('deleted',3);
  expect((await call(next)).data.total).toBe(0);
  expect(database.query("SELECT action FROM audit_logs WHERE action LIKE 'comments.%'").all()).toHaveLength(3);
  f.write.unpublishPost(post.id,post.version);
  expect((await call(next)).status).toBe(404);
});

test('未配置 GitHub OAuth 时开启评论允许游客直接评论；配置后恢复登录限制', async () => {
  const ctx = await createTestContext(false, true);
  try {
    await ctx.write.createPublished(postInput());
    const encryptionKey = randomBytes(32).toString('hex');
    const env = { SESSION_SECRET: 'x'.repeat(40), MODEL_CONFIG_ENCRYPTION_KEY: encryptionKey,
      ADMIN_PASSWORD_MD5: createHash('md5').update('setup-pass').digest('hex') };
    const auth = new AuthService(ctx.database, { env, cookieSecure: false });
    const operations = createOperations(ctx.database, { loginAvailable: () => auth.configured() });
    const app = createApp({ healthService: new HealthService(ctx.database), postQueryService: ctx.query,
      siteQueryService: ctx.site, authService: auth, adminPostService: new AdminPostService(ctx.database, ctx.repository, ctx.write),
      modelConfigService: new ModelConfigService(ctx.database, { encryptionKey }), operations });
    const headers = { origin: 'http://localhost', 'content-type': 'application/json' };
    expect(await (await app.request('/api/comments?path=/posts/sample-post')).json()).toMatchObject({
      requireLogin: false, oauthConfigured: false, needsSetup: true });
    const guest = await app.request('/api/comments', { method: 'POST', headers,
      body: JSON.stringify({ path: '/posts/sample-post', content: '游客评论青松8201' }) });
    expect(guest.status).toBe(201);
    expect(await guest.json()).toMatchObject({ status: 'pending' });
    const begin = auth.beginAuthorization({ setupPassword: 'setup-pass',
      oauth: { clientId: 'client', clientSecret: 'secret', callbackUrl: 'https://blog.example/api/auth/github/callback' } });
    expect(begin.authorizationUrl).toContain('client_id=client');
    expect(await (await app.request('/api/comments?path=/posts/sample-post')).json()).toMatchObject({
      requireLogin: true, oauthConfigured: true });
    expect((await app.request('/api/comments', { method: 'POST', headers,
      body: JSON.stringify({ path: '/posts/sample-post', content: '未登录评论' }) })).status).toBe(401);
  } finally { ctx.cleanup(); }
});
