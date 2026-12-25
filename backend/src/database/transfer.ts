import type { PostStatus } from '../common/posts';
import type { LinkKind } from '../common/site';
import type { TransferAbout, TransferLink, TransferPost } from '../common/transfer';
import type { AppDatabase } from './connection';

export class TransferRepository {
  constructor(private readonly database: AppDatabase) {}

  posts(status: PostStatus | null): TransferPost[] {
    const rows = this.database.query<Omit<TransferPost, 'comments' | 'tags' | 'categories'> & {
      id: number; comments: number;
    }>(`SELECT id, slug, title, summary, cover, content_markdown AS contentMarkdown,
               status, date, lastMod, sticky, comments
        FROM posts WHERE deleted_at IS NULL AND (? IS NULL OR status = ?) ORDER BY id`).all(status, status);
    const posts = new Map<number, TransferPost>();
    for (const { id, comments, ...post } of rows) {
      posts.set(id, { ...post, comments: Boolean(comments), tags: [], categories: [] });
    }
    for (const kind of ['tags', 'categories'] as const) {
      const key = kind === 'tags' ? 'tag_id' : 'category_id';
      const terms = this.database.query<{ postId: number; name: string; slug: string }>(
        `SELECT r.post_id AS postId, t.name, t.slug FROM posts_${kind} r
         JOIN ${kind} t ON t.id = r.${key} JOIN posts p ON p.id = r.post_id
         WHERE p.deleted_at IS NULL AND (? IS NULL OR p.status = ?) ORDER BY t.slug`,
      ).all(status, status);
      for (const { postId, name, slug } of terms) posts.get(postId)![kind].push({ name, slug });
    }
    return [...posts.values()];
  }

  links(kind: LinkKind): TransferLink[] {
    const image = kind === 'friends' ? 'avatar' : 'image';
    const rows = this.database.query<Omit<TransferLink, 'visible'> & { visible: number }>(
      `SELECT title, description, link, ${image} AS image, visible, sort_order AS sortOrder
       FROM ${kind} WHERE deleted_at IS NULL ORDER BY id`,
    ).all();
    return rows.map(row => ({ ...row, visible: Boolean(row.visible) }));
  }

  about(): TransferAbout | null {
    const page = this.database.query<Omit<TransferAbout, 'comments'> & { comments: number }>(
      "SELECT title, description, comments, content_markdown AS contentMarkdown FROM pages WHERE slug = 'about'",
    ).get();
    return page && { ...page, comments: Boolean(page.comments) };
  }

  // 回收站里的文章也占用原地址，避免旧文件重新公开已删除的内容。
  reservedSlugs() {
    return this.database.query<{ slug: string; active: number }>(
      'SELECT lower(slug) AS slug, max(deleted_at IS NULL) AS active FROM posts GROUP BY posts.slug',
    ).all();
  }

  reservedLinks(kind: LinkKind) {
    return this.database.query<{ link: string; active: number }>(
      `SELECT link, deleted_at IS NULL AS active FROM ${kind}`,
    ).all();
  }
}
