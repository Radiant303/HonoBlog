// @vitest-environment happy-dom
import CommentText from '../src/components/site/CommentText';
import ToastHost from '../src/components/shared/ToastHost.vue';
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
  const toasts = mount(ToastHost);
  const wrapper = mount(CommentsPanel,{props:{path:'/friends'}}); await flushPromises();
  expect(wrapper.text()).toContain('小明'); expect(sessionStorage.length).toBe(0);
  await wrapper.get('[aria-label="预览"]').trigger('click');
  expect(wrapper.get('.comment-preview > hr + h4').text()).toBe('预览:');
  expect(wrapper.find('script').exists()).toBe(false); expect(wrapper.get('.comment-preview .comment-text strong').text()).toBe('草稿');
  await wrapper.get('.comment-heading button').trigger('click'); await flushPromises();
  expect(wrapper.get('textarea').element.value).toBe('**草稿**<script>');
  await wrapper.get('.comment-action').trigger('click'); await flushPromises();
  expect(wrapper.get('.comment-action').attributes('aria-pressed')).toBe('false');
  await wrapper.get('[aria-label="回复 小夏"]').trigger('click');
  await wrapper.get('form').trigger('submit'); await flushPromises();
  expect(JSON.parse(String(fetch.mock.calls.at(-1)![1].body))).toMatchObject({parentId:1,path:'/friends'});
  expect(toasts.get('[data-kind=warning]').text()).toContain('等待审核'); toasts.unmount(); expect(wrapper.get('textarea').element.value).toBe(''); wrapper.unmount();
});

test('未配置 GitHub 登录时隐藏登录按钮并允许游客直接提交评论',async () => {
  vi.stubGlobal('IntersectionObserver', undefined);
  const fetch = vi.fn(async (_path: string, init: RequestInit) => {
    if (init.method === 'POST') return Response.json({ status: 'pending' });
    return Response.json({ items: [], viewer: null, total: 0, requireLogin: false, oauthConfigured: false, needsSetup: true });
  });
  vi.stubGlobal('fetch', fetch);
  const toasts = mount(ToastHost);
  const wrapper = mount(CommentsPanel, { props: { path: '/friends' } }); await flushPromises();
  expect(wrapper.find('[aria-label="使用 GitHub 登录"]').exists()).toBe(false);
  expect(wrapper.find('.comment-submit').exists()).toBe(true);
  await wrapper.get('textarea').setValue('游客直接评论'); await wrapper.get('form').trigger('submit'); await flushPromises();
  expect(toasts.get('[data-kind=warning]').text()).toContain('等待审核'); toasts.unmount();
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

test('评论预览合并连续引用，保留列表编号和代码，HTML 始终按纯文本展示', () => {
  const text = [
    '## 小结', '> **引用**', '> 第二行', '', '3. 示例', '4. 下一项',
    '```ts', '  const name = "<script>"', '```', '---', '[链接](https://example.org)',
    '<img src=x>', '[不可点击](javascript:void(0))',
  ].join('\n');
  const wrapper = mount(CommentText, { props:{text} });
  expect(wrapper.get('h4').text()).toBe('小结');
  expect(wrapper.findAll('blockquote')).toHaveLength(1);
  expect(wrapper.get('blockquote strong').text()).toBe('引用');
  expect(wrapper.get('ol').attributes('start')).toBe('3');
  expect(wrapper.findAll('li')).toHaveLength(2);
  expect(wrapper.get('pre code').element.textContent).toBe('  const name = "<script>"');
  expect(wrapper.get('.comment-code-lang').text()).toBe('ts');
  expect(wrapper.findAll('a')).toHaveLength(1);
  expect(wrapper.find('img,script').exists()).toBe(false);
  wrapper.unmount();
});

test('预览代码块在本地着色，保留缩进、注释和 HTML 字面量', () => {
  const source = '  const html = "<img src=x>"; // <script>\n  return html';
  const wrapper = mount(CommentText, { props: { text: '```ts\n' + source + '\n```', preview: true } });
  const code = wrapper.get('pre code.language-ts');
  expect(code.element.textContent).toBe(source);
  expect(code.find('img,script').exists()).toBe(false);
  const tokens = code.findAll('span');
  const names = tokens.filter(token => token.text() === 'html');
  expect(names).toHaveLength(2);
  expect(names[0]!.attributes('style')).toBe(names[1]!.attributes('style'));
  expect(names[0]!.attributes('style')).not.toBe(tokens[0]!.attributes('style'));
  expect(wrapper.find('.comment-code-lang').exists()).toBe(false);
  wrapper.unmount();
});
