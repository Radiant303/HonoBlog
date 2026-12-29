// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils';
import { afterEach, expect, test, vi } from 'vitest';
import OverviewView from '../src/views/admin/OverviewView.vue';
import { reportView } from '../src/api/views';

const stats={range:'month',views:0,visitors:0,start:'2026-01-01T00:00:00Z',updatedAt:'2026-01-03T00:00:00Z',timezone:'Asia/Shanghai',reads:0,postReads:0,interactions:0,today:0,yesterday:0,series:[]};
const month={...stats,reads:12,views:12,visitors:6,series:[{start:stats.start,end:stats.updatedAt,views:12,visitors:6}]};
afterEach(()=>vi.unstubAllGlobals());
test('管理概览只展示 AI 曲线，切换用量指标和统计范围不会加载明细或显示日志入口', async () => {
  const chat = { guests:1, accounts:0, requests:3, incomplete:1, unattributed:1, inputTokens:1000, outputTokens:0 };
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ ...stats, chat,
    series:[{ start:stats.start,end:stats.updatedAt,requests:3,tokens:1000,views:0,visitors:0 }] }))
    .mockResolvedValueOnce(Response.json({ ...stats, range:'week', chat:{ ...chat, requests:0, guests:0 } }));
  vi.stubGlobal('fetch', fetch);
  const wrapper = mount(OverviewView, { global:{ stubs:{ RouterLink:true } } });
  await flushPromises();
  const selected = (group: string) => wrapper.get(`${group} button[aria-pressed="true"]`).text();
  expect(selected('[aria-label="统计范围"]')).toBe('近一月');
  expect(selected('[aria-label="用量指标"]')).toBe('提问次数');
  expect(wrapper.get('.usage .chart-scroll svg').attributes('aria-label')).toContain('提问次数');
  await wrapper.findAll('.usage .heading button')[1]!.trigger('click');
  expect(selected('[aria-label="用量指标"]')).toBe('Token 用量');
  expect(wrapper.get('.usage .chart-scroll svg').attributes('aria-label')).toContain('Token');
  await wrapper.get('.usage [aria-label="图表类型"] button').trigger('click');
  expect(selected('.usage [aria-label="图表类型"]')).toBe('柱状图');
  expect(selected('.traffic:not(.usage) [aria-label="图表类型"]')).toBe('面积图');
  expect(wrapper.get('.usage').text()).not.toContain('日志');
  expect(wrapper.find('.usage a, .usage table').exists()).toBe(false);
  expect(fetch).toHaveBeenCalledTimes(1);
  await wrapper.get('.period button:first-child').trigger('click');
  await flushPromises();
  expect(selected('[aria-label="统计范围"]')).toBe('近七日');
  expect(wrapper.get('.usage').text()).toContain('暂无提问');
  expect(wrapper.find('.usage table').exists()).toBe(false);
  wrapper.unmount();
});
test('上报失败不影响浏览，发送标准化单路径和一次性事件号',async()=>{
  const fetch=vi.fn(async(_url:string,_options:RequestInit)=>{throw Error('network');});
  vi.stubGlobal('fetch',fetch);
  await reportView('/posts/test/');await reportView('/posts/test/');
  const payloads=fetch.mock.calls.map(call=>JSON.parse(call[1].body as string));
  expect(payloads).toHaveLength(2);expect(payloads[0].path).toBe('/posts/test');expect(payloads[0].eventId).not.toBe(payloads[1].eventId);
});

test('概览区分错误与空态，快速切换时旧结果不能覆盖新区间，图表可切换',async()=>{
  let finish!:(r:Response)=>void;
  const fetch=vi.fn().mockResolvedValueOnce(Response.json({message:'服务繁忙'},{status:503}))
    .mockResolvedValueOnce(Response.json(stats))
    .mockImplementationOnce(()=>new Promise<Response>(resolve=>finish=resolve))
    .mockResolvedValueOnce(Response.json({...stats,range:'year',views:4,visitors:3,series:[{start:stats.start,end:stats.updatedAt,views:4,visitors:3}]}));
  vi.stubGlobal('fetch',fetch);
  const wrapper=mount(OverviewView,{global:{stubs:{RouterLink:true}}});await flushPromises();
  expect(wrapper.text()).toContain('服务繁忙');expect(wrapper.find('.metrics').exists()).toBe(false);
  await wrapper.get('.admin-error button').trigger('click');await flushPromises();expect(wrapper.text()).toContain('暂无访问记录');
  const buttons=wrapper.findAll('.period .segment button');await buttons[0]!.trigger('click');await buttons[4]!.trigger('click');await flushPromises();
  expect(fetch.mock.calls[2]![1].signal.aborted).toBe(true);finish(Response.json(stats));await flushPromises();
  expect(wrapper.text()).toContain('访客 3 · 访问 4');expect(wrapper.find('.area').exists()).toBe(true);
  await wrapper.get('.traffic button[aria-pressed=false]').trigger('click');
  expect(wrapper.find('.area').exists()).toBe(false);
  expect(wrapper.findAll('.bar')).toHaveLength(1);
  expect(wrapper.get('.traffic button[aria-pressed=true]').text()).toBe('柱状图');
  wrapper.unmount();
});

