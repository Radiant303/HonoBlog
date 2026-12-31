import { afterEach, beforeEach, expect, test } from 'bun:test';
import { operationsFixture } from './operations-fixture';
import { inputFromPost, postInput } from './helpers';
let f: Awaited<ReturnType<typeof operationsFixture>>;
beforeEach(async () => { f = await operationsFixture({ adminHtml: '<html lang="zh-CN"><body>admin</body></html>' }); });
afterEach(() => f.cleanup());

test('删除分类仅解除对应关联，保留文章、草稿、标签和其他分类', async () => {
  const { call, admin, login, database, write, query } = f;
  const category = { name: '教程', slug: 'tutorial' };
  const published = await write.createPublished(postInput({
    slug: 'guide', categories: [category], tags: [{ name: '教程', slug: 'tutorial' }],
  }));
  const draft = await write.createDraft(postInput({ slug: 'work', categories: [category, { name: '生活' }] }));
  const url = '/api/admin/categories/' + published.categories[0]!.id;
  const remove = (cookie: string) => call(url, cookie, {}, 'DELETE');
  expect((await remove('')).status).toBe(401);
  expect((await remove((await login('user')).cookie)).status).toBe(403);
  expect((await call('/api/admin/categories/invalid', admin, {}, 'DELETE')).status).toBe(400);
  expect((await remove(admin)).data).toEqual({ affectedPosts: 2 });
  expect((await remove(admin)).status).toBe(404);
  const post = (await call('/api/admin/posts/' + published.id, admin)).data.post;
  expect(post).toMatchObject({ categories: [], tags: published.tags, contentMarkdown: published.contentMarkdown,
    status: 'published', version: published.version + 1 });
  expect(query.getPost('guide').categories).toEqual([]);
  const savedDraft = (await call('/api/admin/posts/' + draft.id, admin)).data.post;
  expect(savedDraft.status).toBe('draft');
  expect(savedDraft.categories.map((item: { name: string }) => item.name)).toEqual(['生活']);
  expect((await call('/api/admin/taxonomies', admin)).data.categories).toEqual(savedDraft.categories);
  expect((await call('/api/admin/posts/' + f.post.id, admin)).data.post.version).toBe(f.post.version);
  expect((await call('/api/admin/posts/' + published.id, admin, {
    post: inputFromPost(published), status: 'published', version: published.version,
  }, 'PUT')).status).toBe(409);
  expect(database.query("SELECT id FROM audit_logs WHERE action = 'categories.delete'").all()).toHaveLength(1);
});

for (const kind of ['friends','projects']) test(`${kind} 唯一性、排序、版本、显隐、删除与审计`,async () => {
  const {call,admin,database,login} = f, url='/api/admin/'+kind;
  const row = {title:'溪流',link:'https://example.com',image:'/images/hanbing.jpg',description:'山水',visible:true,sortOrder:3};
  const published = async () => (await call('/api/public/'+kind)).data.items;
  expect((await call(url,(await login('user')).cookie,row)).status).toBe(403);
  expect((await call(url,admin,row)).status).toBe(201);
  expect((await call(url,admin,row)).status).toBe(409);
  expect((await call(url,admin,{...row,link:'bad'})).status).toBe(400);
  expect(await published()).toHaveLength(1);
  await call(url+'/1',admin,{visible:false,version:1},'PATCH');
  expect(await published()).toEqual([]);
  expect((await call(url,admin)).data.items[0].visible).toBe(false);
  expect((await call(url+'/1',admin,{version:1},'DELETE')).status).toBe(409);
  await call(url+'/1',admin,{...row,version:2,title:'云间'},'PUT');
  expect((await published())[0].title).toBe('云间');
  await call(url+'/1',admin,{version:3},'DELETE');
  expect((await call(url,admin)).data.total).toBe(0);
  expect(await published()).toEqual([]);
  expect(database.query(`SELECT id FROM ${kind} WHERE deleted_at IS NOT NULL`).all()).toHaveLength(1);
  expect(database.query('SELECT id FROM audit_logs WHERE action LIKE ?').all(kind+'.%')).toHaveLength(4);
});

