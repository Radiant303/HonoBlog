import { AppError } from "../common/common";
import type { AuthUser } from "../common/auth";
import type { CommentOrder, ReviewStatus } from "../common/comments";
import type { AppDatabase } from "../database/connection";
import { AuthRepository } from "../database/auth";
import { CommentRepository } from "../database/comments";
import { SiteRepository } from "../database/site";
import { assertText, normalizeLineEndings, normalizePostSlug } from "../utils/text";
import { booleanField, conflict, invalid, isoDate, objectFields, pagination, positive } from "../utils/validation";

function unavailable(): never { throw new AppError("NOT_FOUND", "评论或页面不可用。", 404); }
export class CommentService {
  private readonly repo: CommentRepository;
  private readonly site: SiteRepository;
  private readonly audit: AuthRepository;
  constructor(private readonly db: AppDatabase, private readonly loginAvailable: () => boolean = () => true) {
    this.repo = new CommentRepository(db);
    this.site = new SiteRepository(db);
    this.audit = new AuthRepository(db);
  }
  private requireLogin(settings: ReturnType<SiteRepository["getSettings"]>): boolean {
    return settings?.requireLogin !== false && this.loginAvailable();
  }
  private resolve(path: unknown) {
    if (typeof path !== "string") invalid("请指定评论页。");
    if (path.startsWith("/posts/")) {
      let slug: string;
      try { slug = decodeURIComponent(path.slice(7)); } catch { return unavailable(); }
      path = `/posts/${normalizePostSlug(slug)}`;
    }
    return this.repo.page(String(path)) ?? unavailable();
  }
  list(query: Record<string,string | undefined>, user: AuthUser | null, actor: string, needsSetup: boolean) {
    const { page, pageSize } = pagination(query), order = query.order ?? "desc";
    if (!["asc", "desc", "hot"].includes(order)) invalid("评论排序无效。");
    const viewer = user && { displayName: user.displayName, login: user.login, avatarUrl: user.avatarUrl, profileUrl: user.profileUrl };
    return { ...this.repo.list(this.resolve(query.path), actor, order as CommentOrder, page, pageSize), viewer,
      requireLogin: this.requireLogin(this.site.getSettings()), oauthConfigured: this.loginAvailable(), needsSetup };
  }
  submit(body: Record<string,unknown>, user: AuthUser | null, ip: string | null = null) {
    objectFields(body, ["path","parentId","content"]);
    const content = normalizeLineEndings(assertText(body.content, "评论", 10000));
    const parent = body.parentId == null ? null : positive(body.parentId);
    return this.db.transaction(() => {
      const settings = this.site.getSettings();
      if (!user && this.requireLogin(settings)) throw new AppError("UNAUTHENTICATED", "请先使用 GitHub 登录。", 401);
      const key = this.resolve(body.path);
      if (parent && this.repo.visiblePage(parent) !== key) unavailable();
      const status = settings?.moderateComments === false ? "approved" : "pending";
      const id = this.repo.insert(key,parent,user?.id ?? null,content,status,new Date().toISOString(),ip);
      return { id, status };
    });
  }
  like(id: number, body: Record<string,unknown>, actor: string) {
    objectFields(body,["liked"]);
    const liked = booleanField(body.liked,"点赞状态");
    return this.db.transaction(() => {
      if (!this.repo.visiblePage(positive(id))) unavailable();
      return this.repo.like(id,actor,liked,new Date().toISOString());
    });
  }
  pending() { return { pending: this.repo.pending() }; }
  admin(query: Record<string,string | undefined>) {
    const field = (name: string) => assertText(query[name] ?? "",name,200,0);
    const status = field("status"), from = query.from ? isoDate(query.from) : "", to = query.to ? isoDate(query.to) : "";
    if (from && to && from > to) invalid("起始时间不能晚于结束时间。");
    if (status && !["approved","pending","spam"].includes(status)) invalid("评论状态无效。");
    return this.repo.reviewList({ ...pagination(query), author: field("author"), article: field("article"), content: field("content"), status, from, to });
  }
  review(body: Record<string,unknown>, actor: number) {
    objectFields(body,["items","status"]);
    const { items, status } = body;
    if (typeof status !== "string" || !["approved","spam","deleted"].includes(status)) invalid("审核操作无效。");
    if (!Array.isArray(items) || !items.length || items.length > 100) invalid("请选择 1–100 条评论。");
    return this.db.transaction(() => {
      const now = new Date().toISOString();
      for (const row of items) {
        const item = objectFields(row,["id","version"]), id = positive(item.id);
        if (!this.repo.review(id,positive(item.version),status as ReviewStatus,actor,now)) conflict();
        this.audit.audit(actor,`comments.${status}`,String(id),now,{ version: item.version });
      }
      return { updated: items.length, ...this.pending() };
    });
  }
}
