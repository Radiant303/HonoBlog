// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, expect, test, vi } from 'vitest';
import CommentsPanel from '../src/views/site/CommentsPanel.vue';

const row = { id:1, rootId:1, parentId:null, author:'小夏', avatar:null, profileUrl:null, content:'你好',
  likes:0, liked:false, createdAt:'2026-01-02T00:00:00.000Z' };
const viewer = { login:'ming', displayName:'小明', avatarUrl:null, profileUrl:null };
const heart = '.comment-action[aria-pressed]';

function deferred() {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>(done => { resolve = done; });
  return { promise, resolve };
}
function panel(fetch: (path: string, init: RequestInit) => Promise<Response>) {
  vi.stubGlobal('IntersectionObserver', undefined);
  vi.stubGlobal('fetch', fetch);
  return mount(CommentsPanel, { attachTo:document.body, props:{ path:'/friends' } });
}
afterEach(() => { vi.unstubAllGlobals(); });

test('刷新和提交只锁各自按钮，发布后静默更新，旧列表不能覆盖新评论', async () => {
  const refresh = deferred(), submit = deferred(), sync = deferred();
  const list = { items:[row], total:1, viewer, page:1, hasMore:true };
  const fetch = vi.fn<(path:string, init:RequestInit) => Promise<Response>>()
    .mockResolvedValueOnce(Response.json(list))
    .mockReturnValueOnce(refresh.promise)
    .mockReturnValueOnce(submit.promise)
    .mockReturnValueOnce(sync.promise);
  const wrapper = panel(fetch);
  try {
    await flushPromises();
    const input = wrapper.get('textarea'), logout = wrapper.get('.comment-replying button');
    const disabled = () => wrapper.findAll('button:disabled').map(button => button.text());
    await input.setValue('新评论');
    await wrapper.findAll('.comment-operation button').find(button => button.text() === '刷新')!.trigger('click');
    expect(disabled()).toEqual(['刷新中…']);
    expect(input.element.readOnly).toBe(false);
    await wrapper.get('form').trigger('submit');
    expect(disabled()).toEqual(['提交', '刷新中…']);
    expect(fetch.mock.calls[2]![1].method).toBe('POST');
    await logout.trigger('click');
    expect(fetch).toHaveBeenCalledTimes(3);
    submit.resolve(Response.json({status:'approved'}));
    await flushPromises();
    expect(fetch.mock.calls[1]![1].signal?.aborted).toBe(true);
    expect(disabled()).toEqual([]);
    expect(wrapper.get('.comment-operation').text()).not.toContain('刷新中');
    expect(wrapper.get('.comment-list').text()).toContain(row.content);
    await input.setValue('下一条草稿');
    sync.resolve(Response.json({...list, items:[{...row,id:2,rootId:2,content:'新评论'},row], total:2}));
    await flushPromises();
    refresh.resolve(Response.json(list));
    await flushPromises();
    expect(wrapper.get('.comment-list').text()).toContain('新评论');
    expect(wrapper.get('.comment-replying button').element).toBe(logout.element);
    expect(wrapper.get('textarea').element).toBe(input.element);
    expect(input.element.value).toBe('下一条草稿');
  } finally { wrapper.unmount(); }
});

test('游客提交时可以切换排序，迟到的排序结果不改变当前选择或触发刷新按钮', async () => {
  const submit = deferred(), asc = deferred(), hot = deferred();
  const list = { items:[row], total:1, viewer:null, requireLogin:false };
  const fetch = vi.fn<(path:string, init:RequestInit) => Promise<Response>>()
    .mockResolvedValueOnce(Response.json(list))
    .mockReturnValueOnce(submit.promise)
    .mockReturnValueOnce(asc.promise)
    .mockReturnValueOnce(hot.promise);
  const wrapper = panel(fetch);
  try {
    await flushPromises();
    const disabled = () => wrapper.findAll('button:disabled').map(button => button.text());
    await wrapper.get('textarea').setValue('审核中的评论');
    await wrapper.get('form').trigger('submit');
    expect(disabled()).toEqual(['提交']);
    const sorts = wrapper.findAll('.comment-heading button');
    await sorts[0]!.trigger('click');
    expect(disabled()).toEqual(['提交', '按正序']);
    await sorts[2]!.trigger('click');
    expect(fetch.mock.calls[2]![1].signal?.aborted).toBe(true);
    expect(disabled()).toEqual(['提交', '按热度']);
    expect(wrapper.get('.comment-operation button').text()).toBe('刷新');
    submit.resolve(Response.json({status:'pending'}));
    asc.resolve(Response.json({...list, items:[], total:0}));
    await flushPromises();
    expect(disabled()).toEqual(['按热度']);
    expect(wrapper.get('.comment-list').text()).toContain(row.content);
    hot.resolve(Response.json(list));
    await flushPromises();
    expect(disabled()).toEqual([]);
    expect(sorts[2]!.attributes('aria-pressed')).toBe('true');
    expect(fetch).toHaveBeenCalledTimes(4);
  } finally { wrapper.unmount(); }
});

