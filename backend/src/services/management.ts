import { AppError } from '../common/common';
import type { LinkKind } from '../common/site';
import { AuthRepository } from '../database/auth';
import type { AppDatabase } from '../database/connection';
import { ManagementRepository } from '../database/management';
import { SiteRepository } from '../database/site';
import { assertInteger, assertText, normalizeLineEndings } from '../utils/text';
import { booleanField, conflict, objectFields, pagination, positive } from '../utils/validation';
import { renderMarkdown } from './markdown';
import { SiteQueryService } from './site';
import { urlField, validateSettings } from './settings';

function resolveLinkChangeAction(kind: LinkKind, remove: boolean, visible: boolean | null): string {
  if (remove) return `${kind}.delete`;
  return visible === true ? `${kind}.show` : `${kind}.hide`;
}

export class ManagementService {
  private readonly managementRepository: ManagementRepository;
  private readonly siteRepository: SiteRepository;
  private readonly authRepository: AuthRepository;

  constructor(private readonly database: AppDatabase) {
    this.managementRepository = new ManagementRepository(database);
    this.siteRepository = new SiteRepository(database);
    this.authRepository = new AuthRepository(database);
  }

  /**
   * 分页查询未删除的友链或项目。
   * @param kind 链接类型，只接受 friends 或 projects。
   * @param query 查询参数，page 默认 1 且不超过 10,000，pageSize 默认 10 且不超过 100。
   * @returns 当前页记录、分页信息和总数。
   * @throws {AppError} 分页参数无效时抛出 INVALID_ARGUMENT。
   */
  listLinks(kind: LinkKind, query: Record<string, string | undefined>) {
    const { page, pageSize } = pagination(query);
    return this.managementRepository.list(kind, page, pageSize);
  }

  /**
   * 新建或更新友链、项目并记录审计日志。
   * @param kind 链接类型，决定图片存储为封面还是头像。
   * @param id 记录编号；为 null 时新建，否则按编号更新并校验版本号。
   * @param input 链接字段对象，包含名称、简介、链接、图片、展示状态、排序和版本号。
   * @param actorUserId 执行操作的用户编号。
   * @returns 保存后的记录编号和新版本号。
   * @throws {AppError} 字段无效、链接重复或版本冲突时抛出。
   */
  saveLink(kind: LinkKind, id: number | null, input: unknown, actorUserId: number) {
    const fields = objectFields(input, ['title', 'description', 'image', 'link', 'visible', 'sortOrder', 'version']);
    const row = {
      id: id === null ? 0 : positive(id),
      title: assertText(fields.title, '名称', 100),
      description: assertText(fields.description, '简介', 500),
      link: urlField(fields.link, '链接'),
      image: urlField(fields.image, kind === 'projects' ? '封面' : '头像', true),
      visible: booleanField(fields.visible, '展示状态'),
      sortOrder: assertInteger(fields.sortOrder, '排序', -1000000, 1000000),
      version: id === null ? 0 : positive(fields.version),
    };
    return this.database.transaction(() => {
      if (this.managementRepository.duplicate(kind, row.link, row.id)) {
        throw new AppError('DUPLICATE_LINK', '该链接已经存在。', 409);
      }
      const now = new Date().toISOString();
      const savedId = this.managementRepository.save(kind, row, now) ?? conflict();
      const operation = id === null ? 'create' : 'update';
      this.authRepository.audit(actorUserId, `${kind}.${operation}`, String(savedId), now);
      return { id: savedId, version: row.version + 1 };
    });
  }

  /**
   * 修改链接展示状态或软删除链接，并记录审计日志。
   * @param kind 链接类型，只接受 friends 或 projects。
   * @param id 链接记录编号。
   * @param input 包含 version 的对象；非删除操作还包含 visible。
   * @param actorUserId 执行操作的用户编号。
   * @param remove 为 true 时执行软删除并忽略 visible，默认 false。
   * @returns 链接编号和递增后的版本号。
   * @throws {AppError} 参数无效或版本冲突时抛出。
   */
  changeLink(kind: LinkKind, id: number, input: unknown, actorUserId: number, remove = false) {
    const fields = objectFields(input, remove ? ['version'] : ['version', 'visible']);
    const visible = remove ? null : booleanField(fields.visible, '展示状态');
    return this.database.transaction(() => {
      const now = new Date().toISOString();
      const version = positive(fields.version);
      if (!this.managementRepository.change(kind, positive(id), version, visible, now)) conflict();
      this.authRepository.audit(actorUserId, resolveLinkChangeAction(kind, remove, visible), String(id), now);
      return { id, version: version + 1 };
    });
  }

  /**
   * 读取关于页面，未创建时返回带版本号 0 的默认内容。
   * @returns 关于页面内容，comments 已转换为布尔值。
   * @throws {Error} 数据库读取失败时抛出。
   */
  getAbout() {
    const page = this.managementRepository.about();
    if (!page) {
      return {
        version: 0,
        title: '自述',
        description: '这是一份站长的自述报告，请查收。',
        contentMarkdown: '',
        contentHtml: '',
        comments: false,
      };
    }
    return { ...page, comments: page.comments !== 0, description: page.description ?? '' };
  }

  /**
   * 校验并渲染关于页面后保存，同时记录审计日志。
   * @param input 包含 title、description、comments、contentMarkdown 和 version 的对象。
   * @param actorUserId 执行保存的用户编号。
   * @returns 保存后的最新关于页面。
   * @throws {AppError} 字段无效或版本冲突时抛出。
   */
  async saveAbout(input: unknown, actorUserId: number) {
    const fields = objectFields(input, ['title', 'description', 'comments', 'contentMarkdown', 'version']);
    const title = assertText(fields.title, '标题', 200);
    const description = assertText(fields.description, '描述', 1000);
    const comments = booleanField(fields.comments, '允许评论');
    const contentMarkdown = normalizeLineEndings(assertText(fields.contentMarkdown, '正文', 200000));
    const rendered = await renderMarkdown(contentMarkdown);
    return this.database.transaction(() => {
      if (fields.version !== this.getAbout().version) conflict();
      const now = new Date().toISOString();
      this.siteRepository.savePage({
        slug: 'about',
        title,
        description,
        comments,
        contentMarkdown,
        contentHtml: rendered.html,
        contentText: rendered.text,
        updatedAt: now,
      });
      this.authRepository.audit(actorUserId, 'pages.update', 'about', now);
      return this.getAbout();
    });
  }

  /**
   * 读取公开站点设置及当前版本号。
   * @returns 合并默认值后的站点设置和乐观锁版本号。
   * @throws {Error} 数据库读取失败时抛出。
   */
  getSettings() {
    return {
      settings: new SiteQueryService(this.siteRepository).getSettings(),
      version: this.managementRepository.settingsVersion(),
    };
  }

  /**
   * 校验并保存完整站点设置，同时记录审计日志。
   * @param input 包含 version 和 settings 的对象，settings 不得含未知字段。
   * @param actorUserId 执行保存的用户编号。
   * @returns 保存后的最新站点设置和版本号。
   * @throws {AppError} 设置字段无效或版本冲突时抛出。
   */
  saveSettings(input: unknown, actorUserId: number) {
    const fields = objectFields(input, ['version', 'settings']);
    const settings = validateSettings(fields.settings);
    return this.database.transaction(() => {
      if (fields.version !== this.managementRepository.settingsVersion()) conflict();
      const now = new Date().toISOString();
      this.siteRepository.saveSettings(settings, now);
      this.authRepository.audit(actorUserId, 'settings.update', 'site', now);
      return this.getSettings();
    });
  }
}
