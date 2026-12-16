import { AppError } from "./common";

export type ToolName = "list_posts" | "list_tags" | "search_posts_by_tag" | "search_posts" | "read_post";
export interface ChatInput {
  messages: { role: "user" | "assistant"; content: string }[];
  earlierBytes?: number;
  pageSlug?: string;
}
export interface ChatLink { title: string; url: string }
export interface ChatReply {
  status: "conversation" | "answer";
  links: ChatLink[];
}
export type ChatEvent =
  | { type: "thinking"; kind: "process" | "summary"; text: string }
  | { type: "thinking_reset" }
  | { type: "tool"; name: ToolName; status: "ok"; count: number }
  | { type: "tool"; name: ToolName; status: "error" }
  | { type: "text"; text: string }
  | { type: "text_reset" }
  | { type: "done"; status: ChatReply["status"]; links?: ChatLink[] }
  | { type: "error"; code: string; message: string; retryable: boolean };

export interface ChatMetrics {
  models: { elapsedMs: number; input: number | null; output: number | null; cacheRead?: number;
    cacheWrite?: number; source: "provider" | "unavailable" }[];
  tools: { name: ToolName | "unknown"; count: number | null; cached: boolean; code?: string }[];
}
export interface ChatIdentity {
  visitorKey: string;
  userId: number | null;
  ip: string | null;
}
export interface ChatRecord extends ChatMetrics {
  requestId: string;
  elapsedMs: number;
  status: ChatReply["status"] | "error" | "cancelled";
  errorCode: string | null;
}

const messages = {
  MODEL_NOT_CONFIGURED: "站内助手尚未配置模型。",
  MODEL_UNAVAILABLE: "模型服务暂时不可用，请稍后重试。",
  TOOLS_UNSUPPORTED: "当前模型不支持文章工具，请联系管理员。",
  TEMPORARY_FAILURE: "文章查询暂时失败，请稍后重试。",
  STALE_VERSION: "文章已变更或不再公开，请重新提问。",
  INVALID_ARGUMENT: "文章工具参数有误，请换个问法。",
  CONTEXT_EXCEEDED: "这段对话已达到消息上限，请新开会话继续聊。",
  BUDGET_EXCEEDED: "本轮已达到处理上限，请缩小问题范围。",
  TIMEOUT: "本轮问答超时，请稍后重试。",
  CANCELLED: "本轮问答已停止。",
} as const;
export class ChatError extends AppError {
  constructor(code: keyof typeof messages) {
    super(code, messages[code], code === "CONTEXT_EXCEEDED" ? 400 : 503,
      ["MODEL_UNAVAILABLE", "TEMPORARY_FAILURE", "STALE_VERSION", "TIMEOUT"].includes(code));
  }
}
