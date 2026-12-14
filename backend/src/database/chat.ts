import type { ChatRecord } from "../common/chat";
import type { AppDatabase } from "./connection";

export class ChatRepository {
  constructor(private database: AppDatabase) {}

  record(entry: ChatRecord) {
    this.database.query(`INSERT INTO chat_usage (
      request_id, model_id, elapsed_ms, model_calls, tool_calls, usage_json, tools_json, status, error_code
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`).run(entry.requestId, entry.modelId, entry.elapsedMs,
      entry.models.length, entry.tools.length, JSON.stringify(entry.models), JSON.stringify(entry.tools),
      entry.status, entry.errorCode);
  }
}
