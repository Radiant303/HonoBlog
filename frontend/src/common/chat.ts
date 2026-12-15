import { ApiRequestError } from "./api";

export const toolLabels = {
  list_posts: "查看文章列表",
  list_tags: "查看标签",
  search_posts_by_tag: "按标签查找",
  search_posts: "搜索文章",
  read_post: "阅读原文",
} as const;

export interface ChatInput {
  messages: { role: "user" | "assistant"; content: string }[];
  earlierBytes?: number;
  pageSlug?: string;
}
export interface ChatSource { index: number; title: string; url: string; quote?: string }
export type ChatStatus = "conversation" | "catalog" | "answer" | "insufficient" | "clarify";
export type ToolStep = { name: keyof typeof toolLabels } & ({ status: "ok"; count: number } | { status: "error" });
export type ChatEvent =
  | { type: "thinking"; kind: "process" | "summary"; text: string }
  | { type: "thinking_reset" }
  | ({ type: "tool" } & ToolStep)
  | { type: "sources"; items: ChatSource[] }
  | { type: "text"; text: string }
  | { type: "done"; status: ChatStatus };

export class ChatFailure extends ApiRequestError {
  constructor(code: string, message: string, readonly retryable: boolean, status?: number, requestId?: string) {
    super(code, message, status, requestId);
  }
}

export interface ChatTurn {
  id: number;
  question: string;
  tools: ToolStep[];
  thinking?: { kind: "process" | "summary" | "mixed"; text: string };
  sources?: ChatSource[];
  text: string;
  status?: ChatStatus;
  failure?: ChatFailure;
}
