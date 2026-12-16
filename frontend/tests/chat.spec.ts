import { flushPromises, mount } from "@vue/test-utils";
import { defineComponent, ref } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useChat } from "../src/composables/useChat";
import { streamChat } from "../src/api/chat";

const encoder = new TextEncoder();
const headers = { "content-type": "application/x-ndjson; charset=utf-8", "x-request-id": "test-id" };
const done = { type: "done", status: "answer" };
const text = (value: string) => ({ type: "text", text: value });
const lines = (...events: unknown[]) => events.map(item => JSON.stringify(item)).join("\r\n") + "\n";
function reply(...events: unknown[]) { return new Response(lines(...events), { headers }); }
function setup() {
  const fetcher = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetcher);
  const slug = ref<string>();
  let chat!: ReturnType<typeof useChat>;
  const wrapper = mount(defineComponent({ setup() { chat = useChat(() => slug.value); return () => null; } }));
  const body = (n: number) => JSON.parse(String(fetcher.mock.calls[n]?.[1]?.body));
  return { ...chat, fetcher, wrapper, slug, body };
}
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("POST /api/chat", () => {
  it("decodes split UTF-8, CRLF, multiple events and a final line without LF", async () => {
    const tool = { type: "tool", name: "read_post", status: "ok", count: 1 };
    const first = lines(tool, text("示例进度"));
    const bytes = new ReadableStream<Uint8Array>({ start(controller) {
      for (const byte of encoder.encode(first)) controller.enqueue(Uint8Array.of(byte));
      controller.enqueue(encoder.encode("\n" + lines(text("为 50%。"), done).trim()));
      controller.close();
    } });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(bytes, { headers })));
    const events = [];
    for await (const event of streamChat({ messages: [{ role: "user", content: "进度？" }] }, new AbortController().signal)) events.push(event);
    expect(events).toEqual([tool, text("示例进度"), text("为 50%。"), done]);
  });

  it("正文可独立完成，非法链接不会阻断正文或成为可点击链接", async () => {
    const { wrapper, send, fetcher, turns } = setup();
    fetcher.mockResolvedValueOnce(reply(text("《原文》"), { ...done, links: [
      { title: "原文", url: "https://example.org" }, { title: "原文", url: "/posts/%2e%2e" },
      { title: "原文", url: "/admin/settings" }, { title: "原文", url: "/posts/video-note" },
    ] }));
    await send("这篇是什么？");
    expect(turns.value[0]?.text).toBe("《原文》");
    expect(turns.value[0]?.links).toEqual([{ title: "原文", url: "/posts/video-note" }]);
    wrapper.unmount();
  });

  it("撤回临时正文后可继续调用工具，仅保留最终回答及其历史", async () => {
    const { wrapper, send, fetcher, turns, body } = setup();
    fetcher.mockResolvedValueOnce(reply(
      { type: "thinking", kind: "summary", text: "查找资料" },
      text("临时回答"), { type: "text_reset" },
      { type: "tool", name: "read_post", status: "ok", count: 1 },
      text("最终"), text("回答"), done,
    )).mockResolvedValueOnce(reply(text("好的"), done));
    await send("问题");
    expect(turns.value[0]).toMatchObject({ text: "最终回答", thinking: { text: "查找资料" }, status: "answer" });
    await send("继续");
    expect(body(1).messages[1]).toEqual({ role: "assistant", content: "最终回答" });
    wrapper.unmount();
  });

  it.each([
    ["撤回后没有正文", [text("临时回答"), { type: "text_reset" }, done], "INVALID_RESPONSE"],
    ["无终态", [text("半句")], "INTERRUPTED"],
    ["思考时中断", [{ type: "thinking", kind: "process", text: "片段" }], "INTERRUPTED"],
    ["思考乱序", [text("开头"), { type: "thinking", kind: "summary", text: "片段" }], "INVALID_RESPONSE"],
    ["无效思考类型", [{ type: "thinking", kind: "private", text: "片段" }], "INVALID_RESPONSE"],
    ["空正文", [text(" "), done], "INVALID_RESPONSE"],
    ["乱序", [text("开头"), { type: "tool", name: "read_post", status: "error" }], "INVALID_RESPONSE"],
  ])("%s 不提交历史或遗留正文和链接", async (_, events, code) => {
    const { wrapper, send, fetcher, turns, body } = setup();
    fetcher.mockResolvedValueOnce(reply(...events)).mockResolvedValueOnce(reply(text("答案"), done));
    await send("失败问题");
    expect(turns.value[0]).toMatchObject({ question: "失败问题", text: "", failure: { code, requestId: "test-id" } });
    expect(turns.value[0]?.links).toBeUndefined();
    expect(turns.value[0]?.thinking).toBeUndefined();
    await send("新问题");
    expect(body(1)).toEqual({ messages: [{ role: "user", content: "新问题" }] });
    wrapper.unmount();
  });

  it("only sends the latest four completed pairs, bounded by code points, and the current article slug", async () => {
    const { wrapper, send, fetcher, body, slug } = setup();
    fetcher.mockImplementation(async () => reply(text("𠀋".repeat(4001)), done));
    await send(" ");
    await send("字".repeat(2001));
    for (let i = 0; i < 5; i++) await send(String(i));
    slug.value = "video-note";
    await send(" 总结这篇 ");
    expect(fetcher).toHaveBeenCalledTimes(6);
    expect(fetcher).toHaveBeenLastCalledWith("/api/chat", expect.objectContaining({ method: "POST", credentials: "same-origin" }));
    expect(body(0)).toEqual({ messages: [{ role: "user", content: "0" }] });
    expect(body(5)).toEqual({ pageSlug: "video-note", earlierBytes: 1 + 4001 * 4, messages: [
      ...[1, 2, 3, 4].flatMap(n => [{ role: "user", content: String(n) }, { role: "assistant", content: "𠀋".repeat(4000) }]),
      { role: "user", content: "总结这篇" },
    ] });
    wrapper.unmount();
  });

  it("stops immediately, ignores duplicate sends and late events after retry/reset/unmount", async () => {
    const { send, stop, reset, wrapper, fetcher, body, turns, busy } = setup();
    const late: ((res: Response) => void)[] = [];
    fetcher.mockImplementation(() => new Promise(resolve => late.push(resolve)));
    const old = send("第一条");
    await send("重复");
    expect(fetcher).toHaveBeenCalledTimes(1);
    stop();
    expect(fetcher.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    expect(turns.value[0]?.failure?.code).toBe("CANCELLED");
    const retry = send("第一条");
    expect(body(1)).toEqual(body(0));
    expect(turns.value).toHaveLength(1);
    reset();
    expect(fetcher.mock.calls[1]?.[1]?.signal?.aborted).toBe(true);
    const fresh = send("新会话");
    for (const resolve of late.slice(0, 2)) resolve(reply(text("旧回复"), done));
    await Promise.all([old, retry]);
    expect(busy.value).toBe(true);
    expect(turns.value).toMatchObject([{ question: "新会话", text: "" }]);
    late[2]!(reply(text("请提供标题。"), { type: "done", status: "conversation" }));
    await fresh;
    expect(turns.value[0]?.status).toBe("conversation");
    void send("离开");
    wrapper.unmount();
    expect(fetcher.mock.calls[3]?.[1]?.signal?.aborted).toBe(true);
    expect(turns.value).toEqual([]);
  });

  it("shows progress before completion and enforces a 90s deadline", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { send, fetcher, wrapper, turns, busy } = setup();
    const stream = new ReadableStream<Uint8Array>({ start(c) {
      c.enqueue(encoder.encode(lines({ type: "tool", name: "search_posts", count: 1, status: "ok" })));
    } });
    fetcher.mockResolvedValueOnce(new Response(stream, { headers }));
    void send("问题");
    await flushPromises();
    expect(turns.value[0]?.tools[0]?.name).toBe("search_posts");
    expect(busy.value).toBe(true);
    vi.advanceTimersByTime(90_000);
    expect(fetcher.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    expect(turns.value[0]?.failure?.code).toBe("TIMEOUT");
    expect(busy.value).toBe(false);
    wrapper.unmount();
  });
});
