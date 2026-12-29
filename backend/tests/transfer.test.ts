import { afterEach, beforeEach, expect, test } from 'bun:test';
import type { ContentArchive } from '../src/common/transfer';
import { AuthRepository } from '../src/database/auth';
import { TransferService } from '../src/services/transfer';
import { createTestContext, postInput } from './helpers';
import { operationsFixture } from './operations-fixture';

const url = '/api/admin/data';
const link = { title: '山川', description: '介绍', image: '/images/icon.jpg', link: 'https://example.org/', visible: false, sortOrder: 5 };
const about = { title: '自述', description: '作者简介', comments: true, contentMarkdown: '## 新站' };
let f: Awaited<ReturnType<typeof operationsFixture>>;
beforeEach(async () => { f = await operationsFixture(); });
afterEach(() => f.cleanup());

async function exportFile(): Promise<ContentArchive> {
  const response = await f.app.request(url + '/export', { headers: { cookie: f.admin } });
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(response.headers.get('content-disposition')).toContain('attachment');
  return await response.json() as ContentArchive;
}

function confirmImport(file: ContentArchive, previewId: string) {
  return f.app.request(url + '/import', { method: 'POST', body: JSON.stringify(file), headers: {
    cookie: f.admin, origin: 'http://localhost', 'content-type': 'application/json', 'x-import-preview': previewId,
  } });
}

test('只允许管理员迁移内容，预览和写入都校验请求来源及大小', async () => {
  const user = (await f.login('reader')).cookie;
  for (const action of ['export', 'preview', 'import']) {
    const path = url + '/' + action;
    const body = action === 'export' ? undefined : {};
    expect((await f.call(path, '', body)).status).toBe(401);
    expect((await f.call(path, user, body)).status).toBe(403);
    if (body) {
      const headers = { cookie: f.admin, 'content-type': 'application/json' };
      expect((await f.app.request(path, { method: 'POST', headers, body: '{}' })).status).toBe(403);
      expect((await f.app.request(path, { method: 'POST', body: '{}',
        headers: { ...headers, origin: 'http://localhost', 'content-length': String(33 * 1024 * 1024) },
      })).status).toBe(413);
    }
  }
});

test('按选择的范围导出，关闭草稿时不包含私有正文和关联标签', async () => {
  await f.write.createDraft(postInput({ slug: 'draft', contentMarkdown: '未发表', tags: [{ name: '私人标签' }] }));
  f.siteImport.importLinks('friends', [link]);
  await f.siteImport.importAbout(about);
  const selected = (include: string) => f.call(url + '/export?include=' + include, f.admin);
  const file = (await selected('published,friends')).data;
  expect(file.posts).toHaveLength(1);
  expect(file.friends).toEqual([link]);
  expect(file.about).toBeNull();
  const exported = JSON.stringify(file);
  expect(exported).not.toContain('未发表');
  expect(exported).not.toContain('私人标签');
  expect((await selected('drafts')).data.posts).toMatchObject([{ slug: 'draft' }]);
  expect((await selected('about')).data.posts).toEqual([]);
  expect((await selected('users')).status).toBe(400);
  expect((await selected('')).status).toBe(400);
});

