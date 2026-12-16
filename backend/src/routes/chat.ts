import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { AppError } from "../common/common";
import { ChatError, type ChatInput } from "../common/chat";
import { assertText, normalizePostSlug } from "../utils/text";
import type { ChatService } from "../services/agents/chat";
import type { AuthService } from "../services/auth";
import { clientIp } from "./client-ip";

function badRequest(): never {
  throw new AppError("INVALID_ARGUMENT", "请提交有效的对话消息。", 400);
}
function object(input: unknown, allowed: string[]) {
  if (!input || typeof input !== "object" || Array.isArray(input) ||
    Object.keys(input).some(key => !allowed.includes(key))) badRequest();
  return input as Record<string, unknown>;
}
function parseChat(input: unknown): ChatInput {
  const { messages, earlierBytes, pageSlug } = object(input, ["messages", "earlierBytes", "pageSlug"]);
  if (!Array.isArray(messages) || messages.length > 9 || messages.length % 2 !== 1) badRequest();
  if (earlierBytes !== undefined && (messages.length !== 9 || typeof earlierBytes !== "number" ||
    !Number.isSafeInteger(earlierBytes) || earlierBytes < 0)) badRequest();
  return {
    earlierBytes,
    messages: messages.map((item, index) => {
      const { role, content } = object(item, ["role", "content"]);
      const expected = index % 2 === 0 ? "user" : "assistant";
      if (role !== expected) badRequest();
      return { role: expected, content: assertText(content, "content", role === "user" ? 2000 : 4000) };
    }),
    pageSlug: pageSlug === undefined ? undefined : normalizePostSlug(pageSlug),
  };
}

export function createChatRoutes(service?: ChatService, auth?: AuthService) {
  const routes = new Hono();
  routes.post("/", bodyLimit({ maxSize: 320_000, onError: badRequest }), async c => {
    // Only server-issued IDs go into the per-request usage ledger.
    const requestId = crypto.randomUUID();
    c.set("requestId", requestId);
    c.header("x-request-id", requestId);
    const origin = c.req.header("origin"), site = c.req.header("sec-fetch-site");
    // A same-origin development proxy can rewrite Host while preserving the browser's fetch metadata.
    if (site && site !== "same-origin" && site !== "none") badRequest();
    if (site !== "same-origin" && origin && origin !== new URL(c.req.url).origin) badRequest();
    if (c.req.header("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") badRequest();
    const input = parseChat(await c.req.json().catch(badRequest));
    if (!service || !auth) throw new ChatError("MODEL_NOT_CONFIGURED");
    const header = c.req.header("cookie");
    const userId = auth.userFromCookies(header)?.id ?? null;
    const visitor = auth.visitor(header);
    const ip = clientIp(c);
    const newGuestIp = userId === null && visitor.cookie ? ip ?? "local" : undefined;
    const connection = new AbortController();
    const signal = AbortSignal.any([c.req.raw.signal, connection.signal]);
    const run = service.open(input, requestId, { visitorKey: visitor.key, userId, ip }, signal, newGuestIp);
    if (visitor.cookie) c.header("set-cookie", visitor.cookie);
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        void run(event => {
          if (!signal.aborted) controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
        }).finally(() => { if (!connection.signal.aborted) controller.close(); });
      },
      cancel() { connection.abort(); },
    });
    return c.newResponse(stream, { headers: {
      "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store, no-transform",
      "x-accel-buffering": "no", "x-content-type-options": "nosniff",
    } });
  });
  return routes;
}
