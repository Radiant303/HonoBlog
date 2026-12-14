import type { AppDatabase } from './connection';
import { PUBLIC_POST_CONDITION } from './posts';
import { visibleComments } from './comments';

export class OverviewRepository {
  constructor(private readonly db:AppDatabase) {}

  pageKey(path:string) {
    if (['/','/friends','/projects','/tags','/archives'].includes(path)) return path;
    if (path==='/about') {
      const page=this.db.query<{id:number}>("SELECT id FROM pages WHERE slug='about'").get();
      return page ? `page:${page.id}` : '/about';
    }
    const [,kind,slug]=path.split('/');
    if (kind==='page' && slug && /^\d+$/.test(slug) && Number(slug)>=2 && Number(slug)<=1000) {
      return this.db.query(`SELECT 1 FROM posts p WHERE ${PUBLIC_POST_CONDITION} LIMIT 1 OFFSET (?-1)*
        COALESCE((SELECT json_extract(value_json,'$.pageSize') FROM public_settings WHERE key='site'),10)`).get(Number(slug)) ? path : null;
    }
    if (!slug) return null;
    if (kind==='posts') {
      const post=this.db.query<{id:number}>(`SELECT id FROM posts p WHERE ${PUBLIC_POST_CONDITION} AND slug=?`).get(slug);
      return post ? `post:${post.id}` : null;
    }
    if (kind==='tags' || kind==='categories') {
      const field=kind==='tags'?'tag_id':'category_id';
      const found=this.db.query<{id:number}>(`SELECT t.id FROM ${kind} t JOIN posts_${kind} r ON r.${field}=t.id
        JOIN posts p ON p.id=r.post_id WHERE ${PUBLIC_POST_CONDITION} AND (t.slug=? OR t.name=? COLLATE NOCASE) LIMIT 1`).get(slug,slug);
      return found ? `${kind}:${found.id}` : null;
    }
    return null;
  }
  record(event:string,visitor:string,key:string,now:string) {
    const kind=key.startsWith('post:')?'post':key.startsWith('page:')?'about':'other';
    this.db.query(`INSERT INTO page_views (event_id,visitor_key,page_key,kind,created_at)
      VALUES (?,?,?,?,?) ON CONFLICT(event_id) DO NOTHING`).run(event,visitor,key,kind,now);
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
  buckets(intervals:{start:string;end:string}[]) {
    return this.db.query<{views:number;visitors:number}>(`SELECT COUNT(p.created_at) views, COUNT(DISTINCT p.visitor_key) visitors
      FROM json_each(?) b LEFT JOIN page_views p ON p.created_at>=json_extract(b.value,'$.start') AND p.created_at<json_extract(b.value,'$.end')
      GROUP BY b.key ORDER BY b.key`).all(JSON.stringify(intervals));
  }
}