test('点赞只锁当前爱心，保留焦点、选区和预览，能并行点赞、切换回复和提交', async () => {
  const first = deferred(), second = deferred(), submit = deferred();
  const fetch = vi.fn(async (path:string, init:RequestInit) => {
    if (init.method === 'PUT') return path.endsWith('/1/like') ? first.promise : second.promise;
    if (init.method === 'POST') return submit.promise;
    return Response.json({ items:[row, {...row, id:2, rootId:2, author:'小林'}], viewer, total:2 });
  });
  const wrapper = panel(fetch);
  try {
    await flushPromises();
    const input = wrapper.get('textarea'), hearts = wrapper.findAll(heart);
    await wrapper.get('[aria-label="回复 小夏"]').trigger('click');
    await input.setValue('编辑草稿');
    await wrapper.get('[aria-label="预览"]').trigger('click');
    input.element.focus();
    input.element.setSelectionRange(1, 3);
    const down = new MouseEvent('mousedown', { cancelable:true, bubbles:true, button:0 });
    hearts[0]!.element.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    await hearts[0]!.trigger('click');
    await hearts[0]!.trigger('click');
    expect(wrapper.findAll('button:disabled').map(el => el.element)).toEqual([hearts[0]!.element]);
    expect(wrapper.get('textarea').element).toBe(input.element);
    expect(document.activeElement).toBe(input.element);
    expect(input.element.readOnly).toBe(false);
    expect([input.element.selectionStart, input.element.selectionEnd]).toEqual([1, 3]);
    expect(wrapper.get('.comment-preview').text()).toContain('编辑草稿');
    expect(wrapper.get('form').text()).toContain('回复 小夏');
    await hearts[1]!.trigger('click');
    expect(fetch.mock.calls.filter(([, init]) => init.method === 'PUT').map(([path]) => path))
      .toEqual(['/api/comments/1/like', '/api/comments/2/like']);
    second.resolve(Response.json({ liked:true, likes:7 })); await flushPromises();
    expect(hearts[1]!.text()).toBe('7');
    expect(hearts[1]!.attributes('disabled')).toBeUndefined();
    expect(hearts[0]!.attributes('disabled')).toBeDefined();
    await wrapper.get('[aria-label="回复 小林"]').trigger('click');
    await input.setValue('继续修改');
    await wrapper.get('form').trigger('submit');
    await wrapper.get('form').trigger('submit');
    const posts = fetch.mock.calls.filter(([, init]) => init.method === 'POST');
    expect(posts).toHaveLength(1);
    expect(JSON.parse(String(posts[0]![1].body))).toMatchObject({ content:'继续修改', parentId:2 });
    submit.resolve(Response.json({ status:'pending' })); await flushPromises();
    expect(input.element.value).toBe('');
    await input.setValue('新的草稿');
    first.resolve(Response.json({ liked:true, likes:3 })); await flushPromises();
    expect(hearts[0]!.text()).toBe('3');
    expect(input.element.value).toBe('新的草稿');
  } finally { wrapper.unmount(); }
});

