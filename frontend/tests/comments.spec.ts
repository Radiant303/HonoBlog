// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils';
import { afterEach, expect, test, vi } from 'vitest';
import CommentsPanel from '../src/views/site/CommentsPanel.vue';
import CommentsView from '../src/views/admin/CommentsView.vue';

const row = { id:1, rootId:1, version:1, status:'pending', avatar:null, author:'小夏', content:'**你好**<img>', likes:0, liked:false, createdAt:new Date().toISOString() };
afterEach(() => { vi.unstubAllGlobals(); sessionStorage.clear(); });

test('匿名预览、单次恢复草稿、排序保留输入、失败点赞与成功提交待审',async () => {
  vi.stubGlobal('IntersectionObserver',undefined);
  const fetch = vi.fn(async (path:string,init:RequestInit) => {
    if (path.endsWith('like')) return Response.json({message:'不可用'},{status:404});
    if (init.method==='POST') return Response.json({status:'pending'});
    return Response.json({items:[row],viewer:{displayName:'小明',avatarUrl:null},total:1,requireLogin:true});
  });
  vi.stubGlobal('fetch',fetch);
  sessionStorage.setItem('blog-comment-draft:/friends',JSON.stringify({value:'**草稿**<script>',time:Date.now()}));
  const wrapper = mount(CommentsPanel,{props:{path:'/friends'}}); await flushPromises();
  expect(wrapper.text()).toContain('小明'); expect(sessionStorage.length).toBe(0);
  await wrapper.get('[aria-label="预览"]').trigger('click');
  expect(wrapper.find('script').exists()).toBe(false); expect(wrapper.get('.comment-preview .comment-text strong').text()).toBe('草稿');
  await wrapper.get('.comment-heading button').trigger('click'); await flushPromises();
  expect(wrapper.get('textarea').element.value).toBe('**草稿**<script>');
  await wrapper.get('.comment-action').trigger('click'); await flushPromises();
  expect(wrapper.get('.comment-action').attributes('aria-pressed')).toBe('false');
  await wrapper.get('[aria-label="回复 小夏"]').trigger('click');
  await wrapper.get('form').trigger('submit'); await flushPromises();
  expect(JSON.parse(String(fetch.mock.calls.at(-1)![1].body))).toMatchObject({parentId:1,path:'/friends'});
  expect(wrapper.text()).toContain('等待审核'); expect(wrapper.get('textarea').element.value).toBe(''); wrapper.unmount();
});

test('未配置 GitHub 登录时隐藏登录按钮并允许游客直接提交评论',async () => {
  vi.stubGlobal('IntersectionObserver', undefined);
  const fetch = vi.fn(async (_path: string, init: RequestInit) => {
    if (init.method === 'POST') return Response.json({ status: 'pending' });
    return Response.json({ items: [], viewer: null, total: 0, requireLogin: false, oauthConfigured: false, needsSetup: true });
  });
  vi.stubGlobal('fetch', fetch);
  const wrapper = mount(CommentsPanel, { props: { path: '/friends' } }); await flushPromises();
  expect(wrapper.find('[aria-label="使用 GitHub 登录"]').exists()).toBe(false);
  expect(wrapper.find('.comment-submit').exists()).toBe(true);
  await wrapper.get('textarea').setValue('游客直接评论'); await wrapper.get('form').trigger('submit'); await flushPromises();
  expect(wrapper.text()).toContain('等待审核');
  expect(JSON.parse(String(fetch.mock.calls.at(-1)![1].body))).toMatchObject({ path: '/friends', content: '游客直接评论' });
  wrapper.unmount();
});

test('审核刷新只使用已提交筛选，重置立即生效',async () => {
  const fetch = vi.fn(async (path:string) => Response.json(path.endsWith('review')?{updated:1,pending:0}:{items:[row],total:1,pending:1}));
  vi.stubGlobal('fetch',fetch);
  const wrapper = mount(CommentsView); await flushPromises();
  const search = wrapper.get('[aria-label="搜索评论者"]');
  await search.setValue('first'); await wrapper.get('form').trigger('submit'); await flushPromises();
  await search.setValue('second'); await wrapper.get('[aria-label="通过评论"]').trigger('click'); await flushPromises();
  expect(fetch.mock.calls.at(-1)![0]).toContain('author=first');
  await wrapper.get('.filter-footer button').trigger('click'); await flushPromises();
  expect(fetch.mock.calls.at(-1)![0]).not.toContain('author='); wrapper.unmount();
});
