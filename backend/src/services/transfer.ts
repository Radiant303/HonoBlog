import { createHash } from 'node:crypto';
import { AppError } from '../common/common';
import type { PublicTaxonomy } from '../common/posts';
import type { LinkKind } from '../common/site';
import { exportSections, type ContentArchive, type TransferAbout, type TransferLink } from '../common/transfer';
import { AuthRepository } from '../database/auth';
import type { AppDatabase } from '../database/connection';
import { ManagementRepository } from '../database/management';
import { PostRepository, type TaxonomyKind } from '../database/posts';
import { SiteRepository } from '../database/site';
import { TransferRepository } from '../database/transfer';
import { asciiLower, assertInteger, assertText, codePointLength, normalizeLineEndings } from '../utils/text';
import { booleanField, invalid, isoDate, objectFields } from '../utils/validation';
import { renderMarkdown } from './markdown';
import { PostWriteService, type NormalizedPost, type PreparedPost } from './posts/write';
import { urlField } from './settings';

interface ImportContent {
  posts: NormalizedPost[];
  friends: TransferLink[];
  projects: TransferLink[];
  about: TransferAbout | null;
  fileHash: string;
}
interface Skipped {
  kind: 'posts' | LinkKind | 'about';
  title: string;
  key: string;
  reason: string;
  conflict?: { kind: TaxonomyKind; existing: PublicTaxonomy; incoming: PublicTaxonomy };
}

function requiredFields(value: unknown, names: string[]) {
  const row = objectFields(value, names);
  if (names.some(name => !Object.hasOwn(row, name))) invalid('文件缺少必要字段。');
  return row;
}

function entries<T>(value: unknown, label: string, parse: (item: unknown) => T): T[] {
  if (!Array.isArray(value)) invalid(`${label}必须是数组。`);
  return value.map((item, index) => {
    try {
      return parse(item);
    } catch (error) {
      if (error instanceof AppError) invalid(`${label}第 ${index + 1} 项有误。${error.message}`);
      throw error;
    }
  });
}

// 旧文章和链接可能使用相对路径。只用临时基址校验协议，保存时沿用原地址。
function imageAddress(value: unknown, maximum: number): string | null {
  if (value === null || value === '') return null;
  const address = assertText(value, '图片地址', maximum);
  let url: URL;
  try {
    url = new URL(address, 'https://example.invalid/');
  } catch {
    return invalid('图片地址无效。');
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) invalid('图片地址无效。');
  return address;
}

function parseLink(value: unknown): TransferLink {
  const row = requiredFields(value, ['title', 'description', 'link', 'image', 'visible', 'sortOrder']);
  return {
    title: assertText(row.title, '名称', 100),
    description: row.description === null ? null : assertText(row.description, '简介', 500, 0),
    link: urlField(row.link, '链接'),
    image: imageAddress(row.image, 2048),
    visible: booleanField(row.visible, '展示状态'),
    sortOrder: assertInteger(row.sortOrder, '排序', -1000000, 1000000),
  };
}

function parseAbout(value: unknown): TransferAbout | null {
  if (value === null) return null;
  const row = requiredFields(value, ['title', 'description', 'comments', 'contentMarkdown']);
  if (typeof row.contentMarkdown !== 'string' || codePointLength(row.contentMarkdown) > 200000) {
    invalid('关于页正文必须是 200,000 字以内的 Markdown 文本。');
  }
  return {
    title: assertText(row.title, '关于页标题', 200),
    description: row.description === null ? null : assertText(row.description, '关于页描述', 1000, 0),
    comments: booleanField(row.comments, '允许评论'),
    contentMarkdown: normalizeLineEndings(row.contentMarkdown),
  };
}

function parsePost(value: unknown, writer: PostWriteService): NormalizedPost {
  const fields = requiredFields(value, ['slug', 'title', 'summary', 'cover', 'contentMarkdown', 'status',
    'date', 'lastMod', 'sticky', 'comments', 'tags', 'categories']);
  if (fields.status !== 'draft' && fields.status !== 'published') invalid('文章状态无效。');
  if (fields.sticky === null || fields.comments === null) invalid('置顶和评论设置不能为空。');
  imageAddress(fields.cover, 500);
  const post = writer.normalize(fields, fields.status);
  for (const kind of ['tags', 'categories'] as const) {
    const items = fields[kind];
    if (!Array.isArray(items)) invalid('标签和分类必须是数组。');
    for (const item of items) {
      const term = requiredFields(item, ['name', 'slug']);
      if (typeof term.slug !== 'string') invalid('标签或分类的 slug 无效。');
    }
    const terms = post[kind];
    if (terms.length !== items.length ||
        new Set(terms.map(term => asciiLower(term.name))).size !== terms.length) {
      invalid('同一篇文章中存在重复的标签或分类。');
    }
  }
  return post;
}