test('不同管理员和本地编号之间往返，保留内容、关联及可见性，重建渲染、搜索和评论入口', async () => {
  const { call, admin, write, siteImport, database } = f;
  const terms = { tags: [{ name: '随笔', slug: 'notes' }], categories: [{ name: '编程', slug: 'dev' }] };
  const published = await write.createPublished(postInput({
    ...terms, slug: 'source', contentMarkdown: '# 新站可检索\n\n<script>bad()</script>', comments: false,
    sticky: 4, cover: '/cover.png', lastMod: '2025-03-01',
  }), '192.0.2.100');
  await write.createDraft(postInput({ ...terms, slug: 'hidden', contentMarkdown: '草稿不公开' }));
  write.softDeletePost(f.post.id);
  siteImport.importLinks('friends', [link]);
  siteImport.importLinks('projects', [{ title: '项目', link: link.link }]);
  await call('/api/admin/pages/about', admin, { ...about, version: 0 }, 'PUT');
  siteImport.saveSettings({ ...f.site.getSettings(), author: '旧站作者' });
  const file = await exportFile();
  expect(file.posts.map(row => row.slug)).toEqual(['source', 'hidden']);
  expect(file.posts[0]).toMatchObject({ ...terms, lastMod: '2025-03-01T00:00:00.000Z' });
  expect(file.about).toEqual(about);
  expect(file.friends).toEqual([link]);
  const exported = JSON.stringify(file);
  const excludedValues = ['"id"', '"contentHtml"', '"contentText"', '192.0.2.100', '旧站作者', 'owner', 'oauth', 'apiKey', 'session'];
  for (const value of excludedValues) expect(exported).not.toContain(value);
  expect(database.query("SELECT action FROM audit_logs WHERE action = 'data.export'").all()).toHaveLength(1);

  const target = await createTestContext(false, true);
  try {
    const auth = new AuthRepository(target.database);
    const profile = { login: 'reader', displayName: '读者', avatarUrl: null, profileUrl: null };
    auth.createUser({ ...profile, githubUserId: '33' }, 'user', file.exportedAt);
    const actor = auth.createUser({ ...profile, login: 'new-admin', githubUserId: '42' }, 'admin', file.exportedAt);
    const service = new TransferService(target.database);
    const preview = service.preview(file);
    expect(preview.added).toEqual({ published: 1, drafts: 1, friends: 1, projects: 1, about: 1 });
    expect(preview.publicCount).toBe(3);
    expect(target.repository.getById(1)).toBeNull();
    expect(await service.importContent(file, actor, preview.previewId)).toEqual(preview);
    const post = target.repository.getPublicBySlug('source')!;
    expect(post.id).not.toBe(published.id);
    expect(post).toMatchObject({ ...file.posts[0], version: 1, contentHtml: published.contentHtml });
    expect(post.contentHtml).not.toContain('<script>');
    expect(target.query.searchPosts({ query: '新站可检索', page: 1, pageSize: 10, scope: 'all' }).total).toBe(1);
    expect(target.repository.getPublicBySlug('hidden')).toBeNull();
    expect(target.repository.listTaxonomyOptions().tags).toHaveLength(1);
    expect(target.site.listFriends()).toHaveLength(0);
    expect(target.site.listProjects()).toHaveLength(1);
    expect(target.site.getAbout()?.contentHtml).toContain('<h2');
    expect(target.site.getSettings().author).not.toBe('旧站作者');
    expect(target.database.query("SELECT id FROM comment_pages WHERE post_id = ?").get(post.id)).toEqual({ id: 'post:' + post.id });
    expect(target.database.query("SELECT actor_user_id FROM audit_logs WHERE action = 'data.import'").get()).toEqual({ actor_user_id: actor });
    expect(auth.getUser(actor)?.login).toBe('new-admin');
    expect(auth.countUsers()).toBe(2);
    const repeat = service.preview(file);
    expect(await service.importContent(file, actor, repeat.previewId)).toMatchObject({
      added: { published: 0, drafts: 0, friends: 0, projects: 0, about: 0 },
    });
    expect(service.exportContent(actor)).toEqual({ ...file, exportedAt: expect.any(String) });
    expect(target.database.check().ok).toBe(true);
  } finally { target.cleanup(); }
});

