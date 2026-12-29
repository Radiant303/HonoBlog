import { expect, test } from "bun:test";
import type { StreamFn } from "@earendil-works/pi-agent-core";
import type { ChatEvent } from "../src/common/chat";
import { streamPi } from "../src/services/agents/provider";
import { ThinkingStream } from "../src/services/agents/thinking";
import { ask, fixture, scripted } from "./chat-fixtures";

const headers = { "content-type": "text/event-stream" };
function chunk(delta: Record<string, unknown>, finish: "stop" | "tool_calls" | null = null) {
  return "data: " + JSON.stringify({ id: "local", object: "chat.completion.chunk", model: "fixture", created: 1,
    choices: [{ index: 0, delta, finish_reason: finish }] }) + "\n\n";
}
function complete(content: string) {
  return chunk({ content }) + chunk({}, "stop") + "data: [DONE]\n\n";
}
function provider(reply: () => Response): StreamFn {
  const fetch = (async () => reply()) as unknown as typeof globalThis.fetch;
  return (model, context, opts) => streamPi(model, context, { ...opts, fetch });
}

test("ordinary replies need no JSON wrapper or format repair, and hidden blocks stay private", async () => {
  let reply = "";
  const s = await fixture(provider(() => new Response(complete(reply), { headers })));
  try {
    for (const text of ["你好呀。", "我可以帮你找文章。", "示例参数为 [1, 2]，进度 50%。"]) {
      reply = "<think>discard me</think>\n" + text;
      const r = await s.chat(ask("你能干嘛", "video-note"));
      expect(r.log).toMatchObject({ status: "conversation", model_calls: 1, tool_calls: 0 });
      expect(r.events).toEqual([{ type: "text", text }, { type: "done", status: "conversation" }]);
    }
    for (reply of ["<think>unclosed", "test-credential-only", " "]) {
      const r = await s.chat(ask("你好啊"));
      expect(r.events).toEqual([{ type: "error", code: "MODEL_UNAVAILABLE", message: expect.any(String), retryable: true }]);
      expect(r.log.model_calls).toBe(1);
    }
  } finally { s.cleanup(); }
}, 15000);

test("ReAct: provider summaries and a real tool call precede only the final natural answer", async () => {
  let calls = 0;
  const first = chunk({ reasoning_summary: "定位当前文章" }) + chunk({ content: "调用前的过渡文字" })
    + chunk({ tool_calls: [{ index: 0, id: "read1", type: "function", function: {
      name: "read_post", arguments: JSON.stringify({ slug: "video-note" }),
    } }] }) + chunk({}, "tool_calls") + "data: [DONE]\n\n";
  const last = chunk({ reasoning_summary: "标题已找到" }) + chunk({ content: "文章标题是" }) + complete("《视频笔记》。");
  const s = await fixture(provider(() => new Response(calls++ ? last : first, { headers })));
  try {
    const r = await s.chat(ask("这篇文章标题是什么", "video-note"));
    expect(r.events).toEqual([
      { type: "thinking", kind: "summary", text: "定位当前文章" },
      { type: "tool", name: "read_post", status: "ok", count: 1 },
      { type: "thinking", kind: "summary", text: "\n\n标题已找到" },
      { type: "text", text: "文章标题是《视频笔记》。" },
      { type: "done", status: "answer", links: [{ title: "视频笔记", url: "/posts/video-note" }] },
    ]);
    expect(calls).toBe(2);
  } finally { s.cleanup(); }
});