test('仅首次加载显示骨架屏，切换时间时卡片和图表原位更新', async () => {
  let finish!: (response: Response) => void;
  const fetch = vi.fn().mockResolvedValueOnce(Response.json(month))
    .mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; }));
  vi.stubGlobal('fetch', fetch);
  const wrapper = mount(OverviewView, { global: { stubs: { RouterLink: true } } });
  const card = wrapper.get('.total-card').element;
  const chart = wrapper.get('.chart-scroll').element;
  expect(wrapper.get('.total-card h2').text()).toBe('累计内容阅读');
  expect(wrapper.findAll('.metrics strong .skeleton-block')).toHaveLength(5);
  expect(wrapper.find('.distribution .skeleton-mark').exists()).toBe(true);
  expect(wrapper.find('.chart-scroll .skeleton-mark').exists()).toBe(true);
  expect(wrapper.get('.traffic h2').text()).toBe('访客统计');
  expect(wrapper.text()).not.toContain('暂无数据');
  expect(wrapper.text()).not.toContain('暂无访问记录');
  expect(wrapper.find('.chart-scroll [tabindex]').exists()).toBe(false);
  await flushPromises();
  expect(wrapper.find('.skeleton-block, .skeleton-mark').exists()).toBe(false);
  expect(wrapper.get('.total-card').element).toBe(card);
  expect(wrapper.get('.chart-scroll').element).toBe(chart);
  await wrapper.get('.traffic button[aria-pressed=false]').trigger('click');
  await wrapper.get('.chart-scroll g[tabindex]').trigger('mouseenter');
  expect(wrapper.find('.hint').exists()).toBe(true);
  const week = wrapper.get('.period button:first-child');
  await week.trigger('click');
  expect(week.attributes('aria-busy')).toBe('true');
  expect(wrapper.find('.admin-skeleton').exists()).toBe(false);
  expect(wrapper.get('.total-card').element).toBe(card);
  expect(wrapper.get('.ref-main-number').text()).toBe('12');
  expect(wrapper.get('.chart-scroll').element).toBe(chart);
  expect(wrapper.text()).toContain('访客 6 · 访问 12');
  finish(Response.json({ ...month, range: 'week', reads: 4, views: 4, visitors: 2,
    series: [{ start: stats.start, end: stats.updatedAt, views: 4, visitors: 2 }] }));
  await flushPromises();
  expect(week.attributes('aria-busy')).toBe('false');
  expect(wrapper.get('.total-card').element).toBe(card);
  expect(wrapper.get('.ref-main-number').text()).toBe('4');
  expect(wrapper.get('.chart-scroll').element).toBe(chart);
  expect(wrapper.text()).toContain('访客 2 · 访问 4');
  expect(wrapper.find('.hint').exists()).toBe(false);
  expect(wrapper.find('.bar').exists()).toBe(true);
  expect(fetch.mock.calls.map(call => call[0])).toEqual(['/api/admin/overview?range=month', '/api/admin/overview?range=week']);
  wrapper.unmount();
});

test('切回原区间取消请求，切换失败恢复已展示的区间并允许再次选择', async () => {
  let finish!: (response: Response) => void;
  const fetch = vi.fn().mockResolvedValueOnce(Response.json(month))
    .mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; }))
    .mockResolvedValueOnce(Response.json({ message: '服务繁忙' }, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ ...stats, range: 'year' }));
  vi.stubGlobal('fetch', fetch);
  const wrapper = mount(OverviewView, { global: { stubs: { RouterLink: true } } });
  await flushPromises();
  const buttons = wrapper.findAll('.period button');
  await buttons[0]!.trigger('click');
  await buttons[1]!.trigger('click');
  expect(fetch.mock.calls[1]![1].signal.aborted).toBe(true);
  finish(Response.json({ ...stats, range: 'week' }));
  await flushPromises();
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(wrapper.get('.overview').attributes('aria-busy')).toBe('false');
  await buttons[4]!.trigger('click');
  await flushPromises();
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(wrapper.get('.period button[aria-pressed=true]').text()).toBe('近一月');
  expect(wrapper.get('.ref-main-number').text()).toBe('12');
  expect(wrapper.find('.admin-error').exists()).toBe(false);
  await buttons[4]!.trigger('click');
  await flushPromises();
  expect(wrapper.get('.period button[aria-pressed=true]').text()).toBe('近一年');
  expect(wrapper.get('.ref-main-number').text()).toBe('0');
  wrapper.unmount();
});