// 名称和 slug 都受唯一约束。只在整篇文章可导入时才为后续文章保留关联。
class TaxonomyIndex {
  private readonly byName = new Map<string, PublicTaxonomy>();
  private readonly bySlug = new Map<string, PublicTaxonomy>();

  add(terms: PublicTaxonomy[]) {
    for (const { name, slug } of terms) {
      const key = asciiLower(slug);
      // 复用已有记录不会改名。预览也保留首次写入的大小写。
      if (this.bySlug.has(key)) continue;
      const term = { name, slug };
      this.byName.set(asciiLower(name), term);
      this.bySlug.set(key, term);
    }
  }

  conflict(terms: PublicTaxonomy[], kind: TaxonomyKind) {
    const label = kind === 'tags' ? '标签' : '分类';
    for (const term of terms) {
      const name = asciiLower(term.name), slug = asciiLower(term.slug);
      const sameName = this.byName.get(name), sameSlug = this.bySlug.get(slug);
      if (sameName && asciiLower(sameName.slug) !== slug) {
        return { reason: `同名${label}的地址不同`, conflict: { kind, existing: sameName, incoming: term } };
      }
      if (sameSlug && asciiLower(sameSlug.name) !== name) {
        return { reason: `${label}地址已被占用`, conflict: { kind, existing: sameSlug, incoming: term } };
      }
    }
  }
}

export class TransferService {
  private readonly archive: TransferRepository;
  private readonly posts: PostRepository;
  private readonly writer: PostWriteService;
  private readonly audit: AuthRepository;

  constructor(private readonly database: AppDatabase) {
    this.archive = new TransferRepository(database);
    this.posts = new PostRepository(database);
    this.writer = new PostWriteService(database, this.posts);
    this.audit = new AuthRepository(database);
  }

  private exportPosts(selected: ReadonlySet<string>) {
    const published = selected.has('published');
    const drafts = selected.has('drafts');
    if (published && drafts) return this.archive.posts(null);
    if (published) return this.archive.posts('published');
    if (drafts) return this.archive.posts('draft');
    return [];
  }

  /**
   * 按管理员选择的范围导出同一时刻的内容。省略 include 时导出全部内容。
   * @throws {AppError} 选择了未知的数据类型时抛出。
   */
  exportContent(actor: number, include?: string): ContentArchive {
    const selected = new Set(include === undefined ? exportSections : include.split(','));
    for (const key of selected) {
      if (!exportSections.some(section => section === key)) invalid('请选择有效的导出范围。');
    }
    return this.database.transaction(() => {
      const exportedAt = new Date().toISOString();
      const posts = this.exportPosts(selected);
      const friends = selected.has('friends') ? this.archive.links('friends') : [];
      const projects = selected.has('projects') ? this.archive.links('projects') : [];
      const about = selected.has('about') ? this.archive.about() : null;
      this.audit.audit(actor, 'data.export', 'content', exportedAt, {
        posts: posts.length, friends: friends.length, projects: projects.length, about: about !== null,
      });
      return { format: 'honoblog-content', version: 1, exportedAt, posts, friends, projects, about };
    });
  }

  private parse(input: unknown): ImportContent {
    const file = requiredFields(input, ['format', 'version', 'exportedAt', 'posts', 'friends', 'projects', 'about']);
    if (file.format !== 'honoblog-content' || file.version !== 1) invalid('不支持此文件格式或版本，请使用 HonoBlog 导出的 JSON 文件。');
    isoDate(file.exportedAt);
    return {
      posts: entries(file.posts, '文章', item => parsePost(item, this.writer)),
      projects: entries(file.projects, '项目', parseLink),
      friends: entries(file.friends, '友链', parseLink),
      about: parseAbout(file.about),
      fileHash: createHash('sha256').update(JSON.stringify(file)).digest('hex'),
    };
  }