test('热度按已加载主评论的赞数、时间、ID 排序，点赞和取消保留分页与回复组', async () => {
  const firstPage = [{ ...row, likes:1, createdAt:'2026-01-01T00:00:00.000Z' }, { ...row, id:3, rootId:3, author:'小林' }];
  const secondPage = [{ ...row, id:2, rootId:2, author:'小雨' }, { ...row, id:4, rootId:2, parentId:2, author:'小风' }];
  const fetch = vi.fn(async (path:string, init:RequestInit) => {
    if (init.method === 'PUT') {
      const { liked } = JSON.parse(String(init.body));
      return Response.json({ liked, likes:path.endsWith('/4/like') ? 8 : Number(liked) });
    }
    const more = path.includes('page=2');
    return Response.json({ items:more ? secondPage : firstPage, viewer:null, page:more ? 2 : 1, hasMore:!more, total:4 });
  });
  const wrapper = panel(fetch);
  try {
    await flushPromises();
    await wrapper.findAll('.comment-heading button').find(el => el.text() === '按热度')!.trigger('click'); await flushPromises();
    await wrapper.get('.comment-operation button').trigger('click'); await flushPromises();
    await wrapper.get('textarea').setValue('保留草稿');
    const authors = () => wrapper.findAll('.thread').map(el => el.get('strong').text());
    const toggle = async (name:string) => {
      await wrapper.get(`.comment-action[aria-label*="：${name}，"]`).trigger('click'); await flushPromises();
    };
    expect(authors()).toEqual(['小夏', '小林', '小雨']);
    const reply = wrapper.get('.comment-replies').element;
    await toggle('小雨');
    expect(authors()).toEqual(['小雨', '小夏', '小林']);
    expect(wrapper.get('.thread').get('.comment-replies').element).toBe(reply);
    await toggle('小林');
    expect(authors()).toEqual(['小林', '小雨', '小夏']);
    await toggle('小风');
    expect(authors()).toEqual(['小林', '小雨', '小夏']);
    await toggle('小雨');
    expect(authors()).toEqual(['小林', '小夏', '小雨']);
    expect(wrapper.get('textarea').element.value).toBe('保留草稿');
    expect(fetch.mock.calls.filter(([path]) => path.startsWith('/api/comments?'))).toHaveLength(3);
  } finally { wrapper.unmount(); }
});

test.each(['点赞', '列表'])('刷新和点赞同时进行，%s先返回时仍显示已确认的赞', async first => {
  const like = deferred(), refresh = deferred();
  const list = () => Response.json({ items:[row], total:1, viewer:null });
  const fetch = vi.fn(async (_path:string, init:RequestInit) => init.method === 'PUT' ? like.promise : refresh.promise)
    .mockResolvedValueOnce(list());
  const wrapper = panel(fetch);
  try {
    await flushPromises();
    await wrapper.get(heart).trigger('click');
    await wrapper.get('.comment-operation button').trigger('click');
    expect(fetch).toHaveBeenCalledTimes(3);
    const finishLike = () => like.resolve(Response.json({ liked:true, likes:5 }));
    const finishList = () => refresh.resolve(list());
    const steps = first === '点赞' ? [finishLike, finishList] : [finishList, finishLike];
    for (const finish of steps) { finish(); await flushPromises(); }
    expect(wrapper.get(heart).attributes('aria-pressed')).toBe('true');
    expect(wrapper.get(heart).text()).toBe('5');
    expect(wrapper.get(heart).attributes('disabled')).toBeUndefined();
  } finally { wrapper.unmount(); }
});

test('失败可重试，退出登录后忽略原账号迟到的点赞结果', async () => {
  const retry = deferred(), guest = deferred();
  const fetch = vi.fn<() => Promise<Response>>()
    .mockResolvedValueOnce(Response.json({ items:[row], viewer, total:1 }))
    .mockResolvedValueOnce(Response.json({ message:'不可用' }, { status:404 }))
    .mockReturnValueOnce(retry.promise)
    .mockResolvedValueOnce(Response.json({}))
    .mockReturnValueOnce(guest.promise);
  const wrapper = panel(fetch);
  try {
    await flushPromises();
    await wrapper.get(heart).trigger('click'); await flushPromises();
    expect(wrapper.get(heart).attributes('aria-pressed')).toBe('false');
    expect(wrapper.get(heart).attributes('disabled')).toBeUndefined();
    await wrapper.get(heart).trigger('click');
    const original = wrapper.get('.comment-row').element;
    await wrapper.get('.comment-replying button').trigger('click'); await flushPromises();
    expect(wrapper.find('[aria-label="使用 GitHub 登录"]').exists()).toBe(true);
    expect(wrapper.get('.comment-row').element).toBe(original);
    expect(wrapper.get('.comment-operation button').text()).toBe('刷新');
    guest.resolve(Response.json({ items:[row], viewer:null, total:1 })); await flushPromises();
    retry.resolve(Response.json({ liked:true, likes:1 })); await flushPromises();
    expect(wrapper.get(heart).attributes('aria-pressed')).toBe('false');
    expect(wrapper.get(heart).text()).toBe('0');
  } finally { wrapper.unmount(); }
});