test('保留相对图片地址和关于页 Markdown 缩进，拒绝危险协议或与预览不符的内容', async () => {
  const file = await exportFile();
  file.posts = [{ ...file.posts[0]!, slug: 'relative', cover: '../images/cover.png' }];
  file.friends = [{ ...link, image: 'images/avatar.png' }];
  file.about = { ...about, contentMarkdown: '    const text = "示例";\n' };
  const service = f.operations.transfer;
  const { previewId } = service.preview(file);
  expect(() => service.preview({ ...file, posts: [{ ...file.posts[0], cover: 'javascript:alert(1)' }] })).toThrow();
  const changed = { ...file, about: { ...file.about, title: '另一个标题' } };
  await expect(service.importContent(changed, 1, previewId)).rejects.toMatchObject({ code: 'IMPORT_CHANGED' });
  await service.importContent(file, 1, previewId);
  const result = await exportFile();
  expect(result.posts[1]?.cover).toBe('../images/cover.png');
  expect(result.friends[0]?.image).toBe('images/avatar.png');
  expect(result.about).toEqual(file.about);
  expect(f.site.getAbout()?.contentHtml).toContain('<pre');
});

test('新分类按名称生成地址，导入时复用匹配项，并区分同名和同地址两种情况', async () => {
  const create = async (slug: string, name: string) => {
    const post = postInput({ slug, categories: [{ name }] });
    expect((await f.call('/api/admin/posts', f.admin, { status: 'published', post })).status).toBe(201);
  };
  await create('code', '开发');
  await create('web', 'Web 开发');
  const file = await exportFile();
  const code = file.posts.find(row => row.slug === 'code')!;
  const web = file.posts.find(row => row.slug === 'web')!;
  expect(code.categories).toEqual([{ name: '开发', slug: '开发' }]);
  expect(web.categories).toEqual([{ name: 'Web 开发', slug: 'web-开发' }]);

  const target = await createTestContext(false, true);
  try {
    await target.write.createDraft(postInput({ slug: 'local-code', categories: [{ name: '开发' }] }));
    await target.write.createDraft(postInput({ slug: 'local-web', categories: [{ name: 'Web-开发' }] }));
    const service = new TransferService(target.database);
    file.posts = [code, web];
    const preview = service.preview(file);
    expect(preview.added.published).toBe(1);
    expect(preview.skipped).toEqual([{
      kind: 'posts', key: 'web', title: web.title, reason: '分类地址已被占用',
      conflict: { kind: 'categories', existing: { name: 'Web-开发', slug: 'web-开发' }, incoming: web.categories[0]! },
    }]);
    file.posts = [{ ...code, categories: [{ name: '开发', slug: 'legacy' }] }];
    expect(service.preview(file).skipped[0]).toMatchObject({
      reason: '同名分类的地址不同',
      conflict: { kind: 'categories', existing: code.categories[0], incoming: file.posts[0]!.categories[0] },
    });
  } finally { target.cleanup(); }
});

test('复用标签时保留目标站的名称大小写，后续冲突显示实际名称', async () => {
  await f.write.createDraft(postInput({ slug: 'local', tags: [{ name: 'Vue' }] }));
  const file = await exportFile();
  const row = file.posts[0]!;
  file.posts = [
    { ...row, slug: 'matched', tags: [{ name: 'VUE', slug: 'vue' }] },
    { ...row, slug: 'other', tags: [{ name: 'Vue.js', slug: 'vue' }] },
  ];
  const preview = f.operations.transfer.preview(file);
  expect(preview.added.published).toBe(1);
  expect(preview.skipped[0]?.conflict?.existing).toEqual({ name: 'Vue', slug: 'vue' });
});

