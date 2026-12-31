// @vitest-environment happy-dom
import { adminLocale } from '../src/common/i18n/admin';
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

test('切换语言只在保存成功后生效，保留自定义站点名称', async () => {
  const settings = { ...configuration.settings, language: 'zh-CN' };
  let fail = true;
  vi.stubGlobal('fetch', async (path: string, options: RequestInit) => {
    if (path.endsWith('model-config')) return Response.json({ config: null });
    if (options.method === 'PUT') {
      if (fail) return Response.json({ code: 'CONFLICT' }, { status: 409 });
      return Response.json({ settings: JSON.parse(String(options.body)).settings, version: 3 });
    }
    return Response.json({ ...configuration, settings });
  });
  const { view, router } = await openSettings();
  try {
    await flushPromises();
    const select = view.get('#site-language');
    await select.trigger('click');
    await select.trigger('keydown', { key: 'End' });
    await select.trigger('keydown', { key: 'Enter' });
    expect(select.text()).toBe('English');
    const save = view.get('.admin-page-actions button');
    await save.trigger('click');
    await flushPromises();
    expect(view.get('h1').text()).toBe('站点设置');
    expect(select.text()).toBe('English');
    fail = false;
    await save.trigger('click');
    await flushPromises();
    expect(view.get('h1').text()).toBe('Site settings');
    expect(select.attributes('aria-label')).toBe('Language');
    expect(view.get<HTMLInputElement>('#site-title').element.value).toBe('测试博客');
    await router.replace('#settings-ai');
    expect(view.text()).toContain('Reasoning effort');
    expect(view.text()).toContain('Model default');
  } finally {
    view.unmount();
    adminLocale.value = 'zh-CN';
  }
});

test('日志管理复用设置面板，加载时预留表单，切回后保留编辑值', async () => {
  let complete!: (value: Response) => void;
  const fetch = vi.fn(async (path: string) => {
    if (path.endsWith('log-retention')) return new Promise<Response>(resolve => { complete = resolve; });
    return Response.json(path.endsWith('model-config') ? { config: null } : configuration);
  });
  vi.stubGlobal('fetch', fetch);
  const { router, view } = await openSettings();
  try {
    await flushPromises();
    await router.replace('#settings-ai');
    const panel = view.get('.settings-panel').element;
    await router.replace('#settings-logs');
    expect(view.get('#settings-logs').element).toBe(panel);
    expect(view.findAll('#settings-logs .skeleton-block.control')).toHaveLength(3);
    const save = view.get('.admin-page-actions button[type=submit]');
    expect(save.text()).toBe('保存保留期限');
    expect(save.find('.icon-check').exists()).toBe(true);
    expect(save.attributes('form')).toBe(view.get('#settings-logs form').attributes('id'));
    expect(save.attributes('disabled')).toBeDefined();
    expect(view.find('#settings-logs button[type=submit]').exists()).toBe(false);
    complete(Response.json({ viewsDays: 400, auditDays: 365, chatDays: 90 }));
    await flushPromises();
    expect(view.findAll('#settings-logs input')).toHaveLength(3);
    expect(save.attributes('disabled')).toBeUndefined();
    await view.get('#settings-logs input').setValue('120');
    await router.replace('#settings-basic');
    expect(view.get('.admin-page-actions button').text()).toBe('保存全部设置');
    await router.replace('#settings-logs');
    expect(view.get('.admin-page-actions button').attributes('disabled')).toBeUndefined();
    expect(view.get<HTMLInputElement>('#settings-logs input').element.value).toBe('120');
    expect(fetch.mock.calls.filter(([path]) => path.endsWith('log-retention'))).toHaveLength(1);
  } finally { view.unmount(); }
});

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
    expect(view.get('.settings-panel').text()).toContain('站点名称');
    expect(view.find('#site-title').exists()).toBe(false);
    await router.replace('#settings-appearance');
    expect(view.findAll('.color-swatch')).toHaveLength(7);
    expect(view.findAll('.switch-field .skeleton-block')).toHaveLength(2);
    await router.replace('#settings-services');
    expect(view.get('.oauth-settings').text()).toContain('GitHub 登录');
    expect(view.get('.oauth-settings').text()).not.toContain('未配置');
    expect(view.get<HTMLButtonElement>('#save-oauth').element.disabled).toBe(true);
    await router.replace('#settings-hero');
    const hero = view.get('.general .settings-section').element;
    expect(view.get('.general').text()).toContain('首页昵称');
    expect(view.find('.general .skeleton-block').exists()).toBe(true);
    complete(Response.json(configuration));
    await flushPromises();
    expect(view.get('.general .settings-section').element).toBe(hero);
    expect(view.find('.settings-panel .skeleton-block').exists()).toBe(false);
    expect(view.find('#site-title').exists()).toBe(false);
    await view.get('#hero-name').setValue('首页草稿');
    await router.replace('#settings-basic'); await flushPromises();
    expect(view.get<HTMLInputElement>('#site-title').element.value).toBe('测试博客');
    await router.replace('#settings-hero'); await flushPromises();
    expect(view.get<HTMLInputElement>('#hero-name').element.value).toBe('首页草稿');
    expect(reads).toBe(2);
  } finally { view.unmount(); }
});

test('模型和常规设置分别填充，模型慢响应保留可编辑的站点信息', async () => {
  let finish!: (response: Response) => void;
  vi.stubGlobal('fetch', async (path: string) => path.endsWith('model-config')
    ? new Promise<Response>(resolve => { finish = resolve; })
    : Response.json(configuration));
  const { router, view } = await openSettings();
  try {
    await flushPromises();
    await view.get('#site-title').setValue('编辑中的标题');
    expect(view.get('.settings-panel').attributes('aria-busy')).toBe('false');
    await router.replace('#settings-ai');
    const api = view.get('#api-heading').element;
    expect(view.get('.model-settings').text()).toContain('上下文长度');
    expect(view.find('#base-url').exists()).toBe(false);
    expect(view.findAll('.model-settings .skeleton-block')).toHaveLength(7);
    expect(view.get<HTMLButtonElement>('.admin-page-actions button').element.disabled).toBe(true);
    finish(Response.json({ config: null }));
    await flushPromises();
    expect(view.get('#api-heading').element).toBe(api);
    expect(view.find('.model-settings .skeleton-block').exists()).toBe(false);
    expect(view.get<HTMLInputElement>('#base-url').element.value).toBe('https://api.openai.com/v1');
    const output = view.get<HTMLInputElement>('#max-output-tokens');
    expect(output.element.value).toBe('32768');
    await output.setValue('');
    expect(output.attributes('aria-invalid')).toBe('true');
    expect(view.get('#output-hint').text()).toContain('正整数');
    await output.setValue('16384');
    expect(output.attributes('aria-invalid')).toBe('false');
    await router.replace('#settings-basic');
    expect(view.get<HTMLInputElement>('#site-title').element.value).toBe('编辑中的标题');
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
    SignatureEditor: { inheritAttrs: false, render() { if (fail) throw new Error('签名预览异常'); return '签名预览'; } },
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
  const basicSettings = view.get('#settings-basic').text();
  expect(basicSettings).not.toContain('副标题');
  expect(basicSettings).not.toContain('关键词');
  expect(basicSettings).toContain('页脚文案');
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
