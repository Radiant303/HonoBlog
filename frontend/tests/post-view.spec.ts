import { mount } from '@vue/test-utils';
import { expect, test } from 'vitest';
import { SITE_STATE_KEY, type PostDetail } from '../src/common/types';
import PostView from '../src/views/site/PostView.vue';

test('文章详情页的“最后修改时间”显示后台设置的发布日期，编辑后保留已编辑标记', () => {
  const post: PostDetail = {
    slug: 'notes', title: '随笔', url: '/posts/notes', contentHtml: '<p>正文</p>',
    date: '2026-12-28T08:38:00.000Z', lastMod: '2026-12-28T09:01:00.000Z',
    version: 2, wordCount: 2, readingMinutes: 1, summary: null, cover: null,
    sticky: 0, comments: false, headings: [], tags: [], categories: [],
  };
  const state = { page: { kind: 'post', post }, settings: { author: '作者' }, origin: 'https://example.com' };
  const wrapper = mount(PostView, {
    global: { provide: { [SITE_STATE_KEY]: state }, stubs: { ReadingAside: true, AuthorSignature: true } },
  });
  try {
    const copyright = wrapper.get('.copyright').text();
    expect(copyright).toContain('最后修改时间：2026 年 12 月 28 日 16:38:00');
    expect(copyright).not.toContain('17:01');
    expect(wrapper.get('.edited').text()).toContain('已编辑');
  } finally { wrapper.unmount(); }
});
