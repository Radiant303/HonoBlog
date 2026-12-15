// @vitest-environment happy-dom
import ToastHost from '../src/components/shared/ToastHost.vue';
import { mount, flushPromises } from '@vue/test-utils';
import { createRouter, createMemoryHistory } from 'vue-router';
import { afterEach, expect, test, vi } from 'vitest';
import { signaturePaths } from '../src/utils/signature';
import SettingsView from '../src/views/admin/SettingsView.vue';

afterEach(()=>vi.unstubAllGlobals());

const configuration = {
  version: 2, oauth: { configured: false },
  settings: { title: '测试博客', author: 'Admin', social: [], signature: { mode: 'auto', paths: [] }, reward: {} },
};
async function openSettings() {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/settings', component: SettingsView }] });
  await router.push('/settings');
  const view = mount(SettingsView, { global: { plugins: [router] } });
  return { router, view };
}

test('设置首次返回缺少社交链接时自动恢复，慢请求期间切换栏目不会留下空白', async () => {
  let reads = 0, complete!: (value: Response) => void;
  vi.stubGlobal('fetch', async (path: string) => {
    if (path.endsWith('model-config')) return Response.json({ config: null });
    if (++reads === 1) return Response.json({ ...configuration, settings: { ...configuration.settings, social: null } });
    return new Promise<Response>(resolve => { complete = resolve; });
  });
  const { router, view } = await openSettings();
  try {
    await flushPromises();
    expect(reads).toBe(2);
    expect(view.find('.settings-panel .admin-skeleton').exists()).toBe(true);
    await router.replace('#settings-hero');
    complete(Response.json(configuration));
    await flushPromises();
    expect(view.find('#site-title').exists()).toBe(false);
    await view.get('#hero-name').setValue('首页草稿');
    await router.replace('#settings-basic'); await flushPromises();
    expect(view.get<HTMLInputElement>('#site-title').element.value).toBe('测试博客');
    await router.replace('#settings-hero'); await flushPromises();
    expect(view.get<HTMLInputElement>('#hero-name').element.value).toBe('首页草稿');
    expect(reads).toBe(2);
  } finally { view.unmount(); }
});

test('连续收到异常设置时禁用保存并显示重试，重试成功后恢复表单', async () => {
  let reads = 0;
  vi.stubGlobal('fetch', async (path: string) => {
    if (path.endsWith('model-config')) return Response.json({ config: null });
    if (++reads === 1) return Response.json({ ...configuration, settings: null });
    if (reads === 2) return Response.json({ ...configuration, settings: { ...configuration.settings, reward: null } });
    return Response.json(configuration);
  });
  const { view } = await openSettings();
  try {
    await flushPromises();
    expect(reads).toBe(2);
    expect(view.get('.settings-panel [role=alert]').text()).toContain('重试');
    expect(view.get<HTMLButtonElement>('.admin-page-actions button').element.disabled).toBe(true);
    await view.get('.settings-message button').trigger('click'); await flushPromises();
    expect(reads).toBe(3);
    expect(view.get<HTMLInputElement>('#site-title').element.value).toBe('测试博客');
    expect(view.get<HTMLButtonElement>('.admin-page-actions button').element.disabled).toBe(false);
    expect(view.find('.settings-message').exists()).toBe(false);
  } finally { view.unmount(); }
});

test('组件渲染异常只影响当前设置面板，重试保留未保存的设置', async () => {
  vi.stubGlobal('fetch', async (path: string) => Response.json(path.endsWith('model-config') ? { config: null } : configuration));
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/settings', component: SettingsView }] });
  await router.push('/settings#settings-hero');
  let fail = true;
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const view = mount(SettingsView, { global: { plugins: [router], stubs: {
    SignatureEditor: { render() { if (fail) throw new Error('签名预览异常'); return '签名预览'; } },
  } } });
  try {
    await flushPromises();
    await view.get('#hero-name').setValue('正在编辑');
    await router.replace('#settings-basic'); await flushPromises();
    expect(view.get('[role=alert]').text()).toContain('设置面板显示失败');
    expect(view.get<HTMLButtonElement>('.admin-page-actions button').element.disabled).toBe(true);
    fail = false;
    await view.get('[role=alert] button').trigger('click'); await flushPromises();
    expect(view.get('#settings-basic').text()).toContain('签名预览');
    await router.replace('#settings-hero'); await flushPromises();
    expect(view.get<HTMLInputElement>('#hero-name').element.value).toBe('正在编辑');
  } finally { view.unmount(); log.mockRestore(); }
});
test('纯路径保留描边、填充和宽度，拒绝脚本、引用、无效路径及过大签名',()=>{
  const paths=signaturePaths('<svg xmlns="http://www.w3.org/2000/svg"><g stroke-width="3" fill="none"><path d="M0 1Q2 3 4 5"/></g><path d="M0 0L10 5L10 10Z"/></svg>');
  expect(paths[0]).toMatchObject({width:3,filled:false}); expect(paths[1]?.filled).toBe(true);
  for(const text of ['<script/>','<path d="M1"/>','<path d="M1 2L3 4" onload="x"/>','<use href="/x"/>','<path d="M1 2L3 4"/>'.repeat(257)]) {
    expect(()=>signaturePaths(`<svg>${text}</svg>`)).toThrow();
  }
});

