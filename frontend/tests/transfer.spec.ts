import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, expect, test, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';
import { maxArchiveBytes, type ContentArchive } from '../src/common/transfer';
import { archiveFiles } from '../src/utils/transfer';
import DataTransfer from '../src/views/admin/DataTransfer.vue';
import SettingsView from '../src/views/admin/SettingsView.vue';

const body = JSON.stringify({ format: 'honoblog-content', version: 1, exportedAt: '2026-01-01T00:00:00.000Z' });
const result = {
  added: { published: 1, drafts: 1, projects: 0, friends: 0, about: 0 },
  publicCount: 1, skipped: [{ kind: 'posts', title: '初见', key: 'welcome', reason: '地址已存在' }], previewId: 'example',
};
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

test('大文件按 UTF-8 字节数拆分，保留顺序、格式和全部记录，关于页只导出一次', async () => {
  const data: ContentArchive = {
    format: 'honoblog-content', version: 1, exportedAt: '2025-12-31T16:05:00.000Z',
    posts: Array.from({ length: 6 }, (_, i) => ({ slug: 'post-' + i, contentMarkdown: '文字🌅'.repeat(10) })),
    friends: [{ title: '朋友' }], projects: [{ title: '项目' }], about: { title: '关于' },
  };
  const [file] = archiveFiles(data);
  expect(file!.name).toBe('honoblog-2026-01-01.json');
  expect(JSON.parse(await file!.text())).toEqual(data);
  const files = archiveFiles(data, 440);
  expect(files.length).toBeGreaterThan(1);
  expect(files.every(part => part.size <= 440)).toBe(true);
  const parts = await Promise.all(files.map(async part => JSON.parse(await part.text()) as ContentArchive));
  expect(parts.every(part => part.format === data.format && part.version === data.version)).toBe(true);
  expect(parts.map(part => part.about).filter(Boolean)).toEqual([data.about]);
  for (const kind of ['posts', 'friends', 'projects'] as const) {
    expect(parts.flatMap(part => part[kind])).toEqual(data[kind]);
  }
});

test('分卷时只在同一数组的相邻记录间计入逗号，刚好达到上限时保留整卷', async () => {
  const post = { title: '记录🌅' };
  const data: ContentArchive = {
    format: 'honoblog-content', version: 1, exportedAt: '2026-01-01T00:00:00.000Z',
    posts: [post, post], friends: [], projects: [], about: null,
  };
  const limit = new TextEncoder().encode(JSON.stringify(data)).length;
  const files = archiveFiles({ ...data, posts: [post, post, post, post] }, limit);
  expect(files.map(file => file.size)).toEqual([limit, limit]);
  for (const file of files) expect(JSON.parse(await file.text())).toEqual(data);
  expect(archiveFiles(data, limit - 1)).toHaveLength(2);
  expect(() => archiveFiles({ ...data, posts: [{ title: '字'.repeat(limit) }] }, limit))
    .toThrow('单条内容超过导入上限');
});

async function select(input: HTMLInputElement, file = new File([body], 'content.json')) {
  Object.defineProperty(input, 'files', { configurable: true, value: [file] });
  input.dispatchEvent(new Event('change'));
  await flushPromises();
}

