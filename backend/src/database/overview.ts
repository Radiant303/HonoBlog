import type { AppDatabase } from './connection';
import { PUBLIC_POST_CONDITION } from './posts';
import { visibleComments } from './comments';
import { isDecimalInteger } from '../utils/text';

interface ChatTotals {
  requests: number;
  inputTokens: number | null;
  outputTokens: number | null;
  incomplete: number;
}

// 一次提问可以有多次模型调用。按请求去重计次，每次调用的用量分别累加。
const chatFields = `
  COUNT(DISTINCT c.request_id) AS requests,
  SUM(json_extract(m.value, '$.input')) AS inputTokens,
  SUM(json_extract(m.value, '$.output')) AS outputTokens,
  COUNT(*) FILTER (WHERE json_extract(m.value, '$.source') IS NOT 'provider') AS incomplete`;
const chatUsage = `FROM chat_usage c LEFT JOIN json_each(c.usage_json) m
  WHERE c.created_at >= ? AND c.created_at < ?`;
const identities = `COUNT(DISTINCT c.visitor_key) FILTER (WHERE c.user_id IS NULL) AS guests,
  COUNT(DISTINCT c.user_id) AS accounts,
  COUNT(DISTINCT c.request_id) FILTER (WHERE c.user_id IS NULL AND c.visitor_key IS NULL) AS unattributed`;
type Totals = ChatTotals & { guests: number; accounts: number; unattributed: number };

interface UsageFilters {
  start: string; end: string; page: number; pageSize: number;
  model: string; reader: string; status: string; kind: string; requestId: string; ip: string; grouped: boolean;
}
type UsageRow = ChatTotals & {
  account: string | null; guest: string | null; requestId: string | null; model: string | null;
  ip: string | null; protocol: string | null;
  createdAt: string; elapsedMs: number; status: string | null; errorCode: string | null;
  modelCalls: number; toolCalls: number; cacheRead: number | null; cacheWrite: number | null;
};

export class OverviewRepository {
  constructor(private readonly db:AppDatabase) {}

  pageKey(path: string) {
    if (['/', '/friends', '/projects', '/tags', '/archives'].includes(path)) return path;
    if (path === '/about') {
      const page = this.db.query<{ id: number }>("SELECT id FROM pages WHERE slug='about'").get();
      return page ? `page:${page.id}` : '/about';
    }
    const [, kind, slug] = path.split('/');
    if (kind === 'page' && slug && isDecimalInteger(slug) && Number(slug) >= 2 && Number(slug) <= 1000) {
      const found = this.db.query(`SELECT 1 FROM posts p WHERE ${PUBLIC_POST_CONDITION} LIMIT 1 OFFSET (?-1)*
        COALESCE((SELECT json_extract(value_json,'$.pageSize') FROM public_settings WHERE key='site'),10)`).get(Number(slug));
      return found ? path : null;
    }
    if (!slug) return null;
    if (kind === 'posts') {
      const post = this.db.query<{ id: number }>(`SELECT id FROM posts p WHERE ${PUBLIC_POST_CONDITION} AND slug=?`).get(slug);
      return post ? `post:${post.id}` : null;
    }
    if (kind === 'tags' || kind === 'categories') {
      const field = kind === 'tags' ? 'tag_id' : 'category_id';
      const found = this.db.query<{ id: number }>(`SELECT t.id FROM ${kind} t JOIN posts_${kind} r ON r.${field}=t.id
        JOIN posts p ON p.id=r.post_id WHERE ${PUBLIC_POST_CONDITION} AND (t.slug=? OR t.name=? COLLATE NOCASE) LIMIT 1`).get(slug, slug);
      return found ? `${kind}:${found.id}` : null;
    }
    return null;
  }

