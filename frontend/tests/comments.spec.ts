// @vitest-environment happy-dom
import CommentText from '../src/components/shared/CommentText';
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

test('屏蔽和恢复只更新当前行与直接回复，保留表格、选中项和最新版本',async () => {
  const items = [
    { ...row, ip:null, status:'approved' },
    { ...row, id:2, ip:null, parentId:1, parentAuthor:row.author, parentStatus:'approved' },
  ];
  const fetch = vi.fn(async (_path:string, init:RequestInit) => Response.json(
    init.method === 'POST' ? {updated:1,pending:1} : {items,total:2,pending:1},
  ));
  vi.stubGlobal('fetch',fetch);
  const wrapper = mount(CommentsView);
  try {
    await flushPromises();
    const tbody = wrapper.get('tbody').element;
    const rows = wrapper.findAll('tbody tr');
    await rows[1]!.get('input').setValue(true);
    await rows[0]!.get('[aria-label="屏蔽评论"]').trigger('click');
    await flushPromises();
    expect(wrapper.get('tbody').element).toBe(tbody);
    expect(rows[0]!.get('.badge').text()).toBe('已屏蔽');
    expect(rows[1]!.text()).toContain('原评论已屏蔽');
    expect(wrapper.get('.bulk-count').text()).toBe('1');
    await rows[0]!.get('[aria-label="通过评论"]').trigger('click');
    await flushPromises();
    expect(rows[0]!.get('.badge').text()).toBe('已通过');
    expect(rows[1]!.text()).not.toContain('原评论已屏蔽');
    expect(wrapper.get('tbody').element).toBe(tbody);
    expect(fetch.mock.calls.map(([path]) => path)).toEqual([
      '/api/admin/comments?page=1&pageSize=10','/api/admin/comments/review','/api/admin/comments/review',
    ]);
    expect(JSON.parse(String(fetch.mock.calls[2]![1].body))).toEqual({ status:'approved',items:[{id:1,version:2}] });
  } finally { wrapper.unmount(); }
});

test('状态筛选下静默补位只使用已提交筛选，保留勾选，重置立即生效',async () => {
  const items = Array.from({length:11}, (_, i) => ({...row,id:i+1,ip:null}));
  let reviewed = false;
  const fetch = vi.fn(async (path:string) => {
    if (path.endsWith('review')) {
      reviewed = true;
      return Response.json({updated:1,pending:10});
    }
    const offset = reviewed && path.includes('status=pending') ? 1 : 0;
    return Response.json({items:items.slice(offset,offset+10),total:11-offset,hasMore:!offset,pending:11-offset});
  });
  vi.stubGlobal('fetch',fetch);
  const wrapper = mount(CommentsView,{global:{stubs:{teleport:true}}}); await flushPromises();
  const search = wrapper.get('[aria-label="搜索评论者"]');
  await wrapper.get('#filter-status').trigger('click');
  await wrapper.get('[role=option]').trigger('click');
  await search.setValue('first'); await wrapper.get('form').trigger('submit'); await flushPromises();
  const tbody = wrapper.get('tbody').element;
  await wrapper.findAll('tbody input')[1]!.setValue(true);
  await search.setValue('second'); await wrapper.get('[aria-label="通过评论"]').trigger('click'); await flushPromises();
  expect(fetch.mock.calls.at(-1)![0]).toContain('author=first');
  expect(fetch.mock.calls.at(-1)![0]).toContain('status=pending');
  expect(wrapper.get('tbody').element).toBe(tbody);
  expect(wrapper.get('.bulk-count').text()).toBe('1');
  expect(wrapper.get('.page-total strong').text()).toBe('10');
  expect(wrapper.findAll('tbody tr')).toHaveLength(10);
  await wrapper.get('.filter-footer button').trigger('click'); await flushPromises();
  expect(fetch.mock.calls.at(-1)![0]).not.toContain('author='); wrapper.unmount();
});

