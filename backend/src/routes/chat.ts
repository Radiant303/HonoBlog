import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { AppError } from "../common/common";
import { ChatError, type ChatEvent, type ChatInput } from "../common/chat";
import { assertText, normalizePostSlug } from "../utils/text";
import type { ChatService } from "../services/agents/chat";
import type { AuthService } from "../services/auth";
import { clientIp } from "./client-ip";

// 与前端 `useChat` 保留的最近历史轮数一致，最多携带 4 组问答加当前提问。
const maxHistoryPairs = 4;
const maxMessages = maxHistoryPairs * 2 + 1;
const maxUserLength = 2000;
const maxAssistantLength = 4000;
const maxBodyBytes = 320_000;

function badRequest(): never {
  throw new AppError("INVALID_ARGUMENT", "请提交有效的对话消息。", 400);
}

function parseChatObject(input: unknown, allowed: readonly string[]): Record<string, unknown> {
  if (input === null || typeof input !== "object" || Array.isArray(input)) badRequest();
  if (Object.keys(input).some((key) => !allowed.includes(key))) badRequest();
  return input as Record<string, unknown>;
}

function parseChatMessage(item: unknown, index: number): ChatInput["messages"][number] {
  const { role, content } = parseChatObject(item, ["role", "content"]);
  const expectedRole = index % 2 === 0 ? "user" : "assistant";
  if (role !== expectedRole) badRequest();
  const maximum = expectedRole === "user" ? maxUserLength : maxAssistantLength;
  return { role: expectedRole, content: assertText(content, "content", maximum) };
}

function parseChat(input: unknown): ChatInput {
  const { messages, earlierBytes, pageSlug } = parseChatObject(input, ["messages", "earlierBytes", "pageSlug"]);
  if (!Array.isArray(messages) || messages.length > maxMessages || messages.length % 2 !== 1) badRequest();
  if (earlierBytes !== undefined && (
    messages.length !== maxMessages ||
    typeof earlierBytes !== "number" ||
    !Number.isSafeInteger(earlierBytes) ||
    earlierBytes < 0
  )) {
    badRequest();
  }
  return {
    earlierBytes,
    messages: messages.map((item, index) => parseChatMessage(item, index)),
    pageSlug: pageSlug === undefined ? undefined : normalizePostSlug(pageSlug),
  };
}

function assertChatRequestSource(request: { url: string; header(name: string): string | undefined }): void {
  const origin = request.header("origin");
  const fetchSite = request.header("sec-fetch-site");
  // 同源开发代理可能改写 Host，但会保留浏览器的 Sec-Fetch-* 请求头。
  if (fetchSite !== undefined && fetchSite !== "" && fetchSite !== "same-origin" && fetchSite !== "none") {
    badRequest();
  }
  if (fetchSite !== "same-origin" && origin !== undefined && origin !== "" && origin !== new URL(request.url).origin) {
    badRequest();
  }
}

function createChatStream(run: ReturnType<ChatService["open"]>, signal: AbortSignal, connection: AbortController) {
  const encoder = new TextEncoder();

  async function sendEvents(controller: ReadableStreamDefaultController<Uint8Array>) {
    function enqueue(event: ChatEvent) {
      controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
    }

    // 请求中止后停止推送正文。只有读取端取消时，才跳过流的收尾。
    try {
      await run((event) => {
        if (!signal.aborted) enqueue(event);
      });
      if (!connection.signal.aborted) controller.close();
    } catch {
      if (connection.signal.aborted) return;
      try {
        const { code, message, retryable } = new ChatError("MODEL_UNAVAILABLE");
        enqueue({ type: "error", code, message, retryable });
        controller.close();
      } catch {
        // 读取端可能已关闭响应流，无法再发送错误事件。
      }
    }
  }

  return new ReadableStream<Uint8Array>({
    start(controller) {
      // 立即启动任务，让读取端在任务结束前就能收到增量事件。
      void sendEvents(controller);
    },
    cancel() {
      connection.abort();
    },
  });
}

export function createChatRoutes(service?: ChatService, auth?: AuthService) {
  const routes = new Hono();
  routes.post("/", bodyLimit({ maxSize: maxBodyBytes, onError: badRequest }), async (context) => {
    // 全局请求 ID 中间件可能沿用客户端的 X-Request-Id，用量账本必须使用服务端新生成的 ID。
    const requestId = crypto.randomUUID();
    context.set("requestId", requestId);
    context.header("x-request-id", requestId);

    assertChatRequestSource(context.req);
    const mediaType = context.req.header("content-type")?.split(";")[0]?.trim().toLowerCase();
    if (mediaType !== "application/json") badRequest();
    const input = parseChat(await context.req.json().catch(badRequest));

    if (!service || !auth) throw new ChatError("MODEL_NOT_CONFIGURED");
    const header = context.req.header("cookie");
    const userId = auth.userFromCookies(header)?.id ?? null;
    const visitor = auth.visitor(header);
    const ip = clientIp(context);
    const newGuestIp = userId === null && visitor.cookie ? ip ?? "local" : undefined;

    const connection = new AbortController();
    const signal = AbortSignal.any([context.req.raw.signal, connection.signal]);
    // 必须在返回流响应前同步完成额度预占和模型检查，失败才能返回正常的 HTTP 错误状态。
    const run = service.open(input, requestId, { visitorKey: visitor.key, userId, ip }, signal, newGuestIp);
    if (visitor.cookie) context.header("set-cookie", visitor.cookie);

    const stream = createChatStream(run, signal, connection);
    return context.newResponse(stream, {
      headers: {
        "content-type": "application/x-ndjson; charset=utf-8",
        "cache-control": "no-store, no-transform",
        "x-accel-buffering": "no",
        "x-content-type-options": "nosniff",
      },
    });
  });
  return routes;
}
