import type { AppDatabase } from "../database/connection";
import { AuthRepository } from "../database/auth";
import { LogRepository } from "../database/logs";
import { dayMs } from "../utils/site-time";
import { assertInteger } from "../utils/text";
import { objectFields } from "../utils/validation";

const cleanupBatchSize = 1000;
const nextBatchDelayMs = 100;
const retryDelayMs = 60 * 60 * 1000;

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

  // 每轮重新读取设置，每类日志最多清理一批。保留天数为 0 时永久保留。
  sweep(now = Date.now()) {
    const settings = this.read();
    let hasFullBatch = false;
    for (const key of ["viewsDays", "auditDays", "chatDays"] as const) {
      const days = settings[key];
      if (!days) continue;
      const cutoff = new Date(now - days * dayMs).toISOString();
      const deleted = this.repo.deleteBatch(key, cutoff);
      if (deleted === cleanupBatchSize) hasFullBatch = true;
    }
    return hasFullBatch;
  }

  schedule() {
    const run = () => {
      let delayMs: number;
      try {
        const hasFullBatch = this.sweep();
        delayMs = hasFullBatch ? nextBatchDelayMs : dayMs;
      } catch {
        console.error("[logs] 定期清理失败");
        delayMs = retryDelayMs;
      }
      timer = setTimeout(run, delayMs);
    };
    let timer = setTimeout(run, 60_000);
    return () => clearTimeout(timer);
  }
}
