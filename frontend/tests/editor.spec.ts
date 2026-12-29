// @vitest-environment happy-dom
import ToastHost from '../src/components/shared/ToastHost.vue';
import { mount, flushPromises } from '@vue/test-utils';
import { defineComponent, h } from 'vue';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';
import { afterEach, expect, test, vi } from 'vitest';
import EditorView from '../src/views/admin/EditorView.vue';

afterEach(() => vi.unstubAllGlobals());

test('右键分类仅打开菜单，选择、清除和取消均不删除，删除后原文可继续保存', async () => {
  const category = { id: 11, name: '例子', slug: 'example' };
  const other = { id: 12, name: '青春', slug: 'youth' };
  const original = { id: 7, title: '随笔', slug: 'notes', date: '2025-01-02T00:00:00Z', contentMarkdown: '原文',
    status: 'draft', version: 4, sticky: 0, comments: true, tags: [], categories: [category] };
  const deletes: string[] = [];
  let saved: unknown;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url.endsWith('/taxonomies')) return Response.json({ tags: [], categories: [category, other] });
    if (init?.method === 'DELETE') {
      deletes.push(url);
      if (deletes.length === 1) return Response.json({ message: '稍后重试' }, { status: 500 });
      return Response.json({ affectedPosts: 1 });
    }
    if (init?.method === 'PUT') {
      saved = JSON.parse(String(init.body));
      return Response.json({ post: { ...original, categories: [], version: 6 } });
    }
    return Response.json({ post: original });
  });
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/admin/posts/:id/edit', name: 'post-edit', component: EditorView },
    { path: '/admin/posts', component: { template: '<div />' } },
  ] });
  await router.push('/admin/posts/7/edit');
  const wrapper = mount(RouterView, { attachTo: document.body, global: { plugins: [router], stubs: { teleport: true } } });
  try {
    await flushPromises();
    const trigger = wrapper.get('#post-category');
    const option = (text: string) => wrapper.findAll('[role=option]').find(el => el.text() === text)!;
    const open = async () => { await trigger.trigger('click'); await flushPromises(); };
    const actions = () => wrapper.findAll('[role=menuitem]');
    await open();
    await option('青春').trigger('contextmenu');
    expect(actions().map(item => item.text())).toEqual(['选择', '删除']);
    expect(trigger.text()).toBe('例子');
    await actions()[0]!.trigger('keydown', { key: 'Escape' });
    expect(actions()).toHaveLength(0);
    await option('青春').trigger('contextmenu');
    await actions()[0]!.trigger('click');
    expect(trigger.text()).toBe('青春');
    await open();
    await option('清除分类').trigger('contextmenu');
    expect(actions()).toHaveLength(0);
    await option('清除分类').trigger('click');
    expect(deletes).toEqual([]);
    await open();
    await option('例子').trigger('click');
    await wrapper.get('#article-markdown').setValue('还没保存的正文');
    for (const attempt of [1, 2]) {
      await open();
      await option('例子').trigger('contextmenu');
      expect(deletes).toHaveLength(attempt - 1);
      await actions()[1]!.trigger('click');
      await flushPromises();
      expect(deletes.at(-1)).toBe('/api/admin/categories/11');
      expect(wrapper.find('dialog').exists()).toBe(false);
      expect(trigger.text()).toBe(attempt === 1 ? '例子' : '选择或输入分类');
    }
    await open();
    expect(wrapper.findAll('[role=option]').map(el => el.text())).toEqual(['青春']);
    await trigger.trigger('click');
    await wrapper.findAll('button').find(el => el.text() === '保存为草稿')!.trigger('click');
    await flushPromises();
    expect(saved).toMatchObject({ version: 5, post: { contentMarkdown: '还没保存的正文', categories: [] } });
  } finally { wrapper.unmount(); }
});

