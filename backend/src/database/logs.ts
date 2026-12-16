import type { AppDatabase } from "./connection";

export interface Retention { viewsDays: number; auditDays: number; chatDays: number }
const tables = { viewsDays: "page_views", auditDays: "audit_logs", chatDays: "chat_usage" };

export class LogRepository {
  constructor(private readonly db: AppDatabase) {}

  read() {
    return this.db.query<Retention>(`SELECT views_days AS viewsDays, audit_days AS auditDays,
      chat_days AS chatDays FROM log_retention WHERE id=1`).get()!;
  }

  save(input: Retention) {
    this.db.query("UPDATE log_retention SET views_days=?, audit_days=?, chat_days=? WHERE id=1")
      .run(input.viewsDays, input.auditDays, input.chatDays);
  }

  deleteBatch(key: keyof Retention, before: string) {
    const table = tables[key];
    return this.db.query(`DELETE FROM ${table} WHERE rowid IN (
      SELECT rowid FROM ${table} WHERE created_at < ? ORDER BY created_at LIMIT 1000
    )`).run(before).changes;
  }
}
