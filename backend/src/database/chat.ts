import type { ChatIdentity, ChatRecord } from "../common/chat";
import type { ModelProtocol } from "../common/models";
import type { AppDatabase } from "./connection";

export class ChatRepository {
  constructor(private database: AppDatabase) {}

  reserve(identity: ChatIdentity, requestId: string, modelId: string, protocol: ModelProtocol, createdAt: string,
    dayStart: string, dayEnd: string, limit: number) {
    const { visitorKey, userId } = identity;
    const actor = userId === null ? "user_id IS NULL AND visitor_key = ?" : "user_id = ?";
    // 同一条写语句检查并占用额度，计入尚未结束的并发请求。
    return this.database.query(`INSERT INTO chat_usage (
      request_id, model_id, protocol, visitor_key, user_id, client_ip, created_at,
      elapsed_ms, model_calls, tool_calls, usage_json, tools_json, status
    ) SELECT ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, '[]', '[]', 'running'
      WHERE (SELECT COUNT(*) FROM chat_usage
        WHERE ${actor} AND created_at >= ? AND created_at < ?) < ?`)
      .run(requestId, modelId, protocol, visitorKey, userId, identity.ip, createdAt,
        userId ?? visitorKey, dayStart, dayEnd, limit).changes === 1;
  }

  finish(entry: ChatRecord) {
    this.database.query(`UPDATE chat_usage SET elapsed_ms = ?, model_calls = ?, tool_calls = ?,
      usage_json = ?, tools_json = ?, status = ?, error_code = ? WHERE request_id = ?`)
      .run(entry.elapsedMs, entry.models.length, entry.tools.length, JSON.stringify(entry.models),
        JSON.stringify(entry.tools), entry.status, entry.errorCode, entry.requestId);
  }
}