test('编辑已有文章保留分类标签 slug、置顶数值和精确日期，重复点击只保存一次', async () => {
  const original = {
    id: 7, slug: 'video-note', title: '视频笔记', summary: null, cover: null, contentMarkdown: '正文', contentText: '正文',
    contentHtml: '<p>正文</p>', wordCount: 2, readingMinutes: 1, status: 'published' as const, date: '2024-01-02T03:04:05.678Z',
    lastMod: '2024-02-01T00:00:00.000Z', sticky: 9, comments: true, createdAt: '2024-01-01T00:00:00.000Z', updatedAt: '2024-02-01T00:00:00.000Z',
    deletedAt: null, version: 7, tags: [{ id: 1, name: 'video', slug: 'video' }, { id: 2, name: '排版', slug: 'typography' }],
    categories: [{ id: 3, name: '教程', slug: 'guide' }],
  };
  let savedBody: any, finishSave!: (response: Response) => void;
  const fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === '/api/admin/taxonomies') return Promise.resolve(Response.json({ tags: original.tags, categories: original.categories }));
    if (url.endsWith('/model-config')) return Promise.resolve(Response.json({ config: null }));
    if (init?.method === 'PUT') {
      savedBody = JSON.parse(String(init.body));
      return new Promise<Response>((resolve) => { finishSave = resolve; });
    }
    return Promise.resolve(Response.json({ post: original }));
  });
  vi.stubGlobal('fetch', fetch);
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/admin/posts', component: { template: '<div />' } },
    { path: '/admin/posts/:id/edit', name: 'post-edit', component: EditorView },
    { path: '/posts/:slug', component: { template: '<div />' } },
  ] });
  await router.push('/admin/posts/7/edit'); await router.isReady();
  const wrapper = mount(defineComponent({ render: () => h(RouterView) }), { global: { plugins: [router] } });
  await flushPromises();
  expect((wrapper.get('#post-tags').element as HTMLInputElement).value).toBe('video，排版');
  expect(wrapper.get('.markdown-preview article').text()).toBe('正文');
  expect(wrapper.get('#post-category').text()).toBe('教程');
  expect(wrapper.get('#post-date').attributes('title')).toBe('2024-01-02 11:04:05');
  const save = wrapper.findAll('button').find((button) => button.text().includes('发布更新'))!;
  await save.trigger('click');
  await save.trigger('click');
  expect(fetch.mock.calls.filter(([, init]) => init?.method === 'PUT')).toHaveLength(1);
  expect(savedBody).toMatchObject({ status: 'published', version: 7 });
  expect(savedBody.post).not.toHaveProperty('lastMod');
  expect(savedBody.post).toMatchObject({
    date: original.date,
    sticky: 9,
    tags: [{ name: 'video', slug: 'video' }, { name: '排版', slug: 'typography' }],
    categories: [{ name: '教程', slug: 'guide' }],
  });
  const toasts = mount(ToastHost);
  finishSave(Response.json({ post: { ...original, ...savedBody.post, status: 'published', version: 8, updatedAt: '2026-01-01T00:00:00.000Z' } }));
  await flushPromises();
  expect(toasts.text()).toContain('文章已发布');
  toasts.unmount();
  expect(wrapper.text()).toContain('版本 8');
  wrapper.unmount();
});

test('草稿保存前校验必填项，成功后恢复原值或返回列表不提示放弃修改', async () => {
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/admin/posts', component: { template: '<div />' } },
    { path: '/admin/posts/new', name: 'post-new', component: EditorView },
    { path: '/admin/posts/:id/edit', name: 'post-edit', component: EditorView },
  ] });
  let saved: Record<string, unknown> | undefined;
  const writes: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    if (input.endsWith('taxonomies')) return Response.json({ tags: [], categories: [] });
    if (init?.body) {
      const { post, status } = JSON.parse(String(init.body));
      writes.push(status);
      if (post.slug === 'taken') return Response.json({ code:'SLUG_CONFLICT', message:'固定链接已占用' }, { status:409 });
      saved = { ...post, id: 5, version: 1, status };
    }
    return Response.json({ post: saved });
  }));
  await router.push('/admin/posts/new');
  const wrapper = mount(defineComponent({ render: () => h(RouterView, { key: router.currentRoute.value.path }) }),
    { attachTo: document.body, global: { plugins: [router] } });
  const toasts = mount(ToastHost);
  const save = async () => {
    await wrapper.findAll('button').find(el => el.text() === '保存为草稿')!.trigger('click');
    await flushPromises();
  };
  const unload = () => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };
  try {
    await flushPromises();
    await wrapper.get('#post-title').setValue('   ');
    await wrapper.get('#article-markdown').setValue('正文');
    await save();
    expect(wrapper.findAll('input[aria-invalid=true]')).toHaveLength(2);
    expect(toasts.text()).toContain('请填写固定链接和文章标题');
    expect(document.activeElement?.id).toBe('post-slug');
    await wrapper.get('#post-title').setValue('笔记');
    await wrapper.get('#post-slug').setValue('a/b');
    await save();
    expect(writes).toEqual([]);
    await wrapper.get('#post-slug').setValue('taken');
    await save();
    expect(unload()).toBe(true);
    expect(toasts.text()).toContain('固定链接已占用');
    expect((wrapper.get('#article-markdown').element as HTMLTextAreaElement).value).toBe('正文');
    await wrapper.get('#post-slug').setValue('draft-first');
    await wrapper.get('#post-date').trigger('click');
    const time = document.querySelector<HTMLInputElement>('.time-range-menu input')!;
    time.value = '2026-01-01T00:05:06';
    time.dispatchEvent(new Event('input'));
    document.querySelector<HTMLButtonElement>('.time-range-apply')!.click();
    await save();
    expect(saved?.date).toBe('2025-12-31T16:05:06.000Z');
    expect(saved).not.toHaveProperty('lastMod');
    expect(router.currentRoute.value.path).toBe('/admin/posts/5/edit');
    expect(writes).toEqual(['draft', 'draft']);
    expect(unload()).toBe(false);
    await wrapper.get('#post-title').setValue('新标题');
    expect(unload()).toBe(true);
    await wrapper.get('#post-title').setValue('笔记');
    expect(unload()).toBe(false);
    await router.push('/admin/posts');
    expect(router.currentRoute.value.path).toBe('/admin/posts');
  } finally {
    wrapper.unmount();
    toasts.unmount();
  }
});
