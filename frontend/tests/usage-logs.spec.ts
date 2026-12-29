import { mount, flushPromises } from '@vue/test-utils';
import { afterEach, expect, test, vi } from 'vitest';
import UsageLogsView from '../src/views/admin/UsageLogsView.vue';

afterEach(() => vi.unstubAllGlobals());

test('使用日志复用筛选、显隐、骨架、分页，按协议显示图标和缓存占比', async () => {
  const rows = ['openai', 'openai-responses', 'gemini', 'anthropic', null].map((protocol, i) => ({
    requestId: String(i), createdAt: '2026-01-01T00:00:00Z', protocol, ip: i === 4 ? null : '192.0.2.1',
    status: ['answer', 'conversation', 'error', 'running', 'cancelled'][i],
    model: 'custom-model', guest: '1234567890', elapsedMs: 120, inputTokens: i === 4 ? null : 32871, outputTokens: 87,
    cacheRead: i === 4 ? null : 32768, cacheWrite: 0, requests: 1, modelCalls: 1, toolCalls: 0,
  }));
  const queries: URLSearchParams[] = [];
  vi.stubGlobal('fetch', async (input: string) => {
    const url = new URL(input, 'http://localhost');
    expect(url.pathname).toBe('/api/admin/usage-logs');
    queries.push(url.searchParams);
    const items = url.searchParams.get('mode') === 'readers'
      ? [{ ...rows[0], ip: null, requestId: null, model: null, requests: 5, status: null }] : rows;
    return Response.json({ items, total: items.length, page: 1, pageSize: 10, hasMore: false,
      summary: { requests: 5, guests: 1, accounts: 0, inputTokens: 131484, outputTokens: 435, incomplete: 1, unattributed: 0 } });
  });
  const view = mount(UsageLogsView);
  try {
    expect(view.findAll('.table-skeleton tr:first-child td')).toHaveLength(view.findAll('thead th').length);
    await flushPromises();
    expect(view.get('time').text()).toBe('2026-01-01 08:00:00');
    expect(view.findAll('.stamp .badge-success').map(el => el.text())).toEqual(['文章问答', '普通对话']);
    expect(view.get('.stamp .badge-danger').text()).toBe('失败');
    expect(view.get('.stamp .badge-info').text()).toBe('进行中');
    expect(view.get('.stamp .badge-neutral').text()).toBe('已停止');
    expect(view.get('button[aria-label="导出本页"]').classes()).toEqual(view.get('[data-view-options]').classes());
    expect(view.find('.table-footer').exists()).toBe(true);
    expect(view.get('.filter-main-grid input[type="search"]').attributes('placeholder')).toBe('提问者');
    expect(view.get('#log-status').classes()).toContain('filter-faceted');
    expect(view.find('#reader-kind').exists()).toBe(false);
    await view.get('[placeholder="提问者"]').setValue('游客 1234567890');
    const icons = view.findAll('.model-badge svg');
    expect(icons.map(icon => icon.attributes('aria-label'))).toEqual(['OpenAI','OpenAI','Claude']);
    expect(icons.map(icon => icon.attributes('fill'))).toEqual(['currentColor','currentColor','#D97757']);
    expect(view.get('.model-badge img[alt="Gemini"]').attributes('src')).toContain('gemini.svg');
    expect(view.get('.tokens').text()).toContain('缓存输入 32,768 (99.7%)');
    expect(view.get('tbody tr:last-child .tokens').text()).toContain('—');
    expect(view.get('tbody tr:last-child .ip-address').text()).toBe('—');
    await view.get('[data-view-options]').trigger('click');
    await view.get('.view-menu input').setValue(false);
    expect(view.find('.ip-address').exists()).toBe(false);
    await view.get('.expand').trigger('click');
    expect(view.find('#reader-kind').exists()).toBe(true);
    await view.get('[placeholder="IP 地址"]').setValue('192.0.2.1');
    await view.get('.filter-toolbar').trigger('submit');
    await flushPromises();
    expect(queries.at(-1)?.get('ip')).toBe('192.0.2.1');
    expect(queries.at(-1)?.get('reader')).toBe('游客 1234567890');
    await view.get('.modes button:last-child').trigger('click');
    await flushPromises();
    await view.get('[data-reset-filters]').trigger('click');
    await flushPromises();
    expect(queries.at(-1)?.has('ip')).toBe(false);
    expect(queries.at(-1)?.get('mode')).toBe('readers');
    expect(view.get('.admin-table').text()).toContain('5 次提问');
  } finally { view.unmount(); }
});