test('屏蔽筛选末页的最后一条评论时原表保留到前一页返回', async () => {
  let finish!: (response: Response) => void;
  const items = Array.from({length:11}, (_, i) => ({...row, id:i+1, status:'approved', ip:null}));
  let reviewed = false;
  const fetch = vi.fn(async (path:string) => {
    if (path.endsWith('review')) {
      reviewed = true;
      return Response.json({updated:1,pending:0});
    }
    const page = Number(new URL(path, 'http://localhost').searchParams.get('page'));
    if (reviewed) return new Promise<Response>(resolve => { finish = resolve; });
    return Response.json({items:page === 1 ? items.slice(0,10) : items.slice(10),total:11,page,pageSize:10,hasMore:page===1,pending:0});
  });
  vi.stubGlobal('fetch',fetch);
  const wrapper = mount(CommentsView,{global:{stubs:{teleport:true}}});
  try {
    await flushPromises();
    await wrapper.get('#filter-status').trigger('click');
    await wrapper.findAll('[role=option]').find(el => el.text()==='已通过')!.trigger('click');
    await wrapper.get('form').trigger('submit'); await flushPromises();
    await wrapper.get('[aria-label="最后一页"]').trigger('click'); await flushPromises();
    const body = wrapper.get('tbody').element;
    await wrapper.get('[aria-label="屏蔽评论"]').trigger('click'); await flushPromises();
    expect(fetch.mock.calls.at(-1)![0]).toContain('page=1&');
    expect(wrapper.findAll('tbody tr')).toHaveLength(1);
    expect(wrapper.find('.admin-skeleton, .table-empty').exists()).toBe(false);
    finish(Response.json({items:items.slice(0,10),total:10,page:1,pageSize:10,hasMore:false,pending:0}));
    await flushPromises();
    expect(wrapper.get('tbody').element).toBe(body);
    expect(wrapper.findAll('tbody tr')).toHaveLength(10);
    expect(wrapper.get('[aria-current=page]').text()).toBe('1');
  } finally { wrapper.unmount(); }
});

test('回复中的 @ 指向直接回复对象的 GitHub 主页，游客没有链接', async () => {
  vi.stubGlobal('IntersectionObserver', undefined);
  const items = [
    {...row, profileUrl:'https://github.com/xia'},
    {...row, id:2, parentId:1, author:'小林', profileUrl:'https://github.com/lin'},
    {...row, id:3, parentId:2, author:'游客', profileUrl:null},
    {...row, id:4, parentId:3},
  ];
  vi.stubGlobal('fetch', async () => Response.json({items,total:4,viewer:null,requireLogin:false}));
  const wrapper = mount(CommentsPanel,{props:{path:'/friends'}});
  await flushPromises();
  const targets = wrapper.findAll('.comment-replies small');
  expect(targets[0]!.get('a').attributes('href')).toBe('https://github.com/xia');
  expect(targets[1]!.text()).toBe('@小林');
  expect(targets[1]!.get('a').attributes()).toMatchObject({
    href:'https://github.com/lin', target:'_blank', rel:'noopener noreferrer',
  });
  expect(targets[2]!.text()).toBe('@游客');
  expect(targets[2]!.find('a').exists()).toBe(false);
  wrapper.unmount();
});

test('同一段 Markdown 在预览、公开评论和回复中生成相同的结构和代码颜色', async () => {
  vi.stubGlobal('IntersectionObserver', undefined);
  const content = '## 示例\n> 引用\n- **加粗**\n- `行内代码`\n```yml\ntitle: HonoBlog\nlink: https://example.org';
  const items = [{...row,content}, {...row,id:2,parentId:1,content}];
  vi.stubGlobal('fetch', async () => Response.json({items,total:2,viewer:null,requireLogin:false}));
  const wrapper = mount(CommentsPanel,{props:{path:'/friends'}});
  await flushPromises();
  await wrapper.get('textarea').setValue('  ' + content + '\n');
  await wrapper.get('[aria-label="预览"]').trigger('click');
  const preview = wrapper.get('.comment-preview .comment-text');
  expect(preview.get('pre code.language-yml span').text()).toBe('title');
  const published = wrapper.findAll('.comment-card .comment-text');
  expect(published).toHaveLength(2);
  for (const body of published) expect(body.element.innerHTML).toBe(preview.element.innerHTML);
  wrapper.unmount();
});

