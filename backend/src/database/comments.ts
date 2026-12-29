import type { AppDatabase } from "./connection";
import type { CommentFilters, CommentOrder, CommentRow, ReviewRow, ReviewStatus } from "../common/comments";
import { PUBLIC_POST_CONDITION } from "./posts";

const pages = `SELECT cp.id AS page_id, '/posts/' || p.slug AS path, p.title AS article,
    (${PUBLIC_POST_CONDITION} AND p.comments=1) AS enabled
    FROM comment_pages cp JOIN posts p ON p.id=cp.post_id WHERE p.deleted_at IS NULL
  UNION ALL SELECT cp.id,'/friends','朋友们',COALESCE((SELECT json_extract(value_json,'$.friendsComments')
    FROM public_settings WHERE key='site'),1) FROM comment_pages cp WHERE cp.id='friends'
  UNION ALL SELECT cp.id, '/about', a.title, a.comments
    FROM comment_pages cp JOIN pages a ON a.id=cp.page_id WHERE a.slug='about'`;

// 页面开放评论且从根评论到当前评论均已通过审核时，当前评论才可见。
export const visibleComments = `WITH RECURSIVE pages_for_comments AS (${pages}),
  visible(id,page_id,root) AS (
    SELECT c.id,c.page_id,c.id FROM comments c JOIN pages_for_comments p ON p.page_id=c.page_id
      WHERE p.enabled=1 AND c.parent_id IS NULL AND c.status='approved'
    UNION ALL
    SELECT c.id,c.page_id,v.root FROM comments c JOIN visible v ON c.parent_id=v.id
      WHERE c.status='approved' AND c.page_id=v.page_id
  )`;

const fields = `c.id,c.parent_id AS parentId,c.content,c.created_at AS createdAt,
  COALESCE(u.display_name,'游客') AS author,u.avatar_url AS avatar,u.profile_url AS profileUrl,
  (SELECT COUNT(*) FROM comment_likes l WHERE l.comment_id=c.id) AS likes`;

function orderByClause(order: CommentOrder): string {
  if (order === 'asc') return 'r.created_at,r.id';
  if (order === 'hot') return 'score DESC,r.created_at DESC,r.id DESC';
  return 'r.created_at DESC,r.id DESC';
}

export class CommentRepository {
  constructor(private readonly db: AppDatabase) {}

  page(path: string) {
    return this.db.query<{ page_id: string }>(`SELECT page_id FROM (${pages}) WHERE path=? AND enabled=1`).get(path)?.page_id;
  }

  visiblePage(id: number) {
    return this.db.query<{ page_id: string }>(`${visibleComments} SELECT page_id FROM visible WHERE id=?`).get(id)?.page_id;
  }

  list(key: string, actor: string, order: CommentOrder, page: number, pageSize: number) {
    const sort = orderByClause(order);
    const counts = this.db.query<{ total: number; threads: number }>(`${visibleComments}
      SELECT COUNT(*) total,COUNT(DISTINCT root) threads FROM visible WHERE page_id=?`).get(key)!;
    const rows = this.db.query<CommentRow & { liked: number; rootId: number }>(`${visibleComments},
      roots AS (SELECT r.id,r.created_at,(SELECT COUNT(*) FROM comment_likes WHERE comment_id=r.id) score
        FROM visible v JOIN comments r ON r.id=v.id WHERE v.root=v.id AND v.page_id=?
        ORDER BY ${sort} LIMIT ? OFFSET ?)
      SELECT ${fields},v.root AS rootId, EXISTS(SELECT 1 FROM comment_likes WHERE comment_id=c.id AND actor_key=?) liked
      FROM visible v JOIN roots r ON v.root=r.id JOIN comments c ON c.id=v.id LEFT JOIN users u ON c.user_id=u.id
      ORDER BY ${sort},c.created_at,c.id`).all(key, pageSize, (page - 1) * pageSize, actor);
    const items = rows.map((row) => ({ ...row, liked: Boolean(row.liked) }));
    return {
      items,
      total: counts.total,
      page,
      pageSize,
      hasMore: page * pageSize < counts.threads,
    };
  }