test("provider deltas arrive before the final answer exists and never enter the usage log", async () => {
  const encoder = new TextEncoder(), decoder = new TextDecoder();
  let transport!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start(c) { transport = c; } });
  const s = await fixture(provider(() => new Response(body, { headers })));
  const response = await s.request(ask("你好啊"));
  const reader = response.body!.getReader();
  try {
    for (const text of ["第一段", "第二段"]) {
      transport.enqueue(encoder.encode(chunk({ reasoning_content: text, reasoning_opaque: "hidden" })));
      expect(JSON.parse(decoder.decode((await reader.read()).value))).toEqual({ type: "thinking", kind: "process", text });
    }
    transport.enqueue(encoder.encode(complete("你好呀。")));
    transport.close();
    const events: ChatEvent[] = [];
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      events.push(JSON.parse(decoder.decode(next.value)));
    }
    expect(events).toEqual([{ type: "text", text: "你好呀。" }, { type: "done", status: "conversation" }]);
    const usageLog = JSON.stringify(s.log(response.headers.get("x-request-id")!));
    for (const text of ["第一段", "第二段", "hidden"]) expect(usageLog).not.toContain(text);
  } finally { await reader.cancel(); s.cleanup(); }
}, 10000);

test("正文分段抵达浏览器，不等待下一段或结束信号，跨片段隐藏标签不外发", async () => {
  let upstream!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start(c) { upstream = c; } });
  const s = await fixture(provider(() => new Response(body, { headers })));
  const response = await s.request(ask("介绍一下"));
  const reader = response.body!.getReader();
  const next = async () => JSON.parse(new TextDecoder().decode((await reader.read()).value));
  const push = (content: string) => upstream.enqueue(new TextEncoder().encode(chunk({ content })));
  try {
    push("  先说**第一点<thi");
    expect(await next()).toEqual({ type: "text", text: "先说**第一点" });
    push("nk>hidden");
    push("</think>**。\n\n");
    expect(await next()).toEqual({ type: "text", text: "**。" });
    push("再说第二点。");
    expect(await next()).toEqual({ type: "text", text: "\n\n再说第二点。" });
    upstream.enqueue(new TextEncoder().encode(complete("  ")));
    upstream.close();
    expect(await next()).toEqual({ type: "done", status: "conversation" });
    expect((await reader.read()).done).toBe(true);
    const usageLog = JSON.stringify(s.log(response.headers.get("x-request-id")!));
    for (const text of ["第一点", "第二点", "hidden"]) expect(usageLog).not.toContain(text);
  } finally { await reader.cancel(); s.cleanup(); }
}, 5000);

test("工具调用前的过渡文字可撤回，查阅后的正文先流出，链接在完成时附上", async () => {
  let calls = 0;
  const tool = chunk({ tool_calls: [{ index: 0, id: "read1", type: "function", function: {
    name: "read_post", arguments: JSON.stringify({ slug: "video-note" }),
  } }] }) + chunk({}, "tool_calls") + "data: [DONE]\n\n";
  let upstream!: ReadableStreamDefaultController<Uint8Array>;
  const s = await fixture(provider(() => new Response(new ReadableStream<Uint8Array>({ start(c) {
    upstream = c;
    c.enqueue(new TextEncoder().encode(chunk({ content: calls++ ? "标题是" : "查一下" })));
  } }), { headers })));
  const response = await s.request(ask("标题是什么", "video-note"));
  const reader = response.body!.getReader();
  const next = async () => JSON.parse(new TextDecoder().decode((await reader.read()).value));
  try {
    expect(await next()).toEqual({ type: "text", text: "查一下" });
    upstream.enqueue(new TextEncoder().encode(tool));
    upstream.close();
    expect(await next()).toEqual({ type: "text_reset" });
    expect(await next()).toMatchObject({ type: "tool", name: "read_post", status: "ok" });
    expect(await next()).toEqual({ type: "text", text: "标题是" });
    upstream.enqueue(new TextEncoder().encode(complete("《视频笔记》。")));
    upstream.close();
    expect(await next()).toEqual({ type: "text", text: "《视频笔记》。" });
    expect(await next()).toEqual({ type: "done", status: "answer", links: [{ title: "视频笔记", url: "/posts/video-note" }] });
  } finally { await reader.cancel(); s.cleanup(); }
}, 5000);

