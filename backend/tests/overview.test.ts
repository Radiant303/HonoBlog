import { afterEach, beforeEach, expect, test } from 'bun:test';
import { operationsFixture } from './operations-fixture';
import { OverviewService } from '../src/services/overview';
import { postInput } from './helpers';

let f:Awaited<ReturnType<typeof operationsFixture>>;
beforeEach(async()=>{ f=await operationsFixture({adminHtml:'<main>admin</main>'}); });
afterEach(()=>f.cleanup());
const report='/api/public/views', dashboard='/api/admin/overview', post='/posts/sample-post';
const event=(path:string)=>({eventId:crypto.randomUUID(),path});

test('使用日志按请求分页，按用户汇总并按时间、IP、身份和模型筛选', async () => {
  const { admin, call, database } = f;
  const endpoint = '/api/admin/usage-logs';
  expect((await call(endpoint)).status).toBe(401);
  expect((await call(endpoint, (await f.login('reader')).cookie)).status).toBe(403);
  const read = (query: string) => call(endpoint + '?' + query, admin);
  for (const q of ['page=0','kind=all','mode=bad','status=bad','from=bad',
    'from=2026-01-02T00:00:00Z&to=2026-01-01T00:00:00Z']) expect((await read(q)).status).toBe(400);
  const key = 'guest:' + 'b'.repeat(64);
  const insert = database.query(`INSERT INTO chat_usage
    (request_id, model_id, protocol, client_ip, visitor_key, user_id, elapsed_ms, model_calls, tool_calls,
     usage_json, tools_json, status, created_at)
    VALUES (?, 'Gemini-2.5', ?, ?, ?, ?, 123, 2, 1, ?, '[]', ?, ?)`);
  const calls = JSON.stringify([{ source:'provider', input:20, output:1, cacheRead:10 },
    { source:'provider', input:4, output:2, cacheWrite:2 }]);
  const date = new Date().toISOString();
  insert.run('a','gemini','192.0.2.5',key,null,calls,'answer',date);
  insert.run('b','gemini','2001:db8::5',key,null,calls,'answer',date);
  insert.run('c','gemini','192.0.2.5',key,1,calls,'conversation',date);
  insert.run('d',null,null,null,null,'[]','error',date);
  const first = (await read('from='+date+'&to='+date+'&pageSize=1')).data;
  expect(first).toMatchObject({ total:4, hasMore:true, summary:{requests:4,accounts:1,guests:1,unattributed:1,
    inputTokens:72, outputTokens:9, incomplete:1} });
  expect(first.items).toMatchObject([{requestId:'d',ip:null,protocol:null,inputTokens:null,cacheRead:null}]);
  const second = (await read('pageSize=1&page=2')).data;
  expect(second.items).toMatchObject([{requestId:'c',ip:'192.0.2.5',protocol:'gemini',account:'owner',guest:null,
    inputTokens:24,outputTokens:3,cacheRead:10,cacheWrite:2,modelCalls:2,toolCalls:1,elapsedMs:123}]);
  const response = JSON.stringify(second);
  for (const value of ['visitor_key', 'usage_json', 'tools_json', 'bbbbbbbbbbb']) {
    expect(response).not.toContain(value);
  }
  expect((await read('kind=guest&reader=bbbb&model=GEMINI&ip=2001:DB8&status=answer')).data.items)
    .toMatchObject([{requestId:'b',guest:'bbbbbbbbbb'}]);
  expect((await read('requestId=a&kind=account')).data.total).toBe(0);
  expect((await read('reader=@OWNER')).data.items).toMatchObject([{requestId:'c'}]);
  expect((await read('reader=游客%20bbbbbbbbbb')).data.total).toBe(2);
  expect((await read('reader=历史记录')).data.total).toBe(1);
  expect((await read('mode=readers')).data).toMatchObject({total:2,items:[
    {guest:'bbbbbbbbbb',ip:null,protocol:null,requests:2,modelCalls:4,toolCalls:2,elapsedMs:246,cacheRead:20,cacheWrite:4},
    {account:'owner',requests:1},
  ]});
  const series = (await call(dashboard,admin)).data.series;
  expect(series.at(-1)).toMatchObject({requests:4,tokens:81});
});

