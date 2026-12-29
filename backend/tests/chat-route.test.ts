import { describe, expect, test } from "bun:test";
import { ChatError, type ChatEvent } from "../src/common/chat";
import type { AuthService } from "../src/services/auth";
import type { ChatService } from "../src/services/agents/chat";
import { createChatRoutes } from "../src/routes/chat";

type StreamRunner = (emit: (event: ChatEvent) => void) => Promise<void>;

function routeWithRunner(runner: StreamRunner, onOpen?: (requestId: string, signal: AbortSignal) => void) {
  const service = {
    open: (_input: unknown, requestId: string, _identity: unknown, signal: AbortSignal) => {
      onOpen?.(requestId, signal);
      return runner;
    },
  } as unknown as ChatService;
  const auth = {
    userFromCookies: () => null,
    visitor: () => ({ key: "guest:route-test", cookie: null }),
  } as unknown as AuthService;
  return createChatRoutes(service, auth);
}

function chatRequest(headers: Record<string, string> = {}): RequestInit {
  return {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify({ messages: [{ role: "user", content: "测试" }] }),
  };
}

function bodyOf(response: Response): ReadableStream<Uint8Array> {
  if (!response.body) throw new Error("预期返回流式响应体。");
  return response.body;
}

async function withTimeout<T>(promise: Promise<T>, milliseconds = 800): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error("等待问答流操作超时。")), milliseconds);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

describe("chat route stream lifecycle", () => {
  test("后台任务拒绝时补发脱敏错误事件、正常关闭流且不产生未处理拒绝", async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => { unhandled.push(reason); };
    process.on("unhandledRejection", onUnhandled);
    const app = routeWithRunner(async (emit) => {
      emit({ type: "text", text: "先到的片段" });
      throw new ChatError("TIMEOUT");
    });

    try {
      const response = await app.request("/", chatRequest());
      expect(response.status).toBe(200);
      const streamReader = bodyOf(response).getReader();
      try {
        let raw = "";
        const decoder = new TextDecoder();
        while (true) {
          const chunk = await withTimeout(streamReader.read());
          if (chunk.done) break;
          raw += decoder.decode(chunk.value, { stream: true });
        }
        const events = raw.trim().split("\n").filter(Boolean).map((line) => JSON.parse(line) as Record<string, unknown>);
        expect(events).toHaveLength(2);
        expect(events[0]).toEqual({ type: "text", text: "先到的片段" });
        expect(events[1]).toEqual({
          type: "error",
          code: "MODEL_UNAVAILABLE",
          message: "模型服务暂时不可用，请稍后重试。",
          retryable: true,
        });
        await Bun.sleep(20);
        expect(unhandled).toEqual([]);
      } finally {
        streamReader.releaseLock();
      }
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });

  test("后台任务尚未完成时前序正文已能分块读取，完成后正常结束流", async () => {
    const gate = Promise.withResolvers<void>();
    const app = routeWithRunner(async (emit) => {
      emit({ type: "text", text: "先到达" });
      await gate.promise;
      emit({ type: "text", text: "后到达" });
      emit({ type: "done", status: "conversation" });
    });

    try {
      const response = await withTimeout(Promise.resolve(app.request("/", chatRequest())));
      const reader = bodyOf(response).getReader();
      try {
        const first = await withTimeout(reader.read());
        expect(first.done).toBe(false);
        const firstText = new TextDecoder().decode(first.value);
        expect(firstText).toContain("先到达");
        expect(firstText).not.toContain("后到达");

        gate.resolve();
        let rest = "";
        while (true) {
          const chunk = await withTimeout(reader.read());
          if (chunk.done) break;
          rest += new TextDecoder().decode(chunk.value);
        }
        expect(rest).toContain("后到达");
        expect(rest).toContain('"type":"done"');
      } finally {
        reader.releaseLock();
      }
    } finally {
      gate.resolve();
    }
  });

  test("读取端取消后中止后台任务，并忽略迟到的正文和错误", async () => {
    const cancelled = Promise.withResolvers<void>();
    const lateEventSent = Promise.withResolvers<void>();
    const app = routeWithRunner(async (emit) => {
      emit({ type: "text", text: "取消前" });
      await cancelled.promise;
      emit({ type: "text", text: "取消后" });
      lateEventSent.resolve();
      throw new Error("后台任务已中止。");
    }, (_requestId, signal) => {
      signal.addEventListener("abort", () => cancelled.resolve(), { once: true });
    });

    const response = await app.request("/", chatRequest());
    const reader = bodyOf(response).getReader();
    try {
      expect((await withTimeout(reader.read())).done).toBe(false);
      await withTimeout(reader.cancel());
      await withTimeout(lateEventSent.promise);
      expect((await withTimeout(reader.read())).done).toBe(true);
    } finally {
      reader.releaseLock();
    }
  });

  test("请求中止后停止推送正文，仍正常关闭响应流", async () => {
    const client = new AbortController();
    const app = routeWithRunner(async (emit) => {
      emit({ type: "text", text: "中止前" });
      client.abort();
      emit({ type: "text", text: "中止后" });
    });

    const response = await app.request("/", { ...chatRequest(), signal: client.signal });
    expect(await withTimeout(response.text())).toBe('{"type":"text","text":"中止前"}\n');
  });

  test("用量记录使用服务端新生成的请求 ID 并忽略客户端传入的同名请求头", async () => {
    let openedRequestId = "";
    const app = routeWithRunner(async (emit) => {
      emit({ type: "text", text: "回答" });
      emit({ type: "done", status: "conversation" });
    }, (requestId) => { openedRequestId = requestId; });

    const response = await app.request("/", chatRequest({ "x-request-id": "client-chosen-request-id" }));
    await response.text();
    const responseRequestId = response.headers.get("x-request-id");
    expect(responseRequestId).toBe(openedRequestId);
    expect(responseRequestId).not.toBe("client-chosen-request-id");
    const groups = openedRequestId.split("-");
    expect(groups.map(group => group.length)).toEqual([8, 4, 4, 4, 12]);
    const digits = groups.join("");
    expect([...digits].every(char => "0123456789abcdef".includes(char))).toBe(true);
    expect(groups[2]!.startsWith("4")).toBe(true);
    expect(["8", "9", "a", "b"]).toContain(groups[3]!.charAt(0));
  });
});