test("上游在输出半句后断线，静默重试只保留完整的新回答", async () => {
  let calls = 0;
  let upstream!: ReadableStreamDefaultController<Uint8Array>;
  const s = await fixture(provider(() => calls++ ? new Response(complete("新回答。"), { headers }) :
    new Response(new ReadableStream<Uint8Array>({ start(c) {
      upstream = c;
      c.enqueue(new TextEncoder().encode(chunk({ content: "半句" })));
    } }), { headers })));
  const reader = (await s.request(ask("你好"))).body!.getReader();
  const next = async () => JSON.parse(new TextDecoder().decode((await reader.read()).value));
  try {
    expect(await next()).toEqual({ type: "text", text: "半句" });
    upstream.error(new Error("ConnectionError"));
    expect(await next()).toEqual({ type: "text_reset" });
    expect(await next()).toEqual({ type: "text", text: "新回答。" });
    expect(await next()).toEqual({ type: "done", status: "conversation" });
    expect(calls).toBe(2);
  } finally { await reader.cancel(); s.cleanup(); }
}, 5000);

test("跨片段的模型密钥不会随增量正文泄露", async () => {
  let upstream!: ReadableStreamDefaultController<Uint8Array>;
  const s = await fixture(provider(() => new Response(new ReadableStream<Uint8Array>({ start(c) {
    upstream = c;
    c.enqueue(new TextEncoder().encode(chunk({ content: "普通文字 test-cred" })));
  } }), { headers })));
  const reader = (await s.request(ask("你好"))).body!.getReader();
  try {
    expect(JSON.parse(new TextDecoder().decode((await reader.read()).value))).toEqual({ type: "text", text: "普通文字" });
    upstream.enqueue(new TextEncoder().encode(complete("ential-only")));
    upstream.close();
    expect(JSON.parse(new TextDecoder().decode((await reader.read()).value))).toMatchObject({ type: "error", code: "MODEL_UNAVAILABLE" });
    expect((await reader.read()).done).toBe(true);
  } finally { await reader.cancel(); s.cleanup(); }
}, 5000);

test("summary channels are distinct, redactions, signatures, ordinary answer text and tools are excluded", () => {
  const events: ChatEvent[] = [];
  const abort = new AbortController();
  const responses = new ThinkingStream("openai-responses", abort.signal, event => events.push(event)).forAttempt();
  responses({ type: "response.reasoning_summary_text.delta", delta: "摘要一" });
  responses({ type: "response.output_text.delta", delta: "hidden" });
  const gemini = new ThinkingStream("gemini", abort.signal, event => events.push(event)).forAttempt();
  gemini({ candidates: [{ content: { parts: [{ thought: true, text: "摘要二", thoughtSignature: "hidden" }, { text: "hidden" }] } }] });
  const anthropic = new ThinkingStream("anthropic", abort.signal, event => events.push(event)).forAttempt();
  anthropic({ type: "content_block_delta", delta: { type: "thinking_delta", thinking: "片段一" } });
  anthropic({ type: "content_block_delta", delta: { type: "signature_delta", signature: "hidden" } });
  anthropic({ type: "content_block_delta", delta: { type: "thinking_delta", redacted: true, thinking: "hidden" } });
  abort.abort();
  responses({ type: "response.reasoning_summary_text.delta", delta: "late" });
  expect(events).toEqual([{ type: "thinking", kind: "summary", text: "摘要一" },
    { type: "thinking", kind: "summary", text: "摘要二" }, { type: "thinking", kind: "process", text: "片段一" }]);
});

test("a provider summary remains visible after a plain reply and a blank delta", async () => {
  const text = "我可以帮你查找本站的公开文章。";
  const s = await fixture(provider(() => new Response(
    chunk({ reasoning_summary: "摘要片段" }) + chunk({ reasoning_content: "\n" }) + complete(text), { headers })));
  try {
    const r = await s.chat(ask("你能干嘛"));
    expect(r.events).toEqual([
      { type: "thinking", kind: "summary", text: "摘要片段" },
      { type: "text", text }, { type: "done", status: "conversation" },
    ]);
    expect(r.log.model_calls).toBe(1);
  } finally { s.cleanup(); }
});