test('问答统计按请求计次、按模型调用累计用量，明细仅管理员可见且隐藏完整游客标识', async () => {
  const { admin, call, database } = f;
  const endpoint = dashboard + '/chat';
  expect((await call(endpoint)).status).toBe(401);
  expect((await call(endpoint, (await f.login('reader')).cookie)).status).toBe(403);
  expect((await call(endpoint + '?page=0', admin)).status).toBe(400);
  const key = 'guest:' + 'a'.repeat(64);
  const insert = database.query(`INSERT INTO chat_usage
    (request_id, model_id, visitor_key, user_id, elapsed_ms, model_calls, tool_calls, usage_json, tools_json, status)
    VALUES (?, 'test', ?, ?, 1, 2, 0, ?, '[]', 'answer')`);
  const calls = JSON.stringify([{ source:'provider', input:11, output:0 }, { source:'provider', input:21, output:6 }]);
  insert.run('a', key, null, calls);
  insert.run('b', key, null, calls);
  insert.run('c', key, 1, calls);
  insert.run('d', 'guest:another', 1, calls);
  insert.run('missing', 'guest:unknown', null, '[{"source":"unavailable","input":null,"output":null}]');
  insert.run('old', key, null, calls);
  database.query("UPDATE chat_usage SET created_at='2001-01-01T00:00:00.000Z' WHERE request_id='old'").run();
  expect((await call(dashboard, admin)).data.chat).toEqual({
    requests:5, guests:2, accounts:1, inputTokens:128, outputTokens:24, incomplete:1, unattributed:0,
  });
  const first = (await call(endpoint+'?pageSize=2', admin)).data;
  expect(first).toMatchObject([
    { guest:'aaaaaaaaaa', account:null, requests:2, inputTokens:64, outputTokens:12 },
    { guest:null, account:'owner', requests:2, inputTokens:64, outputTokens:12 },
  ]);
  expect(JSON.stringify(first)).not.toContain(key);
  expect((await call(endpoint+'?page=2&pageSize=2', admin)).data).toMatchObject([
    { guest:'unknown', requests:1, inputTokens:null, outputTokens:null, incomplete:1 },
  ]);
});

test('概览权限、公开访问去重、无效页面、空数据与五个时间范围',async()=>{
  const {admin,call,app}=f;
  expect((await app.request('/admin',{headers:{cookie:admin}})).status).toBe(200);
  expect((await app.request('/admin')).headers.get('location')).toBe('/admin/login?returnTo=%2Fadmin');
  expect((await call(dashboard)).status).toBe(401);
  expect((await call(dashboard,(await f.login('reader')).cookie)).status).toBe(403);
  expect((await call(dashboard+'?range=invalid',admin)).status).toBe(400);
  for(const [range,n] of Object.entries({week:7,month:30,quarter:13,half:6,year:12})) {
    const {data}=await call(`${dashboard}?range=${range}`,admin);
    expect(data).toMatchObject({range,views:0,visitors:0,reads:0,interactions:0,today:0,yesterday:0});
    expect(data.series.length).toBe(n);
  }
  await f.write.createDraft(postInput({slug:'draft'}));
  for(const path of ['/posts/draft','/admin','/api/public/settings','/tags/missing','/page/2','/page/2/x','/missing','/posts/sample-post?x=1']) {
    expect((await call(report,'',event(path))).status).toBe(400);
  }
  const payload=event(post);
  const {cookie}=await call(report,'',payload);
  expect(cookie).toContain('blog_visitor=');
  await call(report,cookie,payload); await call(report,cookie,event('/'));
  await call(report,`${cookie}; ${admin}`,event(post));
  await call(report,'',event('/about'));
  await f.siteImport.importAbout({title:'关于',contentMarkdown:'自述'});
  await call(report,cookie,event('/about'));
  const result=(await call(dashboard,admin)).data;
  expect(result).toMatchObject({views:5,visitors:2,reads:3,postReads:2,today:5});
  expect(result.series.at(-1)).toMatchObject({views:5,visitors:2});
  const summary = JSON.stringify(result);
  for (const value of ['guest:', 'blog_visitor', 'sample-post']) expect(summary).not.toContain(value);
});

test('北京时间跨天跨年，区间 UV 独立去重，保留 UTC 时间，排除范围外事件',()=>{
  let time='2025-01-01T16:00:00.000Z';
  const stats=new OverviewService(f.database,()=>new Date(time));
  stats.record(event('/'),'early');
  time='2025-12-25T15:59:59.999Z';stats.record(event('/'),'previous');
  time='2025-12-25T16:00:00.000Z';stats.record(event('/'),'first');
  time='2025-12-31T15:59:59.999Z';stats.record(event(post),'visitor');
  time='2025-12-31T16:00:00.000Z';stats.record(event(post),'visitor');
  const week=stats.read('week');
  expect(week).toMatchObject({start:'2025-12-25T16:00:00.000Z',views:3,visitors:2,today:1,yesterday:1});
  expect(week.series.map(item=>item.visitors)).toEqual([1,0,0,0,0,1,1]);
  expect(stats.read('quarter').views).toBe(4);
  expect(stats.read('year').series.slice(-2).map(item=>item.views)).toEqual([3,1]);
});

test('互动按评论、回复和未撤销的赞分别汇总；父级或页面关闭同步移出',async()=>{
  const {admin,call,site,siteImport}=f;
  siteImport.saveSettings({...site.getSettings(),moderateComments:false});
  const stats=async()=> (await call(dashboard,admin)).data;
  await call('/api/comments',admin,{path:'/friends',content:'根'});
  await call('/api/comments',admin,{path:'/friends',parentId:1,content:'回复'});
  const like=(liked:boolean)=>call('/api/comments/2/like',admin,{liked},'PUT');
  await like(true);await like(true);
  expect(await stats()).toMatchObject({comments:1,replies:1,likes:1,interactions:3});
  const review=(status:string,version:number)=>call('/api/admin/comments/review',admin,{status,items:[{id:1,version}]});
  await review('spam',1); expect((await stats()).interactions).toBe(0);
  await review('approved',2); expect((await stats()).interactions).toBe(3);
  await like(false); expect((await stats()).interactions).toBe(2);
  siteImport.saveSettings({...site.getSettings(),friendsComments:false});
  expect((await stats()).interactions).toBe(0);
});
