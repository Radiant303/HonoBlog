import { AppError, type HealthResponse } from "../common/common";
import type { AppDatabase } from "../database";

export class HealthService {
  constructor(private readonly database: AppDatabase) {}

  check(requestId: string): HealthResponse {
    try {
      this.database.healthCheck();
      return {
        status: "ok",
        database: "ok",
        migrationVersion: this.database.getMigrationVersion(),
        requestId,
      };
    } catch {
      throw new AppError("DATABASE_UNAVAILABLE", "数据库暂不可用。", 503, true);
    }
  }
}
