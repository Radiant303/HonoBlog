import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils';
import { afterEach, expect, test, vi } from 'vitest';
import CommentsView from '../src/views/admin/CommentsView.vue';
import PostsView from '../src/views/admin/PostsView.vue';

const tables = ['文章', '评论'] as const;
const date = '2026-06-01T00:00:00Z';
const failure = () => Response.json({ message: '服务繁忙' }, { status: 503 });
function setup(kind: typeof tables[number]) {
  const requests: { query: URLSearchParams; signal: AbortSignal; finish: (response: Response) => void }[] = [];
  vi.stubGlobal('fetch', (path: string, init: RequestInit) => {
    if (path.endsWith('/taxonomies')) return Response.json({ categories: [], tags: [] });
    return new Promise<Response>(finish => {
      requests.push({ query: new URL(path, 'http://localhost').searchParams, signal: init.signal!, finish });
    });
  });
  const view = mount(kind === '文章' ? PostsView : CommentsView, { global: { stubs: { RouterLink: RouterLinkStub } } });
  function finish(text: string, id = 1) {
    const request = requests.at(-1)!;
    const page = Number(request.query.get('page')), pageSize = Number(request.query.get('pageSize'));
    const item = kind === '文章'
      ? { id, title: text, slug: `post-${id}`, categories: [], tags: [], updatedAt: date, status: 'draft', version: 1, ip: null }
      : { id, author: text, content: '正文', createdAt: date, status: 'pending', version: 1, avatar: null, ip: null };
    request.finish(Response.json({ items: text ? [item] : [], total: text ? 15 : 0, page, pageSize, hasMore: page === 1 && !!text, pending: 0 }));
    return flushPromises();
  }
  return { view, requests, finish };
}
afterEach(() => vi.unstubAllGlobals());

test('回收站复用表格和筛选，重置后仍在回收站，图标操作有可访问名称', async () => {
  const { view, requests, finish } = setup('文章');
  try {
    await finish('文章');
    await view.get('.admin-page-actions button').trigger('click');
    expect(requests.at(-1)?.query.get('trash')).toBe('1');
    await finish('旧文章');
    expect(view.get('thead th:last-child').text()).toBe('操作');
    expect(view.find('.check-cell').exists()).toBe(false);
    expect(view.findAll('.trash-actions button').map(btn => btn.attributes('aria-label'))).toEqual(['恢复','彻底删除']);
    expect(view.findAll('.trash-actions svg')).toHaveLength(2);
    await view.get('.expand').trigger('click');
    await view.get('[placeholder="搜索标签…"]').setValue('博客');
    await view.get('[data-reset-filters]').trigger('click');
    expect(requests.at(-1)?.query.get('trash')).toBe('1');
    expect(requests.at(-1)?.query.get('tags')).toBeFalsy();
    await finish('旧文章');
    expect(view.get('.admin-table').text()).toContain('删除时间');
  } finally { view.unmount(); }
});

test.each(tables)('%s：骨架与可见列和分页大小一致，切换显示列后与真实行对齐', async kind => {
  const { view, finish } = setup(kind);
  try {
    const rows = view.findAll('tbody.admin-skeleton tr');
    expect(rows).toHaveLength(10);
    const first = rows[0]!;
    expect(first.attributes('aria-hidden')).toBe('true');
    expect(first.findAll('td')).toHaveLength(view.findAll('thead th').length);
    expect(first.findAll('input, button, a')).toHaveLength(0);
    expect(first.findAll('.identity-text .skeleton-block')).toHaveLength(2);
    expect(first.find('.avatar').exists()).toBe(kind === '评论');
    expect(first.findAll('.table-actions .skeleton-block')).toHaveLength(3);
    await view.get('[data-view-options]').trigger('click');
    const option = view.findAll('.view-menu label').find(el => el.text().includes('IP 地址'))!;
    await option.get('input').setValue(false);
    expect(first.find('.col-ip').exists()).toBe(false);
    expect(first.find('.col-status').exists()).toBe(true);
    const count = first.findAll('td').length;
    expect(count).toBe(view.findAll('thead th').length);
    await finish('列表内容');
    expect(view.findAll('tbody tr:first-child td')).toHaveLength(count);
    expect(view.find('.ip-address, .table-skeleton').exists()).toBe(false);
  } finally { view.unmount(); }
});