test("a second model turn with a shared prefix appends a distinct section", () => {
  const events: ChatEvent[] = [];
  const thinking = new ThinkingStream("openai", new AbortController().signal, event => events.push(event));
  thinking.forAttempt()({ choices: [{ delta: { reasoning_summary: "第一段摘要" } }] });
  const next = thinking.forAttempt();
  for (const text of ["第", "二段摘要"]) next({ choices: [{ delta: { reasoning_summary: text } }] });
  expect(events).toEqual([
    { type: "thinking", kind: "summary", text: "第一段摘要" },
    { type: "thinking", kind: "summary", text: "\n\n第二段摘要" },
  ]);
});

test("a silent retry with no new text retains the visible summary", async () => {
  let calls = 0;
  const success = scripted(() => "你好呀。");
  const s = await fixture(async (model, context, options) => {
    if (!calls++) {
      await options?.onProviderStreamEvent?.({ choices: [{ delta: { reasoning_summary: "摘要片段" } }] }, model);
      throw new Error("ConnectionError");
    }
    return success.stream(model, context, options);
  });
  try {
    const r = await s.chat(ask("你好啊"));
    expect(r.events.map(e => e.type)).toEqual(["thinking", "text", "done"]);
  } finally { s.cleanup(); }
});

test("a replay split into smaller chunks is shown once, and a change of kind starts a new section", () => {
  const events: ChatEvent[] = [];
  const thinking = new ThinkingStream("openai", new AbortController().signal, event => events.push(event));
  thinking.forAttempt()({ choices: [{ delta: { reasoning_summary: "摘要 123" } }] });
  const next = thinking.forAttempt();
  for (const text of ["摘要", " ", "12", "3"]) next({ choices: [{ delta: { reasoning_summary: text } }] });
  next({ choices: [{ delta: { reasoning_content: "新片段" } }] });
  next({ choices: [{ delta: { reasoning_summary: "新摘要" } }] });
  expect(events).toEqual([
    { type: "thinking", kind: "summary", text: "摘要 123" },
    { type: "thinking", kind: "process", text: "\n\n新片段" },
    { type: "thinking", kind: "summary", text: "\n\n新摘要" },
  ]);
});

test("a retry continuing a partial summary resumes at the first new character", () => {
  const events: ChatEvent[] = [];
  const thinking = new ThinkingStream("openai-responses", new AbortController().signal, event => events.push(event));
  const type = "response.reasoning_summary_text.delta";
  thinking.forAttempt()({ type, delta: "摘要片" });
  const next = thinking.forAttempt();
  next({ type, delta: "摘" });
  next({ type, delta: "要片段" });
  next({ type, delta: "一" });
  expect(events).toEqual([
    { type: "thinking", kind: "summary", text: "摘要片" },
    { type: "thinking", kind: "summary", text: "段" },
    { type: "thinking", kind: "summary", text: "一" },
  ]);
});

test("a blocked fragment always removes prior text, including across attempts", () => {
  const events: ChatEvent[] = [];
  const thinking = new ThinkingStream("openai", new AbortController().signal, event => events.push(event));
  thinking.forAttempt()({ choices: [{ delta: { reasoning_summary: "摘要片段" } }] });
  const next = thinking.forAttempt();
  next({ choices: [{ delta: { reasoning_summary: "api_key" } }] });
  next({ choices: [{ delta: { reasoning_summary: "blocked" } }] });
  expect(events.map(e => e.type)).toEqual(["thinking", "thinking_reset"]);
});

test("a silent retry appends the next section without adding a retry message", async () => {
  let calls = 0;
  const success = scripted(() => "你好呀。");
  const s = await fixture(async (model, context, options) => {
    await options?.onProviderStreamEvent?.({ choices: [{ delta: { reasoning_content: calls ? "B" : "A" } }] }, model);
    if (!calls++) throw new Error("ConnectionError");
    return success.stream(model, context, options);
  });
  try {
    const r = await s.chat(ask("你好啊"));
    expect(r.events.map(e => e.type)).toEqual(["thinking", "thinking", "text", "done"]);
    expect(r.events.slice(0, 2)).toEqual([
      { type: "thinking", kind: "process", text: "A" },
      { type: "thinking", kind: "process", text: "\n\nB" },
    ]);
  } finally { s.cleanup(); }
});
