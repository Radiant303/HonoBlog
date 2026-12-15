import { expect, test } from "bun:test";
import type { StreamFn } from "@earendil-works/pi-agent-core";
import type { ChatEvent } from "../src/common/chat";
import { streamPi } from "../src/services/agents/provider";
import { ThinkingStream } from "../src/services/agents/thinking";
import { ask, fixture, scripted } from "./chat-fixtures";

const headers = { "content-type": "text/event-stream" };
function chunk(delta: Record<string, string>, finish = false) {
  return "data: " + JSON.stringify({ id: "local", object: "chat.completion.chunk", model: "fixture", created: 1,
    choices: [{ index: 0, delta, finish_reason: finish ? "stop" : null }] }) + "\n\n";
}
function complete(content: string) {
  return chunk({ content }) + chunk({}, true) + "data: [DONE]\n\n";
}
function provider(reply: () => Response): StreamFn {
  const fetch = (async () => reply()) as unknown as typeof globalThis.fetch;
  return (model, context, opts) => streamPi(model, context, { ...opts, fetch });
}

test("compatible providers can answer a greeting without fabricated citations", async () => {
  const text = "你好呀，见到你很开心。";
  const json = JSON.stringify({ type: "conversation", text });
  let reply = "";
  const s = await fixture(provider(() => new Response(complete(reply), { headers })));
  try {
    for (reply of [text, json, "```json\n" + json + "\n```", "<think>discard me</think>\n" + json,
      JSON.stringify({ type: "conversation", content: text })]) {
      const r = await s.chat(ask("你好啊", "video-note"));
      expect(r.log).toMatchObject({ status: "conversation", model_calls: 1, tool_calls: 0 });
      expect(r.events).toEqual([{ type: "sources", items: [] }, { type: "text", text }, { type: "done", status: "conversation" }]);
    }
    reply = "未经校验的结论";
    const mixed = await s.chat(ask("你好啊，帮我总结这篇", "video-note"));
    expect(mixed.log).toMatchObject({ error_code: "INVALID_REPLY_FORMAT", model_calls: 2 });
    expect(mixed.raw).not.toContain(reply);
    for (reply of ["<think>unclosed", "你好，点击 https://bad.example", "引文[1]"]) {
      expect((await s.chat(ask("你好啊"))).text).toBeUndefined();
    }
  } finally { s.cleanup(); }
}, 15000);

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
    expect(events).toEqual([{ type: "sources", items: [] }, { type: "text", text: "你好呀。" }, { type: "done", status: "conversation" }]);
    expect(JSON.stringify(s.log(response.headers.get("x-request-id")!))).not.toMatch(/第一段|第二段|hidden/);
  } finally { await reader.cancel(); s.cleanup(); }
}, 10000);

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

test("a failed attempt is cleared before replay, without adding a retry message", async () => {
  let calls = 0;
  const success = scripted(() => ({ type: "conversation", text: "你好呀。" }));
  const s = await fixture(async (model, context, options) => {
    await options?.onProviderStreamEvent?.({ choices: [{ delta: { reasoning_content: calls ? "B" : "A" } }] }, model);
    if (!calls++) throw new Error("ConnectionError");
    return success.stream(model, context, options);
  });
  try {
    const r = await s.chat(ask("你好啊"));
    expect(r.events.map(e => e.type)).toEqual(["thinking", "thinking_reset", "thinking", "sources", "text", "done"]);
  } finally { s.cleanup(); }
});