test('关于单例、Markdown 与目录来源、版本冲突及检索隔离',async()=>{
  const {call,admin,tools,runtime} = f, url='/api/admin/pages/about', word='独立自述茶晶7925';
  const page = {version:0,title:'我的自述',description:'介绍',comments:false,contentMarkdown:`## 开篇\n\n${word}`};
  expect((await call(url,admin,page,'PUT')).data.version).toBe(1);
  expect((await call(url,admin,page,'PUT')).status).toBe(409);
  const about=(await call('/api/public/pages/about')).data.page;
  expect((await call(url,admin)).data.contentHtml).toBe(about.contentHtml);
  expect(about.title).toBe(page.title); expect(about.contentHtml).toContain('<h2');expect(about.contentHtml).toContain(word);
  expect((await call(`/api/public/search?query=${word}`)).data.total).toBe(0);
  expect(tools.searchPosts.execute({query:word},runtime)).toMatchObject({total:0});
  expect((await call('/api/comments?path=/about')).status).toBe(404);
});

test('保存语言后，后台登录页、管理页和公开设置使用同一语言', async () => {
  const { app, admin, call } = f;
  const url = '/api/admin/settings';
  const { settings, version } = (await call(url, admin)).data;
  const loginPage = async () => (await app.request('/admin/login')).text();
  expect(await loginPage()).toContain('lang="zh-CN"');
  settings.language = 'en-US';
  expect((await call(url, admin, { settings, version }, 'PUT')).status).toBe(200);
  expect((await call('/api/public/settings')).data.language).toBe('en-US');
  expect(await loginPage()).toContain('lang="en-US"');
  const page = await app.request('/admin/settings', { headers: { cookie: admin } });
  expect(await page.text()).toContain('lang="en-US"');
});

test('旧站点的副标题和关键词不再返回，重新保存时仅移除废弃字段', async () => {
  const { call, admin, site, siteImport, database } = f;
  const current = { ...site.getSettings(), heroBio: '我的简介', footer: '我的页脚' };
  const legacy = { ...current, subtitle: '旧副标题', keywords: ['旧关键词'] };
  siteImport.saveSettings(legacy);
  const { settings, version } = (await call('/api/admin/settings', admin)).data;
  expect(settings).toEqual(current);
  expect((await call('/api/public/settings')).data).toEqual(current);
  expect((await call('/api/admin/settings', admin, { settings, version }, 'PUT')).status).toBe(200);
  const row = database.query<{ value_json: string }>("SELECT value_json FROM public_settings WHERE key='site'").get()!;
  expect(JSON.parse(row.value_json)).toEqual(current);
});

test('模型为空、草稿隔离、常规设置白名单、签名与评论开关',async()=>{
  const {call,admin,site} = f, url='/api/admin/settings';
  const config = (await call(url,admin)).data;
  expect(config.oauth.configured).toBe(true);
  const signature={mode:'draw',paths:[{d:'M1 1L20 20',width:3,filled:false,duration:10}]};
  const settings={...config.settings,signature,author:'七月',heroName:'独立',requireLogin:false,moderateComments:false,friendsComments:false};
  expect((await call(url,admin,{version:0,settings},'PUT')).data.version).toBe(1);
  expect((await call(url,admin,{version:0,settings},'PUT')).status).toBe(409);
  for(const extra of [{apiKey:'invalid'},{author:' '},{signature:{...signature,paths:[]}},{signature:{mode:'upload',paths:[{d:'<script>'}]}},{avatar:'invalid'},{startTime:'09'}]) {
    expect((await call(url,admin,{version:1,settings:{...settings,...extra}},'PUT')).status).toBe(400);
  }
  expect(site.getSettings()).toMatchObject({author:'七月',signature,heroName:'独立'});
  expect((await call('/api/public/settings')).data.oauth).toBeUndefined();
  expect((await call('/api/admin/model-config',admin)).data.config).toBeNull();
  expect((await call('/api/comments?path=/friends')).status).toBe(404);
  expect((await call('/api/comments','',{path:'/posts/sample-post',content:'免登录'})).data.status).toBe('approved');
});
