import { ApiRequestError } from "./api";

export const toolLabels = {
  list_posts: "listPosts",
  list_tags: "listTags",
  search_posts_by_tag: "searchByTag",
  search_posts: "searchPosts",
  read_post: "readPost",
} as const;

export interface ChatInput {
  messages: { role: "user" | "assistant"; content: string }[];
  earlierBytes?: number;
  pageSlug?: string;
}
export interface ChatLink { title: string; url: string }
export type ChatStatus = "conversation" | "answer";
export type ToolStep = { name: keyof typeof toolLabels } & ({ status: "ok"; count: number } | { status: "error" });
export type ChatEvent =
  | { type: "thinking"; kind: "process" | "summary"; text: string }
  | { type: "thinking_reset" }
  | ({ type: "tool" } & ToolStep)
  | { type: "text"; text: string }
  | { type: "text_reset" }
  | { type: "done"; status: ChatStatus; links?: ChatLink[] };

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
  links?: ChatLink[];
  text: string;
  status?: ChatStatus;
  failure?: ChatFailure;
}