test('设置入口独立于保存操作，选文件仅预览，确认后提交原文和预览标识', async () => {
  const fetch = vi.fn(async (url: string, _options: RequestInit) => {
    if (url.endsWith('model-config')) return Response.json({ config: null });
    if (url.endsWith('settings')) return Response.json({ version: 0, oauth: { configured: false },
      settings: { title: '站点', author: '测试', signature: { paths: [] }, social: [], reward: {} } });
    return Response.json(result);
  });
  vi.stubGlobal('fetch', fetch);
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/settings', component: SettingsView }] });
  await router.push('/settings#settings-data');
  const view = mount(SettingsView, { global: { plugins: [router] } });
  try {
    await flushPromises();
    expect(view.get('.settings-nav .active').text()).toBe('导入与导出');
    const button = view.get('.admin-page-actions button');
    expect(button.text()).toBe('导出数据');
    expect(view.find('#settings-data .form-help').exists()).toBe(false);
    expect(view.get('.file-picker').text()).toBe('选择 JSON 文件');
    expect(button.attributes('form')).toBe(view.get('#settings-data form').attributes('id'));
    const toggles = view.findAll('.switch-field input');
    expect(toggles).toHaveLength(5);
    for (const toggle of toggles) await toggle.setValue(false);
    expect(button.attributes('disabled')).toBeDefined();
    await toggles[0]!.setValue(true);
    expect(button.attributes('disabled')).toBeUndefined();
    const input = view.get<HTMLInputElement>('#settings-data input[type=file]').element;
    await select(input);
    expect(view.text()).toContain('新增 2 项');
    expect(view.get('dialog summary').text()).toContain('初见');
    expect(view.get('dialog summary').text()).toContain('地址已存在');
    expect(view.get('dialog summary').text()).not.toContain('welcome');
    expect(view.get('dialog .detail').text()).toContain('/posts/welcome');
    expect(fetch.mock.calls.at(-1)?.[0]).toBe('/api/admin/data/preview');
    expect(fetch.mock.calls.some(([url]) => url.endsWith('/import'))).toBe(false);
    expect(view.get('.source').text()).toContain('共 3 项');
    expect(view.get('.public-count').text()).toBe('1 项将立即公开');
    expect(view.findAll('.additions div').map(row => row.text())).toEqual(['已发布文章1', '草稿1']);
    const toast = vi.fn();
    window.addEventListener('blog:toast', toast, { once: true });
    await view.get('.admin-modal-footer .btn-primary').trigger('click');
    await flushPromises();
    const [url, options] = fetch.mock.calls.at(-1)!;
    expect(url).toBe('/api/admin/data/import');
    expect(options.body).toBe(body);
    expect(new Headers(options.headers).get('x-import-preview')).toBe(result.previewId);
    expect(toast.mock.calls[0]?.[0].detail.message).toBe('导入完成，新增 2 项，跳过 1 项');
    expect(view.find('dialog').exists()).toBe(false);
  } finally { view.unmount(); }
});

test('只新增一种内容时，标题直接展示类型和数量，不重复列出统计', async () => {
  const added = { ...result.added, published: 1, drafts: 0 };
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ...result, added, skipped: [] })));
  const view = mount(DataTransfer);
  try {
    await select(view.get<HTMLInputElement>('input[type=file]').element);
    expect(view.get('dialog h3').text()).toBe('新增 1 篇已发布文章');
    expect(view.get('.public-count').text()).toBe('立即公开');
    expect(view.find('.additions').exists()).toBe(false);
    expect(view.find('.skipped').exists()).toBe(false);
  } finally { view.unmount(); }
});

test.each([
  { skipped: result.skipped, message: '全部跳过 1 项' },
  { skipped: [], message: '没有可新增的内容' },
])('无新增时只保留标题栏的关闭按钮，$message', async ({ skipped, message }) => {
  const added = { ...result.added, published: 0, drafts: 0 };
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ...result, added, publicCount: 0, skipped })));
  const view = mount(DataTransfer);
  try {
    await select(view.get<HTMLInputElement>('input[type=file]').element);
    expect(view.get('dialog').text()).toContain(message);
    expect(view.find('.admin-modal-footer').exists()).toBe(false);
    await view.get('.admin-modal-head button[aria-label="关闭"]').trigger('click');
    expect(view.find('dialog').exists()).toBe(false);
  } finally { view.unmount(); }
});

test('取消、文件无效或预览失效时不能继续提交', async () => {
  const fetch = vi.fn(async () => Response.json(result));
  vi.stubGlobal('fetch', fetch);
  const view = mount(DataTransfer);
  try {
    const input = view.get<HTMLInputElement>('input[type=file]').element;
    const large = new File([''], 'large.json');
    Object.defineProperty(large, 'size', { value: maxArchiveBytes + 1 });
    await select(input, large);
    expect(view.get('[role=alert]').text()).toContain('32 MB');
    await select(input, new File(['bad'], 'bad.json'));
    expect(view.get('[role=alert]').text()).toContain('JSON');
    expect(fetch).not.toHaveBeenCalled();
    await select(input);
    expect(view.findAll('.admin-modal-footer button').map(button => button.text())).toEqual(['取消', '确认导入']);
    await view.get('.admin-modal-footer .btn:first-child').trigger('click');
    expect(view.find('dialog').exists()).toBe(false);
    await select(input);
    fetch.mockResolvedValueOnce(Response.json({ code: 'IMPORT_CHANGED', message: '请重新预览。' }, { status: 409 }));
    await view.get('.admin-modal-footer .btn-primary').trigger('click');
    await flushPromises();
    expect(view.get('[role=alert]').text()).toBe('请重新预览。');
    expect(view.find('dialog').exists()).toBe(false);
  } finally { view.unmount(); }
});

