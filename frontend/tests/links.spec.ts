import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, expect, test, vi } from 'vitest';
import AdminImage from '../src/components/admin/AdminImage.vue';
import LinksView from '../src/views/admin/LinksView.vue';

const row = { id: 1, version: 1, title: '测试站点', link: 'https://example.org', description: '简介', image: '/1.png', visible: true, sortOrder: 1 };
afterEach(() => vi.unstubAllGlobals());

test.each(['friends', 'projects'] as const)('%s 在原位填入文字和操作，每张图片独立结束加载', async kind => {
  let finish!: (response: Response) => void;
  vi.stubGlobal('fetch', () => new Promise<Response>(resolve => { finish = resolve; }));
  const view = mount(LinksView, { props: { kind } });
  try {
    const image = kind === 'friends' ? '.content-card-avatar' : '.project-cover';
    const card = view.get('.content-card').element;
    expect(view.get('.content-card-grid').attributes('aria-busy')).toBe('true');
    const [visible, waiting] = view.findAll(image);
    expect(visible!.classes()).toContain('skeleton-block');
    await visible!.trigger('animationstart');
    expect(view.find('.content-card-title .skeleton-block').exists()).toBe(true);
    expect(view.find('.content-card-footer .skeleton-block').exists()).toBe(true);
    expect(view.find('.table-empty, .content-card button').exists()).toBe(false);
    finish(Response.json({ items: [row, { ...row, id: 2, title: '第二条', image: '/2.png' }], hasMore: false }));
    await flushPromises();
    expect(view.get('.content-card').element).toBe(card);
    expect(view.get('.content-card-grid').attributes('aria-busy')).toBe('false');
    expect(view.get('.content-card-title').text()).toContain(row.title);
    expect(view.findAll('.content-card button')).toHaveLength(4);
    const images = view.findAll(image);
    expect(images[0]!.element).toBe(visible!.element);
    expect(images[1]!.element).not.toBe(waiting!.element);
    expect(view.findAll('.skeleton-block')).toHaveLength(2);
    await images[0]!.get('img').trigger('load');
    expect(images[0]!.classes()).not.toContain('skeleton-block');
    expect(images[1]!.classes()).toContain('skeleton-block');
    await images[1]!.get('img').trigger('error');
    expect(view.find('.skeleton-block').exists()).toBe(false);
    expect(images[1]!.find('img').exists()).toBe(false);
    expect(view.text()).toContain('第二条');
  } finally { view.unmount(); }
});

test('图片切换到备用地址时延续已显示的占位，加载完成后新地址重新计时', async () => {
  const image = mount(AdminImage, { props: { src: '/1.png', fallback: '/default.png' } });
  try {
    const frame = image.element;
    await image.trigger('animationstart');
    await image.get('img').trigger('error');
    expect(image.element).toBe(frame);
    expect(image.get('img').attributes('src')).toBe('/default.png');
    await image.get('img').trigger('load');
    expect(image.classes()).not.toContain('skeleton-block');
    await image.setProps({ src: '/2.png' });
    expect(image.element).not.toBe(frame);
    expect(image.classes()).toContain('skeleton-block');
  } finally { image.unmount(); }
});

test('翻页期间保留卡片，失败重试请求目标页，空结果单独显示', async () => {
  let finish!: (response: Response) => void;
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ items: [row], hasMore: true }))
    .mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; }))
    .mockResolvedValueOnce(Response.json({ items: [{ ...row, id: 2, title: '新项目' }], hasMore: false }))
    .mockResolvedValueOnce(Response.json({ items: [], hasMore: false }));
  vi.stubGlobal('fetch', fetch);
  const view = mount(LinksView, { props: { kind: 'projects' } });
  try {
    await flushPromises();
    const card = view.get('.content-card').element;
    await view.get('.pagination button:last-child').trigger('click');
    expect(view.get('.content-card').element).toBe(card);
    expect(view.get('.content-card-title').text()).toContain(row.title);
    expect(view.get<HTMLButtonElement>('.card-actions button').element.disabled).toBe(true);
    finish(Response.json({ message: '服务繁忙' }, { status: 503 }));
    await flushPromises();
    expect(view.get('[role=alert]').text()).toContain('服务繁忙');
    expect(view.get('.content-card').element).toBe(card);
    await view.get('.admin-error button').trigger('click');
    await flushPromises();
    expect(fetch.mock.calls[2]![0]).toContain('page=2');
    expect(view.get('.content-card-title').text()).toContain('新项目');
    await view.get('.pagination button:first-child').trigger('click');
    await flushPromises();
    expect(view.get('.table-empty').text()).toContain('还没有项目');
    expect(view.find('.content-card, .admin-skeleton, [role=alert]').exists()).toBe(false);
  } finally { view.unmount(); }
});
