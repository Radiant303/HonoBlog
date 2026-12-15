// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils';
import { afterEach, expect, test, vi } from 'vitest';
import OverviewView from '../src/views/admin/OverviewView.vue';
import { reportView } from '../src/api/views';

const stats={views:0,visitors:0,start:'2026-01-01T00:00:00Z',updatedAt:'2026-01-03T00:00:00Z',timezone:'Asia/Shanghai',reads:0,postReads:0,interactions:0,today:0,yesterday:0,series:[]};
afterEach(()=>vi.unstubAllGlobals());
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
    .mockResolvedValueOnce(Response.json({...stats,views:4,visitors:3,series:[{start:stats.start,end:stats.updatedAt,views:4,visitors:3}]}));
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
