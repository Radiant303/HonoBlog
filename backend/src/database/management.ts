import type { AppDatabase } from './connection';
import type { LinkKind, ManagedLink } from '../common/site';

export class ManagementRepository {
  constructor(private readonly database: AppDatabase) {}

  settingsVersion() {
    const row = this.database.query<{ version: number }>("SELECT version FROM public_settings WHERE key='site'").get();
    return row?.version ?? 0;
  }

  about() {
    return this.database.query<{
      version: number;
      title: string;
      description: string | null;
      comments: number;
      contentMarkdown: string;
      contentHtml: string;
    }>(
      "SELECT version,title,description,comments,content_markdown AS contentMarkdown,content_html AS contentHtml FROM pages WHERE slug='about'",
    ).get();
  }

  list(kind: LinkKind, page: number, pageSize: number) {
    const imageColumn = kind === 'friends' ? 'avatar' : 'image';
    const countRow = this.database.query<{ n: number }>(`SELECT COUNT(*) n FROM ${kind} WHERE deleted_at IS NULL`).get();
    const total = countRow?.n ?? 0;
    const rows = this.database.query<Omit<ManagedLink, 'visible'> & { visible: number }>(
      `SELECT id,title,description,link,${imageColumn} AS image,visible,sort_order AS sortOrder,version FROM ${kind}
       WHERE deleted_at IS NULL ORDER BY sort_order DESC,id DESC LIMIT ? OFFSET ?`,
    ).all(pageSize, (page - 1) * pageSize);
    const items = rows.map((row) => ({ ...row, visible: row.visible !== 0 }));
    return { items, page, pageSize, total, hasMore: page * pageSize < total };
  }

  duplicate(kind: LinkKind, link: string, id: number) {
    return this.database.query(`SELECT 1 FROM ${kind} WHERE link=? AND id<>?`).get(link, id);
  }

  save(kind: LinkKind, row: ManagedLink, now: string) {
    const imageColumn = kind === 'friends' ? 'avatar' : 'image';
    const values = [row.title, row.description, row.link, row.image, Number(row.visible), row.sortOrder, now];
    if (!row.id) {
      const result = this.database.query(
        `INSERT INTO ${kind}(title,description,link,${imageColumn},visible,sort_order,updated_at,created_at)
         VALUES(?,?,?,?,?,?,?,?)`,
      ).run(...values, now);
      return Number(result.lastInsertRowid);
    }
    const changed = this.database.query(
      `UPDATE ${kind} SET title=?,description=?,link=?,${imageColumn}=?,visible=?,sort_order=?,updated_at=?,version=version+1
       WHERE id=? AND version=? AND deleted_at IS NULL`,
    ).run(...values, row.id, row.version).changes;
    return changed ? row.id : null;
  }

  change(kind: LinkKind, id: number, version: number, visible: boolean | null, now: string) {
    const deletedAt = visible === null ? now : null;
    return this.database.query(
      `UPDATE ${kind} SET visible=?,deleted_at=?,updated_at=?,version=version+1
       WHERE id=? AND version=? AND deleted_at IS NULL`,
    ).run(Number(visible), deletedAt, now, id, version).changes;
  }
}
