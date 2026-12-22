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

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        // 同步启动任务，不等待 run 完成，确保模型增量到达时立即推送给浏览器。
        void (async () => {
          try {
            await run((event) => {
              if (!signal.aborted) controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
            });
            if (!connection.signal.aborted) controller.close();
          } catch {
            if (connection.signal.aborted) return;
            try {
              const failure = new ChatError("MODEL_UNAVAILABLE");
              const event: ChatEvent = {
                type: "error",
                code: failure.code,
                message: failure.message,
                retryable: failure.retryable,
              };
              controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
              controller.close();
            } catch {
              // 流已被消费端取消或关闭时不再重复写入或关闭。
            }
          }
        })();
      },
      cancel() {
        connection.abort();
      },
    });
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