test('分类地址重复时，展开后可对照两边的分类名称与地址', async () => {
  const skipped = [{
    kind: 'posts', title: '样式笔记', key: 'css', reason: '分类地址已被占用',
    conflict: { kind: 'categories', existing: { name: 'Web-开发', slug: 'web-开发' },
      incoming: { name: 'Web 开发', slug: 'web-开发' } },
  }, ...Array(6).fill(result.skipped[0])];
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ...result, skipped })));
  const view = mount(DataTransfer);
  try {
    await select(view.get<HTMLInputElement>('input[type=file]').element);
    expect(view.get('summary').text()).toContain('分类地址已被占用');
    expect(view.find('dialog .form-help').exists()).toBe(false);
    expect(view.get('details').attributes('open')).toBeUndefined();
    for (const keyword of ['Web 开发', '/categories/web-开发']) {
      await view.get('input[type=search]').setValue(keyword);
      expect(view.findAll('summary')).toHaveLength(1);
    }
    const detail = view.get('.detail');
    expect(detail.findAll('dt').map(row => row.text())).toEqual(['已有分类', '导入分类', '分类地址', '文章地址']);
    expect(detail.findAll('dd').map(row => row.text())).toEqual(['Web-开发', 'Web 开发', '/categories/web-开发', '/posts/css']);
    expect(detail.findAll('mark').map(mark => mark.element.textContent)).toEqual(['-', ' ']);
  } finally { view.unmount(); }
});

test('同名标签只显示一次名称，保留两个地址并突出不同部分', async () => {
  const skipped = [{
    kind: 'posts', title: '开发笔记', key: 'notes', reason: '同名标签的地址不同',
    conflict: { kind: 'tags', existing: { name: '开发', slug: 'app' },
      incoming: { name: '开发', slug: 'web-app' } },
  }];
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ...result, skipped })));
  const view = mount(DataTransfer);
  try {
    await select(view.get<HTMLInputElement>('input[type=file]').element);
    const detail = view.get('.detail');
    expect(detail.findAll('dd').map(row => row.text())).toEqual(['/tags/app', '/tags/web-app', '开发', '/posts/notes']);
    expect(detail.findAll('mark').map(mark => mark.text())).toEqual(['web-']);
  } finally { view.unmount(); }
});

test('大量跳过记录支持按标题、地址和原因筛选，清空后恢复列表', async () => {
  const skipped = Array.from({ length: 55 }, (_, index) => ({
    kind: 'friends', title: '朋友' + index, key: 'https://example.org/' + index,
    reason: index === 54 ? '链接已删除' : '链接已存在',
  }));
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ...result, skipped })));
  const view = mount(DataTransfer);
  try {
    await select(view.get<HTMLInputElement>('input[type=file]').element);
    const search = view.get('input[type=search]');
    expect(view.findAll('summary')).toHaveLength(40);
    await view.get('.skipped button').trigger('click');
    expect(view.findAll('summary')).toHaveLength(55);
    for (const keyword of ['朋友54', 'EXAMPLE.org/54', '已删除']) {
      await search.setValue(keyword);
      expect(view.findAll('summary')).toHaveLength(1);
      expect(view.get('summary').text()).toContain('朋友54');
      expect(view.get('.detail dd').text()).toBe('https://example.org/54');
    }
    await search.setValue('不存在');
    expect(view.get('.empty').text()).toBe('没有匹配的记录');
    await search.setValue('');
    expect(view.findAll('summary')).toHaveLength(40);
    expect(view.get('dialog').text()).toContain('跳过 55 项');
  } finally { view.unmount(); }
});