  private selectNewPosts(incoming: NormalizedPost[], skipped: Skipped[]) {
    const slugs = new Map(this.archive.reservedSlugs().map(row =>
      [row.slug, row.active ? '地址已存在' : '在回收站中']));
    const existing = this.posts.listTaxonomyOptions();
    const tags = new TaxonomyIndex();
    const categories = new TaxonomyIndex();
    tags.add(existing.tags);
    categories.add(existing.categories);
    const posts: NormalizedPost[] = [];
    for (const item of incoming) {
      const { slug: key, title } = item.post;
      const reason = slugs.get(key);
      if (reason) {
        skipped.push({ kind: 'posts', key, title, reason });
        continue;
      }
      const conflict = tags.conflict(item.tags, 'tags') ?? categories.conflict(item.categories, 'categories');
      if (conflict) {
        skipped.push({ kind: 'posts', key, title, ...conflict });
        continue;
      }
      slugs.set(key, '文件内重复');
      tags.add(item.tags);
      categories.add(item.categories);
      posts.push(item);
    }
    return posts;
  }

  private selectNewLinks(kind: LinkKind, incoming: TransferLink[], skipped: Skipped[]) {
    const reserved = new Map(this.archive.reservedLinks(kind).map(row =>
      [row.link, row.active ? '链接已存在' : '链接已删除']));
    const links: TransferLink[] = [];
    for (const item of incoming) {
      const reason = reserved.get(item.link);
      if (reason) {
        skipped.push({ kind, key: item.link, title: item.title, reason });
        continue;
      }
      reserved.set(item.link, '文件内重复');
      links.push(item);
    }
    return links;
  }

  private plan(content: ImportContent) {
    // 跳过记录的顺序会影响预览标识，预览和导入必须按同一顺序检查。
    const skipped: Skipped[] = [];
    const posts = this.selectNewPosts(content.posts, skipped);
    const friends = this.selectNewLinks('friends', content.friends, skipped);
    const projects = this.selectNewLinks('projects', content.projects, skipped);
    let about = content.about;
    if (about && this.archive.about()) {
      skipped.push({ kind: 'about', key: 'about', title: about.title, reason: '已有关于页' });
      about = null;
    }
    const published = posts.filter(item => item.post.status === 'published').length;
    const added = {
      published,
      drafts: posts.length - published,
      friends: friends.length,
      projects: projects.length,
      about: about === null ? 0 : 1,
    };
    const publicCount = published + added.about
      + friends.filter(item => item.visible).length
      + projects.filter(item => item.visible).length;
    const previewId = createHash('sha256')
      .update(content.fileHash)
      .update(JSON.stringify({ added, skipped }))
      .digest('hex');
    return { posts, projects, friends, about, report: { added, publicCount, skipped, previewId } };
  }

  /** 校验文件并返回预计新增数量、跳过原因和预览标识。预览不写入数据库。 */
  preview(input: unknown) {
    return this.plan(this.parse(input)).report;
  }

  /**
   * 导入新增内容，并以目标站管理员的身份记录审计日志。
   * @param input 解析后的 JSON 文件。
   * @param actor 当前管理员在目标站的编号。
   * @param previewId 管理员确认的预览标识。请求头缺失时拒绝写入。
   * @returns 实际新增数量和跳过原因。
   * @throws {AppError} 文件无效、预览标识缺失或预览过期时抛出。
   */
  async importContent(input: unknown, actor: number, previewId: string | undefined) {
    const content = this.parse(input);
    const plan = this.plan(content);
    const stale = () => new AppError('IMPORT_CHANGED', '导入预览无效或已过期，请重新选择文件并预览。', 409);
    if (plan.report.previewId !== previewId) throw stale();
    // 渲染可能异步加载插件。写事务只执行同步操作，提交前重新核对冲突。
    const prepared: PreparedPost[] = [];
    for (const post of plan.posts) prepared.push(await this.writer.prepare(post));
    const rendered = plan.about && await renderMarkdown(plan.about.contentMarkdown);
    return this.database.transaction(() => {
      if (this.plan(content).report.previewId !== previewId) throw stale();
      const now = new Date().toISOString();
      for (const post of prepared) this.writer.insertPrepared(post);
      const management = new ManagementRepository(this.database);
      for (const kind of ['friends', 'projects'] as const) {
        for (const row of plan[kind]) management.save(kind, { ...row, id: 0, version: 0 }, now);
      }
      if (plan.about && rendered) {
        new SiteRepository(this.database).savePage({ ...plan.about, slug: 'about',
          contentHtml: rendered.html, contentText: rendered.text, updatedAt: now });
      }
      this.audit.audit(actor, 'data.import', 'content', now, {
        ...plan.report.added, skipped: plan.report.skipped.length,
      });
      return plan.report;
    });
  }
}