test('增量导入跳过同名地址、分类冲突、已删除内容和已有关于页，保留本地版本', async () => {
  const { write, call, admin, repository } = f;
  const old = await write.createDraft(postInput({ slug: 'removed', categories: [{ name: '旧分类', slug: 'dev' }] }));
  write.softDeletePost(old.id);
  await call('/api/admin/pages/about', admin, { ...about, version: 0 }, 'PUT');
  await call('/api/admin/friends', admin, link);
  await call('/api/admin/friends/1', admin, { version: 1 }, 'DELETE');
  const file = await exportFile();
  const row = file.posts[0]!;
  file.posts = [
    { ...row, title: '不覆盖', slug: 'SAMPLE-POST' }, { ...row, slug: 'removed' },
    { ...row, slug: 'conflict', categories: [{ name: '新分类', slug: 'dev' }] },
    { ...row, slug: 'fresh' }, { ...row, slug: 'Fresh', status: 'draft' },
  ];
  file.about = { ...about, title: '不覆盖' };
  file.friends = [link];
  file.projects = [link, { ...link, link: 'https://EXAMPLE.org' }];
  const preview = await call(url + '/preview', admin, file);
  expect(preview.data.added).toEqual({ published: 1, drafts: 0, friends: 0, projects: 1, about: 0 });
  expect(preview.data.skipped).toHaveLength(7);
  expect(preview.data.skipped).toMatchObject([
    { kind: 'posts', key: 'sample-post', title: '不覆盖', reason: '地址已存在' },
    { kind: 'posts', key: 'removed', reason: '在回收站中' },
    { kind: 'posts', key: 'conflict', reason: '分类地址已被占用', conflict: {
      kind: 'categories', existing: { name: '旧分类', slug: 'dev' }, incoming: { name: '新分类', slug: 'dev' },
    } },
    { kind: 'posts', key: 'fresh', reason: '文件内重复' },
    { kind: 'friends', title: link.title, reason: '链接已删除' },
    { kind: 'projects', title: link.title, reason: '文件内重复' },
    { kind: 'about', title: '不覆盖', reason: '已有关于页' },
  ]);
  expect(repository.getPublicBySlug('fresh')).toBeNull();
  const missing = await call(url + '/import', admin, file);
  expect(missing.status).toBe(409);
  expect(missing.data.code).toBe('IMPORT_CHANGED');
  expect(repository.getPublicBySlug('fresh')).toBeNull();
  const confirmed = await confirmImport(file, preview.data.previewId);
  expect(confirmed.status).toBe(200);
  expect(await confirmed.json()).toEqual(preview.data);
  expect(repository.getPublicBySlug('fresh')).toBeTruthy();
  expect(repository.getPublicBySlug('conflict')).toBeNull();
  expect(repository.getPublicBySlug('removed')).toBeNull();
  expect(repository.getById(f.post.id)).toEqual(f.post);
  expect(f.site.getAbout()?.title).toBe(about.title);
  expect((await call('/api/admin/friends', admin)).data.total).toBe(0);
});

test('拒绝未知版本、越界字段、非法内容和失效预览，任何写入失败都回滚', async () => {
  const file = await exportFile();
  const post = { ...file.posts[0]!, slug: 'new', tags: [{ name: '新标签', slug: 'tag' }] };
  file.posts = [post];
  file.projects = [link];
  for (const changes of [
    { version: 2 }, { users: [] }, { settings: {} }, { posts: [{ ...post, contentHtml: '<script>' }] },
    { posts: [post, { ...post, title: 3 }] }, { posts: [{ ...post, tags: [{ name: 'a', slug: 42 }] }] },
    { projects: [{ ...link, link: 'javascript:alert(1)' }] }, { about: { ...about, comments: 'true' } },
  ]) {
    expect((await f.call(url + '/import', f.admin, { ...file, ...changes })).status).toBe(400);
  }
  const preview = f.operations.transfer.preview(file);
  const pending = f.operations.transfer.importContent(file, 1, preview.previewId);
  f.siteImport.importLinks('projects', [link]);
  await expect(pending).rejects.toMatchObject({ code: 'IMPORT_CHANGED' });
  const stale = await confirmImport(file, preview.previewId);
  expect(stale.status).toBe(409);
  // 无效的审计账号会在最后一步触发外键约束。
  const current = f.operations.transfer.preview(file);
  await expect(f.operations.transfer.importContent(file, 999, current.previewId)).rejects.toThrow('FOREIGN KEY');
  expect(f.repository.getPublicBySlug('new')).toBeNull();
  expect(f.repository.listTaxonomyOptions().tags).toHaveLength(0);
  expect(f.database.query("SELECT action FROM audit_logs WHERE action = 'data.import'").all()).toHaveLength(0);
});
