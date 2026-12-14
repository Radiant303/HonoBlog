// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils';
import { createRouter, createMemoryHistory } from 'vue-router';
import { afterEach, expect, test, vi } from 'vitest';
import { signaturePaths } from '../src/utils/signature';
import SettingsView from '../src/views/admin/SettingsView.vue';

afterEach(()=>vi.unstubAllGlobals());
test('纯路径保留描边、填充和宽度，拒绝脚本、引用、无效路径及过大签名',()=>{
  const paths=signaturePaths('<svg xmlns="http://www.w3.org/2000/svg"><g stroke-width="3" fill="none"><path d="M0 1Q2 3 4 5"/></g><path d="M0 0L10 5L10 10Z"/></svg>');
  expect(paths[0]).toMatchObject({width:3,filled:false}); expect(paths[1]?.filled).toBe(true);
  for(const text of ['<script/>','<path d="M1"/>','<path d="M1 2L3 4" onload="x"/>','<use href="/x"/>','<path d="M1 2L3 4"/>'.repeat(257)]) {
    expect(()=>signaturePaths(`<svg>${text}</svg>`)).toThrow();
  }
});

test('模型回读失败、模型草稿不完整时可保存常规配置，切换后保留草稿并隐藏密钥',async()=>{
  const initial={version:0,oauth:{configured:true},settings:{title:'旧标题',author:'Admin',keywords:[],social:[],signature:{mode:'auto',paths:[]},reward:{}}};
  const requests=vi.fn(async(path:string,init:RequestInit)=>{
    if(path.endsWith('model-config')) return Response.json({message:'模型读取失败'},{status:503});
    return Response.json(init.body?{version:1,settings:JSON.parse(String(init.body)).settings}:initial);
  });
  vi.stubGlobal('fetch',requests);
  const router=createRouter({history:createMemoryHistory(),routes:[{path:'/settings',component:SettingsView}]});
  await router.push('/settings');
  const view=mount(SettingsView,{global:{plugins:[router]}}); await flushPromises();
  await view.get('#site-title').setValue('新标题');
  await router.replace('#settings-ai'); await flushPromises();
  await view.get('#api-key').setValue('draft'); await view.get('#reveal-key').trigger('click');
  await router.replace('#settings-basic'); await flushPromises();
  await view.get('.admin-page-actions button').trigger('click'); await flushPromises();
  expect(requests.mock.calls).toHaveLength(3);
  const [url,options]=requests.mock.calls[2]!;
  expect(url).toBe('/api/admin/settings');
  expect(JSON.parse(String(options.body))).toEqual({settings:{...initial.settings,title:'新标题'},version:0});
  expect(view.text()).toContain('常规设置已保存');
  await router.replace('#settings-ai'); await flushPromises();
  expect((view.get('#api-key').element as HTMLInputElement).value).toBe('draft');
  expect(view.get('#api-key').attributes('type')).toBe('password');
  view.unmount();
});
