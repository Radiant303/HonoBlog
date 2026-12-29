import { afterEach, beforeEach, expect, test } from 'bun:test';
import { postInput } from './helpers';
import { operationsFixture } from './operations-fixture';

let f: Awaited<ReturnType<typeof operationsFixture>>;
const originalProxies = process.env.TRUSTED_PROXY_IPS;
beforeEach(async () => {
  f = await operationsFixture();
  process.env.TRUSTED_PROXY_IPS = '127.0.0.1,::1,192.0.2.10';
});
afterEach(() => {
  f.cleanup();
  if (originalProxies === undefined) delete process.env.TRUSTED_PROXY_IPS;
  else process.env.TRUSTED_PROXY_IPS = originalProxies;
});

function write(path: string, reader: string, body: unknown, headers: Record<string, string> = {}, method = 'POST') {
  return f.app.request(path, {
    method, body: JSON.stringify(body),
    headers: { cookie: f.admin, origin: 'http://localhost', 'content-type': 'application/json', ...headers },
  }, { reader });
}

test('评论提交 IP 只在管理列表中可见，直连忽略转发头，代理从右向左解析', async () => {
  f.siteImport.saveSettings({ ...f.site.getSettings(), moderateComments: false });
  const send = (content: string, peer: string, headers: Record<string, string>) =>
    write('/api/comments',peer,{ path:'/friends', content },headers);
  await send('直连','::ffff:203.0.113.5',{'x-forwarded-for':'192.0.2.20','x-real-ip':'192.0.2.21'});
  await send('多级代理','127.0.0.1',{'x-forwarded-for':'192.0.2.20, 2001:db8::1, 192.0.2.10'});
  await send('单级代理','::1',{'x-real-ip':'203.0.113.7'});
  await send('无效地址','127.0.0.1',{'x-forwarded-for':'192.0.2.20, unknown'});
  const rows = (await f.call('/api/admin/comments',f.admin)).data.items;
  expect(rows.map((c: { ip: string }) => c.ip)).toEqual(['127.0.0.1','203.0.113.7','2001:db8::1','203.0.113.5']);
  const published = (await f.call('/api/comments?path=/friends')).data;
  expect(published.total).toBe(4);
  const publicComments = JSON.stringify(published);
  for (const privateValue of ['"ip"', 'submit_ip', '203.0.113', '2001:db8']) {
    expect(publicComments).not.toContain(privateValue);
  }
});

test('文章 IP 跟随成功的写操作更新，版本冲突不覆盖，公开接口不返回地址', async () => {
  const url = '/api/admin/posts';
  const latest = async () => (await f.call(url,f.admin)).data.items[0].ip;
  expect(await latest()).toBeNull();
  const post = postInput({ slug:'ip-test' });
  const created = await write(url,'203.0.113.1',{post,status:'draft'});
  const { post: { id } } = await created.json() as { post: {id:number} };
  expect(await latest()).toBe('203.0.113.1');
  const edit = { post, status:'draft', version:1 };
  expect((await write(url+'/'+id,'203.0.113.2',edit,{},'PUT')).status).toBe(200);
  expect((await write(url+'/'+id,'203.0.113.3',edit,{},'PUT')).status).toBe(409);
  expect(await latest()).toBe('203.0.113.2');
  await write(url+'/'+id+'/publish','203.0.113.4',{version:2});
  expect(await latest()).toBe('203.0.113.4');
  for (const path of ['/api/public/posts','/api/public/posts/ip-test','/api/public/search?query=示例']) {
    const res = await f.call(path);
    expect(res.status).toBe(200);
    const publicData = JSON.stringify(res.data);
    for (const privateValue of ['"ip"', 'last_edit_ip', '203.0.113']) {
      expect(publicData).not.toContain(privateValue);
    }
  }
  await write(url+'/'+id+'/unpublish','203.0.113.5',{version:3});
  expect(await latest()).toBe('203.0.113.5');
});