test('评论内容整格可打开对应详情，表头和相邻列不触发弹窗', async () => {
  const items = [{...row, ip:null}, {...row, id:2, ip:null, parentId:1, parentAuthor:'Radiant303', content:'再回复一下'}];
  vi.stubGlobal('fetch', async () => Response.json({items,total:2,pending:2}));
  const wrapper = mount(CommentsView);
  await flushPromises();
  await wrapper.get('th.content').trigger('click');
  await wrapper.get('td.ip-address').trigger('click');
  await wrapper.get('td.review-author-cell').trigger('click');
  expect(wrapper.find('dialog').exists()).toBe(false);
  const cells = wrapper.findAll('td.review-message');
  await cells[0]!.trigger('click');
  expect(wrapper.get('dialog').attributes('aria-label')).toBe('评论详情');
  await wrapper.get('dialog [aria-label="关闭"]').trigger('click');
  const reply = cells[1]!;
  for (const target of [reply, reply.get('.reply-target'), reply.get('.comment-summary')]) {
    await target.trigger('click');
    expect(wrapper.get('dialog').attributes('aria-label')).toBe('回复详情');
    expect(wrapper.get('dialog .comment-body').text()).toBe('再回复一下');
    await wrapper.get('dialog [aria-label="关闭"]').trigger('click');
  }
  wrapper.unmount();
});

test('审核列表和详情区分回复对象、原评论和正文，并可切换原文', async () => {
  const content = '```yml\ntitle: HonoBlog\ndescription: <script>';
  const reply = {...row, id:2, ip:'2001:db8::1', parentId:1, parentAuthor:'小林', parentExcerpt:'<img> **原评论**',
    parentStatus:'approved', content, login:'summer', article:'朋友们', path:'/friends'};
  const items = [{...row, ip:null}, reply, {...reply, id:3, parentAuthor:null, parentExcerpt:null, parentStatus:null}];
  vi.stubGlobal('fetch', async () => Response.json({items,total:3,pending:3}));
  const wrapper = mount(CommentsView);
  await flushPromises();
  const buttons = wrapper.findAll('.comment-content');
  expect(wrapper.findAll('.ip-address').map(cell => cell.text())).toEqual(['—', '2001:db8::1', '2001:db8::1']);
  expect(buttons[0]!.find('.reply-target').exists()).toBe(false);
  expect(buttons[0]!.get('.comment-summary').text()).toBe('你好<img>');
  expect(buttons[1]!.text()).toContain('回复 @小林');
  expect(buttons[1]!.get('.comment-summary').text()).toBe('title: HonoBlog description: <script>');
  expect(buttons[2]!.text()).toContain('回复已删除的评论');
  await buttons[1]!.trigger('click');
  const dialog = wrapper.get('dialog');
  expect(dialog.attributes('aria-label')).toBe('回复详情');
  expect(dialog.get('.badge.badge-warning').text()).toBe('待审核');
  expect(dialog.get('.comment-body').attributes('tabindex')).toBe('0');
  expect(dialog.get('.reply-target').text()).toBe('回复 @小林');
  expect(dialog.get('.context p').text()).toBe('<img> 原评论');
  expect(dialog.find('.context img, script').exists()).toBe(false);
  expect(dialog.get('pre code.language-yml span').text()).toBe('title');
  expect(dialog.get('.meta a').attributes('href')).toBe('/friends#comments');
  await dialog.get('.toggle-source').trigger('click');
  expect(dialog.get('.original').element.textContent).toBe(content);
  await dialog.get('[aria-label="关闭"]').trigger('click');
  await buttons[2]!.trigger('click');
  expect(wrapper.find('.original').exists()).toBe(false);
  expect(wrapper.find('.context p').exists()).toBe(false);
  expect(wrapper.get('dialog .reply-target').text()).toBe('回复已删除的评论');
  wrapper.unmount();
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
  expect(wrapper.get('pre code.language-ts span').text()).toBe('const');
  expect(wrapper.findAll('a')).toHaveLength(1);
  expect(wrapper.find('img,script').exists()).toBe(false);
  wrapper.unmount();
});

test('预览代码块在本地着色，保留缩进、注释和 HTML 字面量', () => {
  const source = '  const html = "<img src=x>"; // <script>\n  return html';
  const wrapper = mount(CommentText, { props: { text: '```ts\n' + source + '\n```' } });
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