  insert(key: string, parentId: number | null, userId: number | null, content: string, status: string, now: string, ip: string | null) {
    return Number(this.db.query(`INSERT INTO comments(page_id,parent_id,user_id,content,status,created_at,submit_ip)
      VALUES(?,?,?,?,?,?,?)`).run(key, parentId, userId, content, status, now, ip).lastInsertRowid);
  }

  like(id: number, actor: string, liked: boolean, now: string) {
    if (liked) {
      this.db.query('INSERT OR IGNORE INTO comment_likes VALUES(?,?,?)').run(id, actor, now);
    } else {
      this.db.query('DELETE FROM comment_likes WHERE comment_id=? AND actor_key=?').run(id, actor);
    }
    const count = this.db.query<{ n: number }>('SELECT COUNT(*) n FROM comment_likes WHERE comment_id=?').get(id);
    return { liked, likes: count?.n ?? 0 };
  }

  pending() {
    return this.db.query<{ n: number }>(`SELECT COUNT(*) n FROM comments c
      JOIN (${pages}) p ON p.page_id=c.page_id WHERE c.status='pending'`).get()!.n;
  }

  reviewList(filters: CommentFilters) {
    const where = ["c.status <> 'deleted'"];
    const args: string[] = [];
    if (filters.author) {
      where.push("(instr(lower(COALESCE(u.display_name,'游客')),lower(?)) OR instr(lower(u.login),lower(?)))");
      args.push(filters.author, filters.author);
    }
    if (filters.content) {
      where.push('instr(lower(c.content),lower(?))');
      args.push(filters.content);
    }
    if (filters.article) {
      where.push('instr(lower(p.article),lower(?))');
      args.push(filters.article);
    }
    if (filters.status) {
      where.push('c.status=?');
      args.push(filters.status);
    }
    if (filters.from) {
      where.push('c.created_at>=?');
      args.push(filters.from);
    }
    if (filters.to) {
      where.push('c.created_at<=?');
      args.push(filters.to);
    }

    const source = `FROM comments c JOIN (${pages}) p ON p.page_id=c.page_id LEFT JOIN users u ON c.user_id=u.id`;
    const conditions = `WHERE ${where.join(' AND ')}`;
    const total = this.db.query<{ total: number }>(`SELECT COUNT(*) total ${source} ${conditions}`).get(...args)!.total;
    // 直接回复对象独立关联，不受当前筛选条件和审核页码限制。
    const items = this.db.query<ReviewRow>(`SELECT ${fields},c.version,c.status,u.login,p.path,p.article,
        c.submit_ip AS ip, parent.status AS parentStatus,
        CASE WHEN parent.id IS NOT NULL THEN COALESCE(author.display_name,'游客') END AS parentAuthor,
        CASE WHEN length(parent.content)>120 THEN substr(parent.content,1,120) || '…'
          ELSE parent.content END AS parentExcerpt
      ${source}
      LEFT JOIN comments parent ON parent.id=c.parent_id AND parent.page_id=c.page_id AND parent.status<>'deleted'
      LEFT JOIN users author ON author.id=parent.user_id
      ${conditions}
      ORDER BY c.created_at DESC,c.id DESC LIMIT ? OFFSET ?`).all(...args, filters.pageSize, (filters.page - 1) * filters.pageSize);
    return {
      items,
      total,
      page: filters.page,
      pageSize: filters.pageSize,
      hasMore: total > filters.page * filters.pageSize,
      pending: this.pending(),
    };
  }

  review(id: number, version: number, status: ReviewStatus, actor: number, now: string) {
    const deletedAt = status === 'deleted' ? now : null;
    return this.db.query(`UPDATE comments SET status=?, reviewed_by=?, reviewed_at=?, deleted_at=?, version=version+1
      WHERE id=? AND version=? AND status <> 'deleted' AND status <> ?`)
      .run(status, actor, now, deletedAt, id, version, status).changes;
  }
}

export function mergeLikes(db: AppDatabase, guest: string, userId: number): void {
  db.query(`INSERT OR IGNORE INTO comment_likes SELECT comment_id,?,created_at FROM comment_likes WHERE actor_key=?`)
    .run(`user:${userId}`, guest);
  db.query('DELETE FROM comment_likes WHERE actor_key=?').run(guest);
}
