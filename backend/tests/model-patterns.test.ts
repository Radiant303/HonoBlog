import { expect, test } from "bun:test";
import type { ChatEvent } from "../src/common/chat";
import { AnswerStream } from "../src/services/agents/answer";
import { modelFailure } from "../src/services/agents/pi";
import { resolveModel } from "../src/services/agents/provider";
import { isTransientFailure, parseRetryAfterMs } from "../src/services/agents/retry";
import { ThinkingStream } from "../src/services/agents/thinking";
import { fakeConfig } from "./chat-fixtures";

test("模型按名称开头判断用途，协议地址只移除末尾的指定路径", () => {
  for (const modelId of ["Text-Embedding-3", "EMBED-test", "whisper-v2", "gpt-image-1", "omni-moderation"]) {
    expect(() => resolveModel({ ...fakeConfig, modelId })).toThrow();
  }
  for (const modelId of ["my-embed-test", "embedding", "chat"]) {
    expect(resolveModel({ ...fakeConfig, modelId }).model.id).toBe(modelId);
  }
  for (const [protocol, suffix] of [
    ["openai", "/chat/completions"], ["anthropic", "/v1"], ["openai-responses", "/responses"],
  ] as const) {
    const baseUrl = "https://example.org/custom";
    expect(resolveModel({ ...fakeConfig, protocol, baseUrl: baseUrl + suffix }).model.baseUrl).toBe(baseUrl);
    const nestedUrl = baseUrl + suffix + "/nested";
    expect(resolveModel({ ...fakeConfig, protocol, baseUrl: nestedUrl }).model.baseUrl).toBe(nestedUrl);
  }
});

test("工具不可用提示需要同一行的工具名和否定语，超限提示限制间距", () => {
  for (const error of [
    "tools not available", "unsupported function_call", "does not support TOOLS", "不支持 function.call",
    "function!call unsupported", "functioncall 和 function call 不支持",
  ]) {
    expect(modelFailure(error).code).toBe("TOOLS_UNSUPPORTED");
  }
  expect(modelFailure("上下文窗口已满").code).toBe("CONTEXT_EXCEEDED");
  expect(modelFailure("上下文长度" + "字".repeat(10) + "超过").code).toBe("CONTEXT_EXCEEDED");
  for (const error of [
    "tools available", "tools\nnot available", "tools\u2028unsupported", "unsupported functioncall", "上下文窗口可用",
    "上下文长度" + "字".repeat(11) + "超过", "上下文\n已满",
  ]) expect(modelFailure(error).code).toBe("MODEL_UNAVAILABLE");
});

test("只识别有单词边界的连接异常和消息开头的三位状态码，显式状态码优先", () => {
  for (const error of [
    "APIConnectionTimeoutError", "network_error", "socket hang up", "ECONNRESET", "UND_ERR_SOCKET", "连接中断",
    "503", "HTTP 429", "OpenAI API error (503)", "HTTP\t503 service unavailable", "HTTP API error (503)",
  ]) expect(isTransientFailure(error)).toBe(true);
  for (const error of [
    "TimeoutErrorCode", "EPIPE_1", "MY_ECONNRESET", "UND_ERR_OTHER", "5030", "code 503", "503a",
    "HTTP 403: connection failed", "OpenAI API error (400): 连接失败",
  ]) expect(isTransientFailure(error)).toBe(false);
  expect(isTransientFailure({ message: "HTTP 500", statusCode: 401 })).toBe(false);
  expect(isTransientFailure({ message: 503 })).toBe(true);
});

test("Retry-After 的十进制秒数和 HTTP 日期分别处理", () => {
  expect(parseRetryAfterMs("0")).toBe(0);
  expect(parseRetryAfterMs("0.25")).toBe(250);
  expect(parseRetryAfterMs("2")).toBe(2000);
  for (const value of [undefined, "", "1e3", "0.5s", "Thu, 01 Jan 1970 00:00:00 GMT"]) {
    expect(parseRetryAfterMs(value)).toBe(0);
  }
});

test("正文丢弃完整和未闭合的私有块，保留标签名称相似的正文", () => {
  const answer = new AnswerStream("", new AbortController().signal, () => {}, () => {});
  expect(answer.finish("前<ThInK a='1'>行一\n行二</THINK >后<think>内容</think>")).toBe("前后");
  expect(answer.finish("正文<think data")).toBe("正文");
  expect(answer.finish("正文<think>尚未结束")).toBe("正文");
  expect(answer.finish("正文<think>私有</think x>仍然私有</think\n>公开")).toBe("正文公开");
  expect(answer.finish("正文<thinking>提示</thinking>")).toBe("正文<thinking>提示</thinking>");
  expect(() => answer.finish("正文</think>")).toThrow();
  expect(() => answer.finish("正文<thi<think>私有</think>nk>")).toThrow();
});

test("跨分块检测敏感字段，密钥前缀至少需要 6 个连续的允许字符", () => {
  function events(...chunks: string[]) {
    const output: ChatEvent[] = [];
    const receive = new ThinkingStream("openai", new AbortController().signal, event => output.push(event)).forAttempt();
    for (const reasoning of chunks) receive({ choices: [{ delta: { reasoning } }] });
    return output.map(event => event.type);
  }
  expect(events("SK-ab_", "1-2", "后续")).toEqual(["thinking", "thinking_reset"]);
  expect(events("sk-ab_1-")).toEqual(["thinking"]);
  expect(events("sk-ab_1.2")).toEqual(["thinking"]);
  expect(events("sk-x. sk-abc", "def")).toEqual(["thinking", "thinking_reset"]);
  for (const text of ["apiKey", "API KEY", "api-key", "api_key", "系统提示词", "thinkingSignature", "</think>"]) {
    expect(events(text)).toEqual([]);
  }
  expect(events("API  KEY", "正常内容")).toEqual(["thinking", "thinking"]);
});
