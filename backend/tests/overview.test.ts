import { afterEach, beforeEach, expect, test } from 'bun:test';
import { operationsFixture } from './operations-fixture';
import { OverviewService } from '../src/services/overview';
import { postInput } from './helpers';

let f:Awaited<ReturnType<typeof operationsFixture>>;
beforeEach(async()=>{ f=await operationsFixture({adminHtml:'<main>admin</main>'}); });
afterEach(()=>f.cleanup());
const report='/api/public/views', dashboard='/api/admin/overview', post='/posts/sample-post';
const event=(path:string)=>({eventId:crypto.randomUUID(),path});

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
  expect(JSON.stringify(result)).not.toMatch(/guest:|blog_visitor|sample-post/);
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
