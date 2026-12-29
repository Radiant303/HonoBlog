import { flushPromises, mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';
import { afterEach, expect, test, vi } from 'vitest';
import { UI } from '../src/common/ui';
import MarkdownPreview from '../src/components/admin/MarkdownPreview.vue';
import AboutEditor from '../src/views/admin/AboutEditor.vue';

afterEach(() => vi.unstubAllGlobals());

test('关于页面直接显示已保存的正文，输入只在本地预览，连续修改时只应用最新结果', async () => {
  const page = { title: '关于', description: '介绍', comments: true, contentMarkdown: '初稿', version: 1 };
  const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
    const data = init?.method === 'PUT' ? JSON.parse(String(init.body)) : page;
    return Response.json({ ...data, contentHtml: '<p>' + data.contentMarkdown + '</p>' });
  });
  vi.stubGlobal('fetch', fetch);
  const post = vi.fn(), terminate = vi.fn();
  let reply!: (html: string | null) => void;
  vi.stubGlobal('Worker', class {
    postMessage = post;
    terminate = terminate;
    onmessage!: (event: { data: unknown }) => void;
    constructor() {
      reply = html => this.onmessage({ data: html && { html, wordCount: 2 } });
    }
  });
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/admin/pages/about', component: AboutEditor },
  ] });
  await router.push('/admin/pages/about');
  const wrapper = mount(RouterView, { global: { plugins: [router] } });
  const split = wrapper.get('.editor-split').element;
  expect(wrapper.get('fieldset').attributes('disabled')).toBeDefined();
  expect(wrapper.get<HTMLInputElement>('input[readonly]').element.value).toBe('/about');
  expect(wrapper.findAll('.editor-pane .skeleton-prose')).toHaveLength(2);
  expect(wrapper.get('.editor-meta').text()).toContain('页面标题');
  expect(wrapper.text()).not.toContain('输入 Markdown 后显示预览');
  expect(wrapper.text()).not.toContain('0 字符');
  await wrapper.get('#about-form').trigger('submit');
  await flushPromises();
  expect(wrapper.get('.editor-split').element).toBe(split);
  expect(wrapper.find('.skeleton-block').exists()).toBe(false);
  expect(wrapper.get('fieldset').attributes('disabled')).toBeUndefined();
  const input = wrapper.get('.markdown-input');
  const article = wrapper.get('.markdown-preview article');
  expect(article.text()).toBe('初稿');
  expect(post).not.toHaveBeenCalled();

  for (const value of ['改', '改写', '最新']) await input.setValue(value);
  expect(post.mock.calls).toEqual([['改']]);
  reply('<p>改</p>');
  await nextTick();
  expect(article.text()).toBe('初稿');
  expect(post.mock.calls).toEqual([['改'], ['最新']]);
  reply('<p>最新</p>');
  await nextTick();
  expect(article.text()).toBe('最新');

  await input.setValue('删除前');
  await input.setValue('');
  reply('<p>删除前</p>');
  await nextTick();
  expect(article.text()).toBe('');
  await input.setValue('初稿');
  expect(article.text()).toBe('初稿');
  expect(post).toHaveBeenCalledTimes(3);

  await input.setValue('终稿');
  reply(null);
  await nextTick();
  await wrapper.get('.markdown-preview [role="alert"] button').trigger('click');
  expect(terminate).toHaveBeenCalledOnce();
  expect(post).toHaveBeenCalledTimes(5);
  expect(post).toHaveBeenLastCalledWith('终稿');
  reply('<p>终稿</p>');
  await nextTick();
  expect(article.text()).toBe('终稿');
  expect(fetch).toHaveBeenCalledTimes(1);

  await wrapper.get('#about-form').trigger('submit');
  await flushPromises();
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(JSON.parse(String(fetch.mock.calls[1]![1]?.body))).toEqual({ ...page, contentMarkdown: '终稿' });
  wrapper.unmount();
  expect(terminate).toHaveBeenCalledTimes(2);
});

test('关于内容加载失败后可重试，等待期间离开页面会取消读取', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ message: '服务繁忙' }, { status: 503 }))
    .mockImplementationOnce(() => new Promise(() => {}));
  vi.stubGlobal('fetch', fetch);
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/about', component: AboutEditor }, { path: '/next', component: { template: '<p>下一页</p>' } },
  ] });
  await router.push('/about');
  const wrapper = mount(RouterView, { global: { plugins: [router] } });
  try {
    await flushPromises();
    expect(wrapper.find('.skeleton-block').exists()).toBe(false);
    await wrapper.get('.admin-error button').trigger('click');
    expect(wrapper.find('.editor-split .skeleton-block').exists()).toBe(true);
    await router.push('/next');
    await nextTick();
    expect(wrapper.text()).toContain('下一页');
    expect(fetch.mock.calls[1]![1].signal.aborted).toBe(true);
  } finally { wrapper.unmount(); }
});

test('关于内容保存失败后保留草稿，重试成功后以服务端返回的内容为准', async () => {
  const page = { title: '关于', description: '介绍', comments: true, contentMarkdown: '正文', version: 1 };
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ ...page, contentHtml: '<p>正文</p>' }))
    .mockResolvedValueOnce(Response.json({ message: '服务繁忙' }, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ ...page, title: '新标题', version: 2, contentHtml: '<p>保存后的正文</p>' }));
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('Worker', undefined);
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/admin/pages/about', component: AboutEditor },
  ] });
  await router.push('/admin/pages/about');
  const toast = vi.spyOn(UI, 'toast');
  const wrapper = mount(RouterView, { global: { plugins: [router] } });
  try {
    await flushPromises();
    const title = wrapper.get<HTMLInputElement>('input[required]');
    await title.setValue(' 新标题 ');
    const form = wrapper.get('#about-form');
    await form.trigger('submit');
    await flushPromises();
    expect(toast).toHaveBeenCalledWith('关于内容保存失败', { type: 'error', description: '服务繁忙' });
    expect(title.element.value).toBe(' 新标题 ');
    expect(wrapper.get('fieldset').attributes('disabled')).toBeUndefined();
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);

    await form.trigger('submit');
    await flushPromises();
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(fetch.mock.calls[2]![1].method).toBe('PUT');
    expect(JSON.parse(fetch.mock.calls[2]![1].body)).toEqual({ ...page, title: ' 新标题 ' });
    expect(title.element.value).toBe('新标题');
    expect(wrapper.get('.markdown-preview article').text()).toBe('保存后的正文');
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
    expect(toast).toHaveBeenLastCalledWith('关于内容已更新');
  } finally {
    wrapper.unmount();
    toast.mockRestore();
  }
});

test('相同段落可重复增删，修改正文保留未变动的嵌入节点', async () => {
  const paragraph = '<p>重复段落</p>';
  const embed = '<div class="embed-frame"><iframe></iframe></div>';
  const wrapper = mount(MarkdownPreview, { props: { html: embed + paragraph, loading: false, error: '' } });
  const frame = wrapper.get('iframe').element;
  await wrapper.setProps({ html: embed + paragraph + paragraph });
  expect(wrapper.findAll('p')).toHaveLength(2);
  await wrapper.setProps({ html: embed + paragraph });
  expect(wrapper.findAll('p')).toHaveLength(1);
  expect(wrapper.get('iframe').element).toBe(frame);
  await wrapper.setProps({ html: paragraph + embed + paragraph });
  expect(wrapper.get('iframe').element).toBe(frame);
  wrapper.unmount();
});
