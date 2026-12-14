import type { StreamFn } from "@earendil-works/pi-agent-core";
import { ChatError, type ChatEvent, type ChatInput, type ChatMetrics, type ChatRecord } from "../../common/chat";
import { AppError } from "../../common/common";
import type { InferenceConfig } from "../../common/models";
import { prepareAgent } from "./pi";
import type { PostTools } from "./posts";
import type { Reference } from "./results";

interface ChatOptions {
  posts: PostTools;
  reference: Reference;
  loadModel: () => InferenceConfig | null;
  record: (entry: ChatRecord) => void;
  stream?: StreamFn;
  timeoutMs?: number;
}

export class ChatService {
  private readonly readers = new Map<string, number[]>();
  constructor(private options: ChatOptions) {}

  private admit(reader: string, now: number) {
    const since = now - 60_000;
    for (const [key, timestamps] of this.readers) {
      if (timestamps.at(-1)! <= since) this.readers.delete(key);
      else break;
    }
    const active = (this.readers.get(reader) ?? []).filter(time => time > since);
    if (active.length >= 10 || (!active.length && this.readers.size >= 10_000)) {
      throw new AppError("RATE_LIMITED", "提问过于频繁，请稍后再试。", 429, true);
    }
    this.readers.delete(reader);
    this.readers.set(reader, [...active, now]);
  }

  open(input: ChatInput, requestId: string, reader: string, client: AbortSignal) {
    const start = Date.now(), deadline = start + (this.options.timeoutMs ?? 75_000);
    this.admit(reader, start);
    const controller = new AbortController(), signal = controller.signal;
    const metrics: ChatMetrics = { models: [], tools: [] };
    let send: (event: ChatEvent) => void;
    let agent: ReturnType<typeof prepareAgent>, modelId: string;
    try {
      const config = this.options.loadModel();
      if (!config) throw new ChatError("MODEL_NOT_CONFIGURED");
      modelId = config.modelId;
      agent = prepareAgent({ ...this.options, config, input, metrics, signal, deadline,
        emit: event => { if (!signal.aborted) send(event); } });
    } catch (error) {
      throw error instanceof ChatError ? error : new ChatError("MODEL_UNAVAILABLE");
    }

    return async (emit: (event: ChatEvent) => void) => {
      send = emit;
      const cancel = () => controller.abort(new ChatError("CANCELLED"));
      const timer = setTimeout(() => controller.abort(new ChatError("TIMEOUT")), deadline - Date.now());
      const stop = Promise.withResolvers<never>();
      const onStop = () => stop.reject(signal.reason);
      signal.addEventListener("abort", onStop, { once: true });
      client.addEventListener("abort", cancel, { once: true });
      if (client.aborted) cancel();
      let status: ChatRecord["status"] = "error", errorCode: string | null = null;
      try {
        const reply = await Promise.race([agent(), stop.promise]);
        signal.throwIfAborted();
        if (Date.now() >= deadline) throw new ChatError("TIMEOUT");
        emit({ type: "sources", items: reply.items });
        emit({ type: "text", text: reply.text });
        emit({ type: "done", status: reply.status });
        status = reply.status;
      } catch (error) {
        const failure = error instanceof ChatError ? error : new ChatError("MODEL_UNAVAILABLE");
        errorCode = failure.code;
        if (client.aborted) status = "cancelled";
        else emit({ type: "error", code: failure.code, message: failure.message, retryable: failure.retryable });
      } finally {
        clearTimeout(timer);
        client.removeEventListener("abort", cancel);
        signal.removeEventListener("abort", onStop);
        controller.abort();
        try {
          this.options.record({ ...metrics, requestId, modelId, elapsedMs: Date.now() - start, status, errorCode });
        } catch {
          console.error(JSON.stringify({ requestId, code: "CHAT_METERING_FAILED" }));
        }
      }
    };
  }
}
