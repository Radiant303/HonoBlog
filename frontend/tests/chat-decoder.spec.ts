import { describe, expect, it } from "vitest";
import { ChatEventDecoder } from "../src/api/chat";
import { ChatFailure, type ChatEvent } from "../src/common/chat";

function createDecoder(): ChatEventDecoder {
  return new ChatEventDecoder({ status: 200, requestId: "decoder-test" });
}

function failureFrom(run: () => unknown): ChatFailure {
  try {
    run();
  } catch (error) {
    if (error instanceof ChatFailure) return error;
    throw error;
  }
  throw new Error("预期抛出 ChatFailure。");
}

describe("ChatEventDecoder", () => {
  it("按顺序解码思考、工具、正文和带筛选链接的完成事件", () => {
    const decoder = createDecoder();
    const input = [
      { type: "thinking", kind: "summary", text: "先看文章" },
      { type: "thinking", kind: "process", text: "继续分析" },
      { type: "tool", name: "search_posts", status: "ok", count: 0 },
      { type: "tool", name: "read_post", status: "error" },
      { type: "text", text: "回答" },
      {
        type: "done",
        status: "answer",
        links: [{ title: "有效文章", url: "/posts/valid-slug" }, { title: "外链", url: "https://example.com" }],
      },
    ];
    const events = input.map((event) => decoder.parse(JSON.stringify(event), false));
    expect(events).toHaveLength(input.length);
    expect(events.at(-1)).toEqual({
      type: "done",
      status: "answer",
      links: [{ title: "有效文章", url: "/posts/valid-slug" }],
    });
  });

  it("撤回正文后允许重新思考与调用工具，但要求重新出现非空白正文", () => {
    const decoder = createDecoder();
    const sequence: ChatEvent[] = [
      { type: "thinking", kind: "process", text: "第一段思考" },
      { type: "text", text: "临时正文" },
      { type: "text_reset" },
      { type: "thinking", kind: "process", text: "重新思考" },
      { type: "tool", name: "list_posts", status: "ok", count: 1 },
      { type: "text", text: " " },
      { type: "text", text: "正式回答" },
      { type: "done", status: "conversation" },
    ];
    const output = sequence.map((event) => decoder.parse(JSON.stringify(event), false));
    expect(output).toEqual(sequence);
  });

  it("区分非末尾坏 JSON、流末尾不完整 JSON 和协议错误事件", () => {
    const partial = failureFrom(() => createDecoder().parse('{"type":"text"', false));
    expect(partial).toMatchObject({
      code: "INVALID_RESPONSE",
      message: "无法识别回复格式，请重试。",
      retryable: true,
      status: 200,
      requestId: "decoder-test",
    });

    const truncated = failureFrom(() => createDecoder().parse('{"type":"text"', true));
    expect(truncated).toMatchObject({ code: "INTERRUPTED", message: "回复中断，请重试。", status: 200 });

    const modelFailure = failureFrom(() => createDecoder().parse(JSON.stringify({
      type: "error", code: "RATE_LIMITED", message: "提问过于频繁", retryable: true,
    }), false));
    expect(modelFailure).toMatchObject({
      code: "RATE_LIMITED", message: "提问过于频繁", retryable: true, status: 200, requestId: "decoder-test",
    });

    const malformedError = failureFrom(() => createDecoder().parse(JSON.stringify({
      type: "error", code: "RATE_LIMITED", message: "提问过于频繁", retryable: "yes",
    }), false));
    expect(malformedError.code).toBe("INVALID_RESPONSE");
  });

  it.each([
    ["撤回前收到撤回", [{ type: "text_reset" }]],
    ["正文后收到思考重置", [{ type: "text", text: "正文" }, { type: "thinking_reset" }]],
    ["仅空白正文后完成", [{ type: "text", text: "  \n " }, { type: "done", status: "answer" }]],
    ["撤回后未补正文直接完成", [{ type: "text", text: "正文" }, { type: "text_reset" }, { type: "done", status: "answer" }]],
    ["原型链工具名", [{ type: "tool", name: "__proto__", status: "ok", count: 1 }]],
    ["负数工具计数", [{ type: "tool", name: "list_posts", status: "ok", count: -1 }]],
    ["非整数工具计数", [{ type: "tool", name: "list_posts", status: "ok", count: 1.5 }]],
    ["非法完成状态", [{ type: "text", text: "正文" }, { type: "done", status: "partial" }]],
    ["非对象 JSON", ["null"]],
  ])("拒绝非法事件序列：%s", (_label, events) => {
    const decoder = createDecoder();
    const error = failureFrom(() => {
      for (const event of events) {
        const value = typeof event === "string" ? event : JSON.stringify(event);
        decoder.parse(value, false);
      }
    });
    expect(error.code).toBe("INVALID_RESPONSE");
  });
});