test('模型回读失败、模型草稿不完整时可保存常规配置，切换后保留草稿并隐藏密钥',async()=>{
  const initial={version:0,oauth:{configured:true},settings:{title:'旧标题',author:'Admin',social:[],signature:{mode:'auto',paths:[]},reward:{}}};
  const requests=vi.fn(async(path:string,init:RequestInit)=>{
    if(path.endsWith('model-config')) return Response.json({message:'模型读取失败'},{status:503});
    return Response.json(init.body?{version:1,settings:JSON.parse(String(init.body)).settings}:initial);
  });
  vi.stubGlobal('fetch',requests);
  const router=createRouter({history:createMemoryHistory(),routes:[{path:'/settings',component:SettingsView}]});
  await router.push('/settings');
  const view=mount(SettingsView,{global:{plugins:[router]}}); await flushPromises();
  expect(view.get('#settings-basic').text()).not.toMatch(/副标题|关键词/);
  expect(view.get('#settings-basic').text()).toContain('页脚文案');
  await view.get('#site-title').setValue('新标题');
  await router.replace('#settings-ai'); await flushPromises();
  await view.get('#api-key').setValue('draft'); await view.get('#reveal-key').trigger('click');
  await router.replace('#settings-basic'); await flushPromises();
  const toasts = mount(ToastHost);
  await view.get('.admin-page-actions button').trigger('click'); await flushPromises();
  expect(requests.mock.calls).toHaveLength(3);
  const [url,options]=requests.mock.calls[2]!;
  expect(url).toBe('/api/admin/settings');
  expect(JSON.parse(String(options.body))).toEqual({settings:{...initial.settings,title:'新标题'},version:0});
  expect(toasts.text()).toContain('常规设置已保存');
  toasts.unmount();
  await router.replace('#settings-ai'); await flushPromises();
  expect((view.get('#api-key').element as HTMLInputElement).value).toBe('draft');
  expect(view.get('#api-key').attributes('type')).toBe('password');
  view.unmount();
});

test('GitHub 登录配置在后台保存到 SQLite，密钥留空沿用且回读不回显密钥', async () => {
  const initial = { version: 0, oauth: { configured: false, clientId: null, callbackUrl: null, hasClientSecret: false, source: null },
    settings: { title: '旧标题', author: 'Admin', social: [], signature: { mode: 'auto', paths: [] }, reward: {} } };
  const oauthBodies: unknown[] = [];
  const requests = vi.fn(async (path: string, init: RequestInit) => {
    if (path.endsWith('model-config')) return Response.json({ config: null });
    if (path === '/api/admin/oauth' && init.method === 'PUT') {
      const body = JSON.parse(String(init.body)); oauthBodies.push(body);
      return Response.json({ configured: true, clientId: body.clientId, callbackUrl: body.callbackUrl, hasClientSecret: true, source: 'database' });
    }
    return Response.json(initial);
  });
  vi.stubGlobal('fetch', requests);
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/settings', component: SettingsView }] });
  await router.push('/settings#settings-services');
  const view = mount(SettingsView, { global: { plugins: [router] } }); await flushPromises();
  await view.get('#oauth-client-id').setValue('db-client');
  await view.get('#oauth-client-secret').setValue('db-secret');
  await view.get('#oauth-callback-url').setValue('https://blog.example/api/auth/github/callback');
  await view.get('#save-oauth').trigger('click'); await flushPromises();
  expect(oauthBodies[0]).toEqual({ clientId: 'db-client', clientSecret: 'db-secret', callbackUrl: 'https://blog.example/api/auth/github/callback' });
  expect(view.text()).toContain('状态：已配置');
  expect((view.get('#oauth-client-secret').element as HTMLInputElement).value).toBe('');
  expect(view.html()).not.toContain('db-secret');
  await view.get('#oauth-client-id').setValue('db-client-2');
  await view.get('#save-oauth').trigger('click'); await flushPromises();
  expect(oauthBodies[1]).toEqual({ clientId: 'db-client-2', callbackUrl: 'https://blog.example/api/auth/github/callback' });
  view.unmount();
});
