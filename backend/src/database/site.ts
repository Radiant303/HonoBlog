import type { AppDatabase } from "./connection";
import type { PublicLink, PublicPage, PublicSiteSettings, SiteImportLink } from "../common/site";

interface LinkRow {
  id: number;
  title: string;
  description: string | null;
  link: string;
  image: string | null;
}

interface PageRow {
  slug: string;
  title: string;
  description: string | null;
  comments: number;
  content_html: string;
  updated_at: string;
}

export class SiteRepository {
  constructor(private readonly database: AppDatabase) {}

  getSettings(): PublicSiteSettings | null {
    const row = this.database.query<{ value_json: string }>(
      "SELECT value_json FROM public_settings WHERE key = 'site';",
    ).get();
    if (!row) return null;
    try { return JSON.parse(row.value_json) as PublicSiteSettings; }
    catch { return null; }
  }

  saveSettings(settings: PublicSiteSettings, now: string): void {
    this.database.query(`INSERT INTO public_settings (key, value_json, updated_at)
      VALUES ('site', ?, ?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,
      version=version+1, updated_at=excluded.updated_at;`).run(JSON.stringify(settings), now);
  }

  getPage(slug: string): PublicPage | null {
    const row = this.database.query<PageRow>("SELECT * FROM pages WHERE slug = ?;").get(slug);
    return row ? { slug: row.slug, title: row.title, description: row.description,
      comments: row.comments === 1, contentHtml: row.content_html, updatedAt: row.updated_at } : null;
  }

  savePage(page: { slug: string; title: string; description: string | null; comments: boolean;
    contentMarkdown: string; contentHtml: string; contentText: string; updatedAt: string }): void {
    this.database.query(`INSERT INTO pages (slug, title, description, comments, content_markdown,
      content_html, content_text, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(slug) DO UPDATE SET title=excluded.title, description=excluded.description,
      comments=excluded.comments, version=version+1, content_markdown=excluded.content_markdown,
      content_html=excluded.content_html, content_text=excluded.content_text, updated_at=excluded.updated_at;`)
      .run(page.slug, page.title, page.description, page.comments ? 1 : 0,
        page.contentMarkdown, page.contentHtml, page.contentText, page.updatedAt, page.updatedAt);
  }

  listLinks(kind: "projects" | "friends"): PublicLink[] {
    const image = kind === "projects" ? "image" : "avatar";
    return this.database.query<LinkRow>(`SELECT id, title, description, link, ${image} AS image
      FROM ${kind} WHERE visible = 1 AND deleted_at IS NULL
      ORDER BY sort_order DESC, id DESC;`).all().map(({ title, description, link, image }) =>
      ({ title, description, link, image }));
  }

  importLink(kind: "projects" | "friends", item: SiteImportLink, now: string): void {
    const image = kind === "projects" ? "image" : "avatar";
    this.database.query(`INSERT INTO ${kind} (title, description, link, ${image}, visible, sort_order,
      created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(link) DO UPDATE SET title=excluded.title, description=excluded.description,
      ${image}=excluded.${image}, visible=excluded.visible, sort_order=excluded.sort_order,
      version=version+1, updated_at=excluded.updated_at, deleted_at=NULL;`).run(item.title, item.description ?? null,
      item.link, item.image ?? null, item.visible === false ? 0 : 1, item.sortOrder ?? 0, now, now);
  }
}