test.each(tables)('%s：首次加载保留表头，翻页锁定旧行和外部菜单，失败后保留选择并重试目标页', async kind => {
  const { view, requests, finish } = setup(kind);
  try {
    const header = view.get('thead').element;
    expect(view.find('tbody.admin-skeleton').exists()).toBe(true);
    expect(view.find('.table-empty').exists()).toBe(false);
    await finish('第一条');
    const body = view.get('tbody').element;
    const row = view.get('tbody tr').element;
    expect(view.get('tbody').classes()).toContain('enter-rows');
    await view.get('tbody input').setValue(true);
    await view.get('[aria-haspopup=menu]').trigger('click');
    expect(document.querySelector('.operation-menu')).not.toBeNull();
    await view.get('[aria-label=下一页]').trigger('click');
    expect(view.get('.table-wrap').attributes('aria-busy')).toBe('true');
    expect(view.find('table[inert]').exists()).toBe(true);
    expect(view.get('tbody tr').element).toBe(row);
    expect(view.get('tbody').text()).toContain('第一条');
    expect(view.find('.admin-skeleton, .table-empty').exists()).toBe(false);
    expect(document.querySelector('.operation-menu')).toBeNull();
    expect(view.get<HTMLButtonElement>('[aria-haspopup=menu]').element.disabled).toBe(true);
    expect(view.get<HTMLButtonElement>('.bulk-action').element.disabled).toBe(true);
    expect(view.get<HTMLButtonElement>('[data-apply-filters]').element.disabled).toBe(false);
    if (kind === '评论') expect(view.get<HTMLButtonElement>('[aria-label=通过评论]').element.disabled).toBe(true);
    requests.at(-1)!.finish(failure());
    await flushPromises();
    expect(view.get('[role=alert]').text()).toContain('服务繁忙');
    expect(view.find('table[inert]').exists()).toBe(false);
    expect(view.get('tbody tr').element).toBe(row);
    expect(view.get<HTMLInputElement>('tbody input').element.checked).toBe(true);
    expect(view.get('[aria-current=page]').text()).toBe('1');
    await view.get('.admin-error button').trigger('click');
    expect(requests.at(-1)!.query.get('page')).toBe('2');
    await finish('第二条', 2);
    expect(view.get('thead').element).toBe(header);
    expect(view.get('tbody').element).toBe(body);
    expect(view.get('tbody').text()).toContain('第二条');
    expect(view.get('[aria-current=page]').text()).toBe('2');
    expect(view.get('.table-wrap').attributes('aria-busy')).toBe('false');
    expect(view.find('.enter-rows, .bulk-bar, .admin-error, table[inert]').exists()).toBe(false);
  } finally { view.unmount(); }
});

test.each(tables)('%s：首次失败可重试，空列表再搜索保留空态，重置后忽略迟到结果', async kind => {
  const { view, requests, finish } = setup(kind);
  try {
    requests[0]!.finish(failure());
    await flushPromises();
    expect(view.find('.table-empty, .admin-skeleton').exists()).toBe(false);
    await view.get('.admin-error button').trigger('click');
    expect(view.find('.admin-skeleton').exists()).toBe(true);
    await finish('');
    const empty = view.get('.table-empty').element;
    await view.get('form input.form-control').setValue('条件');
    await view.get('form').trigger('submit');
    const previous = requests.at(-1)!;
    const button = view.get<HTMLButtonElement>('[data-apply-filters]');
    expect(button.element.disabled).toBe(true);
    expect(button.find('.admin-loader').exists()).toBe(true);
    await view.get('form').trigger('submit');
    expect(requests.at(-1)).toBe(previous);
    expect(previous.query.get(kind === '文章' ? 'title' : 'author')).toBe('条件');
    expect(view.get('.table-empty').element).toBe(empty);
    expect(view.find('.admin-skeleton').exists()).toBe(false);
    await view.get('[data-reset-filters]').trigger('click');
    expect(previous.signal.aborted).toBe(true);
    expect(requests.at(-1)!.query.has(kind === '文章' ? 'title' : 'author')).toBe(false);
    previous.finish(failure());
    await flushPromises();
    expect(view.get('.table-wrap').attributes('aria-busy')).toBe('true');
    expect(view.find('[role=alert]').exists()).toBe(false);
    await finish('重置结果', 3);
    expect(button.element.disabled).toBe(false);
    expect(button.find('.admin-loader').exists()).toBe(false);
    expect(view.get('tbody').text()).toContain('重置结果');
    expect(view.find('.table-empty, .enter-rows').exists()).toBe(false);
  } finally { view.unmount(); }
});

test.each(tables)('%s：切换每页行数时保留当前分页，重试成功后一并更新', async kind => {
  const { view, requests, finish } = setup(kind);
  try {
    await finish('原数据');
    await view.get('#page-size').trigger('click');
    const option = [...document.querySelectorAll<HTMLButtonElement>('[role=option]')].find(el => el.textContent?.trim() === '20');
    option!.click();
    await flushPromises();
    expect(requests.at(-1)!.query.get('pageSize')).toBe('20');
    expect(view.get('#page-size').text()).toBe('10');
    requests.at(-1)!.finish(failure());
    await flushPromises();
    expect(view.get('#page-size').text()).toBe('10');
    await view.get('.admin-error button').trigger('click');
    expect(requests.at(-1)!.query.get('pageSize')).toBe('20');
    await finish('新数据', 2);
    expect(view.get('#page-size').text()).toBe('20');
    expect(view.get('tbody').text()).toContain('新数据');
  } finally { view.unmount(); }
});
