import type { StreamFn } from "@earendil-works/pi-agent-core";
import { ChatError, type ChatEvent, type ChatIdentity, type ChatInput, type ChatMetrics, type ChatRecord } from "../../common/chat";
import { AppError } from "../../common/common";
import type { InferenceConfig } from "../../common/models";
import type { ChatRepository } from "../../database/chat";
import { dayMs, siteMidnight } from "../../utils/site-time";
import { prepareAgent } from "./pi";
import type { PostTools } from "./posts";
import type { Reference } from "./results";

interface ChatOptions {
  posts: PostTools;
  reference: Reference;
  loadModel: () => InferenceConfig | null;
  usage: ChatRepository;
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

  open(input: ChatInput, requestId: string, identity: ChatIdentity, client: AbortSignal, newGuestIp?: string) {
    const start = Date.now(), deadline = start + (this.options.timeoutMs ?? 75_000);
    // 未带有效 Cookie 的首次请求额外按来源限流，日额度只按游客标识或账号计数。
    if (newGuestIp) this.admit(`ip:${newGuestIp}`, start);
    const guest = identity.userId === null;
    this.admit(guest ? identity.visitorKey : `user:${identity.userId}`, start);
    const controller = new AbortController(), signal = controller.signal;
    const metrics: ChatMetrics = { models: [], tools: [] };
    let send: (event: ChatEvent) => void;
    let agent: ReturnType<typeof prepareAgent>, model: Pick<InferenceConfig, "modelId" | "protocol">;
    try {
      const config = this.options.loadModel();
      if (!config) throw new ChatError("MODEL_NOT_CONFIGURED");
      model = { modelId: config.modelId, protocol: config.protocol };
      const { posts, reference, stream } = this.options;
      agent = prepareAgent({ posts, reference, stream, config, input, metrics, signal, deadline,
        emit: event => { if (!signal.aborted) send(event); } });
    } catch (error) {
      throw error instanceof ChatError ? error : new ChatError("MODEL_UNAVAILABLE");
    }

    const dayStart = siteMidnight(start), limit = guest ? 20 : 100;
    const reserved = this.options.usage.reserve(identity, requestId, model.modelId, model.protocol, new Date(start).toISOString(),
      new Date(dayStart).toISOString(), new Date(dayStart + dayMs).toISOString(), limit);
    if (!reserved) {
      throw new AppError("DAILY_QUOTA_EXCEEDED",
        `今日${guest ? "游客" : "账号"}提问已达 ${limit} 次，北京时间次日零点恢复。`, 429);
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
        emit({ type: "done", status: reply.status, links: reply.links.length ? reply.links : undefined });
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
          this.options.usage.finish({ ...metrics, requestId, elapsedMs: Date.now() - start, status, errorCode });
        } catch {
          console.error(JSON.stringify({ requestId, code: "CHAT_METERING_FAILED" }));
        }
      }
    };
  }
}