  record(event: string, visitor: string, key: string, now: string) {
    let kind = 'other';
    if (key.startsWith('post:')) kind = 'post';
    else if (key.startsWith('page:')) kind = 'about';
    this.db.query(`INSERT INTO page_views (event_id,visitor_key,page_key,kind,created_at)
      VALUES (?,?,?,?,?) ON CONFLICT(event_id) DO NOTHING`).run(event, visitor, key, kind, now);
  }
  totals(start:string,end:string,today:string,yesterday:string) {
    return this.db.query<{views:number;visitors:number;reads:number;postReads:number;today:number;yesterday:number}>(`
      SELECT COUNT(*) views,COUNT(DISTINCT visitor_key) visitors,
        COUNT(*) FILTER (WHERE kind IN ('post','about')) reads,COUNT(*) FILTER (WHERE kind='post') postReads,
        COUNT(*) FILTER (WHERE created_at>=?) today,COUNT(*) FILTER (WHERE created_at>=? AND created_at<?) yesterday
      FROM page_views WHERE created_at>=? AND created_at<?`).get(today,yesterday,today,start,end)!;
  }
  interactions(start:string,end:string) {
    return this.db.query<{comments:number;replies:number;likes:number}>(`${visibleComments}
      SELECT COUNT(*) FILTER (WHERE c.parent_id IS NULL) comments, COUNT(*) FILTER (WHERE c.parent_id IS NOT NULL) replies,
        (SELECT COUNT(*) FROM visible v JOIN comment_likes l ON l.comment_id=v.id WHERE l.created_at>=? AND l.created_at<?) likes
      FROM visible v JOIN comments c ON c.id=v.id WHERE c.created_at>=? AND c.created_at<?`).get(start,end,start,end)!;
  }
  chatTotals(start: string, end: string) {
    return this.db.query<Totals>(`SELECT ${chatFields}, ${identities} ${chatUsage}`).get(start, end)!;
  }
  usage(filters: UsageFilters) {
    let conditions = "c.created_at >= ? AND c.created_at < ?";
    const args = [filters.start, filters.end];
    if (filters.model) {
      conditions += " AND instr(lower(c.model_id),lower(?))";
      args.push(filters.model);
    }
    if (filters.ip) {
      conditions += " AND instr(c.client_ip,lower(?))";
      args.push(filters.ip);
    }
    if (filters.reader) {
      // 表格中复制的提问者名称与单独的账号、游客编号都能命中。
      conditions += ` AND instr(lower(CASE WHEN c.user_id IS NOT NULL THEN '@'||u.login
        WHEN c.visitor_key IS NOT NULL THEN '游客 '||substr(c.visitor_key,7,10)
        ELSE '历史记录' END), lower(?))`;
      args.push(filters.reader);
    }
    if (filters.status) {
      conditions += " AND c.status=?";
      args.push(filters.status);
    }
    if (filters.requestId) {
      conditions += " AND c.request_id=?";
      args.push(filters.requestId);
    }
    if (filters.kind === 'guest') conditions += " AND c.user_id IS NULL AND c.visitor_key IS NOT NULL";
    if (filters.kind === 'account') conditions += " AND c.user_id IS NOT NULL";
    if (filters.kind === 'legacy') conditions += " AND c.user_id IS NULL AND c.visitor_key IS NULL";

    const source = "FROM chat_usage c LEFT JOIN users u ON u.id=c.user_id";
    const summary = this.db.query<Totals>(`SELECT ${chatFields}, ${identities} ${source}
      LEFT JOIN json_each(c.usage_json) m WHERE ${conditions}`).get(...args)!;
    const total = filters.grouped ? summary.accounts + summary.guests : summary.requests;

    // 分组前先将每轮多次模型调用合并，避免重复计算耗时和调用次数。明细只展开当前页。
    const paging = "LIMIT ? OFFSET ?";
    const selectedWindow = filters.grouped
      ? "AND (c.user_id IS NOT NULL OR c.visitor_key IS NOT NULL)"
      : `ORDER BY c.created_at DESC, c.request_id DESC ${paging}`;
    const detailColumns = filters.grouped
      ? "NULL AS requestId, NULL AS model, NULL AS status, NULL AS errorCode, NULL AS ip, NULL AS protocol"
      : "request_id AS requestId, model_id AS model, status, error_code AS errorCode, client_ip AS ip, protocol";
    const finalOrder = filters.grouped
      ? `GROUP BY user_id, CASE WHEN user_id IS NULL THEN visitor_key END ORDER BY requests DESC,user_id,guest ${paging}`
      : "GROUP BY request_id ORDER BY createdAt DESC,request_id DESC";

    const items = this.db.query<UsageRow>(`WITH selected AS (
      SELECT c.*, u.login FROM chat_usage c LEFT JOIN users u ON u.id=c.user_id WHERE ${conditions}
      ${selectedWindow}
    ), per_request AS (
      SELECT c.*, ${chatFields}, SUM(json_extract(m.value,'$.cacheRead')) AS cacheRead,
        SUM(json_extract(m.value,'$.cacheWrite')) AS cacheWrite
      FROM selected c LEFT JOIN json_each(c.usage_json) m GROUP BY c.request_id
    )
    SELECT login AS account, CASE WHEN user_id IS NULL THEN substr(visitor_key,7,10) END AS guest,
      MAX(created_at) AS createdAt, COUNT(*) AS requests, SUM(inputTokens) AS inputTokens,
      SUM(outputTokens) AS outputTokens, SUM(cacheRead) AS cacheRead, SUM(cacheWrite) AS cacheWrite,
      SUM(elapsed_ms) AS elapsedMs, SUM(model_calls) AS modelCalls, SUM(tool_calls) AS toolCalls, SUM(incomplete) AS incomplete,
      ${detailColumns}
    FROM per_request
    ${finalOrder}`)
      .all(...args, filters.pageSize, (filters.page - 1) * filters.pageSize);
    return {
      items,
      page: filters.page,
      pageSize: filters.pageSize,
      total,
      hasMore: filters.page * filters.pageSize < total,
      summary,
    };
  }
  chatBuckets(intervals: { start: string; end: string }[]) {
    return this.db.query<{ requests:number; tokens:number | null }>(`
      SELECT COUNT(DISTINCT c.request_id) AS requests,
        SUM(json_extract(m.value,'$.input') + json_extract(m.value,'$.output')) AS tokens
      FROM json_each(?) b LEFT JOIN chat_usage c
        ON c.created_at >= json_extract(b.value,'$.start') AND c.created_at < json_extract(b.value,'$.end')
      LEFT JOIN json_each(c.usage_json) m GROUP BY b.key ORDER BY b.key`).all(JSON.stringify(intervals));
  }
  chatReaders(start: string, end: string, page: number, pageSize: number) {
    return this.db.query<ChatTotals & { account: string | null; guest: string | null }>(`
      SELECT ${chatFields},
        (SELECT login FROM users WHERE id = c.user_id) AS account,
        CASE WHEN c.user_id IS NULL THEN substr(c.visitor_key, 7, 10) END AS guest
      ${chatUsage} AND (c.user_id IS NOT NULL OR c.visitor_key IS NOT NULL)
      GROUP BY c.user_id, CASE WHEN c.user_id IS NULL THEN c.visitor_key END
      ORDER BY requests DESC, c.user_id, guest
      LIMIT ? OFFSET ?`).all(start, end, pageSize, (page - 1) * pageSize);
  }
  buckets(intervals:{start:string;end:string}[]) {
    return this.db.query<{views:number;visitors:number}>(`SELECT COUNT(p.created_at) views, COUNT(DISTINCT p.visitor_key) visitors
      FROM json_each(?) b LEFT JOIN page_views p ON p.created_at>=json_extract(b.value,'$.start') AND p.created_at<json_extract(b.value,'$.end')
      GROUP BY b.key ORDER BY b.key`).all(JSON.stringify(intervals));
  }
}
