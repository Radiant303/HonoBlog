import type { AppDatabase } from './connection';
import type { LinkKind, ManagedLink } from '../common/site';

export class ManagementRepository {
  constructor(private readonly db:AppDatabase) {}
  settingsVersion() {
    return this.db.query<{version:number}>("SELECT version FROM public_settings WHERE key='site'").get()?.version ?? 0;
  }
  about() {
    return this.db.query<{version:number; title:string; description:string|null; comments:number; contentMarkdown:string; contentHtml:string}>(
      "SELECT version,title,description,comments,content_markdown AS contentMarkdown,content_html AS contentHtml FROM pages WHERE slug='about'").get();
  }
  list(kind:LinkKind, page:number, pageSize:number) {
    const total = this.db.query<{n:number}>(`SELECT COUNT(*) n FROM ${kind} WHERE deleted_at IS NULL`).get()!.n;
    const rows = this.db.query<Omit<ManagedLink,'visible'> & {visible:number}>(`SELECT id,title,description,link,
      ${kind==='friends'?'avatar':'image'} AS image,visible,sort_order AS sortOrder,version FROM ${kind}
      WHERE deleted_at IS NULL ORDER BY sort_order DESC,id DESC LIMIT ? OFFSET ?`).all(pageSize,(page-1)*pageSize);
    return { items: rows.map(row=>({...row,visible:!!row.visible})),page,pageSize,total,hasMore:page*pageSize<total };
  }
  duplicate(kind:LinkKind, link:string, id:number) {
    return this.db.query(`SELECT 1 FROM ${kind} WHERE link=? AND id<>?`).get(link,id);
  }
  save(kind:LinkKind, row:ManagedLink, now:string) {
    const image = kind==='friends'?'avatar':'image';
    const values = [row.title,row.description,row.link,row.image,Number(row.visible),row.sortOrder,now];
    if (!row.id) return Number(this.db.query(`INSERT INTO ${kind}(title,description,link,${image},visible,sort_order,updated_at,created_at)
        VALUES(?,?,?,?,?,?,?,?)`).run(...values,now).lastInsertRowid);
    const changed = this.db.query(`UPDATE ${kind} SET title=?,description=?,link=?,${image}=?,visible=?,sort_order=?,updated_at=?,version=version+1
      WHERE id=? AND version=? AND deleted_at IS NULL`).run(...values,row.id,row.version).changes;
    return changed ? row.id : null;
  }
  change(kind:LinkKind, id:number, version:number, visible:boolean|null, now:string) {
    return this.db.query(`UPDATE ${kind} SET visible=?,deleted_at=?,updated_at=?,version=version+1
      WHERE id=? AND version=? AND deleted_at IS NULL`).run(Number(visible),visible===null?now:null,now,id,version).changes;
  }
}
