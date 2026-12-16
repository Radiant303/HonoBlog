import type { AppDatabase } from "../database/connection";
import { AuthRepository } from "../database/auth";
import { LogRepository } from "../database/logs";
import { dayMs } from "../utils/site-time";
import { assertInteger } from "../utils/text";
import { objectFields } from "../utils/validation";

export class LogService {
  private readonly repo: LogRepository;

  constructor(private readonly db: AppDatabase) {
    this.repo = new LogRepository(db);
  }

  read() { return this.repo.read(); }

  save(input: unknown, actor: number) {
    const body = objectFields(input, ["viewsDays", "auditDays", "chatDays"]);
    const settings = {
      viewsDays: assertInteger(body.viewsDays, "访问日志保留天数", 0, 3650),
      auditDays: assertInteger(body.auditDays, "审计日志保留天数", 0, 3650),
      chatDays: assertInteger(body.chatDays, "问答日志保留天数", 0, 3650),
    };
    return this.db.transaction(() => {
      this.repo.save(settings);
      new AuthRepository(this.db).audit(actor, "logs.retention", null, new Date().toISOString(), settings);
      return settings;
    });
  }

  // 一次只处理一批，跨批次重新读取设置。0 表示永久保留。
  sweep(now = Date.now()) {
    const settings = this.read();
    let more = false;
    for (const key of ["viewsDays", "auditDays", "chatDays"] as const) {
      const days = settings[key];
      if (days && this.repo.deleteBatch(key, new Date(now - days * dayMs).toISOString()) === 1000) more = true;
    }
    return more;
  }

  schedule() {
    const run = () => {
      let delay = dayMs;
      try { if (this.sweep()) delay = 100; }
      catch { console.error("[logs] 定期清理失败"); delay = 3600000; }
      timer = setTimeout(run, delay);
    };
    let timer = setTimeout(run, 60_000);
    return () => clearTimeout(timer);
  }
}
