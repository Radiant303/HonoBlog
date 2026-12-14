import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { AppError } from "../common/common";
import type { InferenceConfig, ModelConfigInput, ModelListItem, ModelProtocol, PublicModelConfig, ReasoningLevel } from "../common/models";
import type { AppDatabase } from "../database/connection";
import { ModelRepository, type StoredModelConfig } from "../database/models";
import { AuthRepository } from "../database/auth";

export interface ModelServiceOptions { encryptionKey?: string; fetch?: typeof fetch; now?: () => Date; requestTimeoutMs?: number; }
const protocols = new Set<ModelProtocol>(["openai", "openai-responses", "anthropic", "gemini"]);
const reasoningLevels = new Set<ReasoningLevel>(["auto", "low", "medium", "high"]);

export function normalizeBaseUrl(value: unknown): string {
  if (typeof value !== "string" || value.length > 1000) throw new AppError("INVALID_BASE_URL", "请输入有效的 Base URL。", 400);
  let url: URL;
  try { url = new URL(value.trim()); } catch { throw new AppError("INVALID_BASE_URL", "请输入有效的 Base URL。", 400); }
  const local = url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !local) || url.username || url.password || url.search || url.hash) {
    throw new AppError("INVALID_BASE_URL", "Base URL 必须是不含账号、查询串或片段的 HTTPS 地址，本机可使用 HTTP。", 400);
  }
  url.pathname = url.pathname.replace(/\/+$/, "").replace(/\/models$/, "");
  return url.href.replace(/\/$/, "");
}
function encryptionKey(value: string | undefined): Buffer {
  if (!value) throw new AppError("MODEL_ENCRYPTION_NOT_CONFIGURED", "模型密钥加密尚未配置，请联系部署者。", 503);
  const key = /^[a-fA-F0-9]{64}$/.test(value) ? Buffer.from(value, "hex") : Buffer.from(value, "base64");
  if (key.length !== 32) throw new AppError("MODEL_ENCRYPTION_NOT_CONFIGURED", "模型加密主密钥必须为 32 字节。", 503);
  return key;
}
function encrypt(value: string, key: Buffer): string {
  const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}
function decrypt(value: string, key: Buffer): string {
  try {
    const [version, iv, tag, body] = value.split(".");
    if (version !== "v1" || !iv || !tag || !body) throw new Error();
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
  } catch { throw new AppError("MODEL_CONFIG_INVALID", "已保存的模型密钥无法解密，请重新配置。", 503); }
}
function inputProtocol(value: unknown): ModelProtocol {
  if (typeof value !== "string" || !protocols.has(value as ModelProtocol)) throw new AppError("INVALID_ARGUMENT", "API 协议无效。", 400);
  return value as ModelProtocol;
}
function apiKey(value: unknown): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || value.trim().length === 0 || value.length > 4096) throw new AppError("INVALID_ARGUMENT", "API Key 无效。", 400);
  return value.trim();
}

export class ModelConfigService {
  readonly repository: ModelRepository;
  private readonly request: typeof fetch;
  private readonly now: () => Date;
  private readonly audit: AuthRepository;
  constructor(private readonly database: AppDatabase, private readonly options: ModelServiceOptions = {}) {
    this.repository = new ModelRepository(database);
    this.request = options.fetch ?? globalThis.fetch;
    this.now = options.now ?? (() => new Date());
    this.audit = new AuthRepository(database);
  }
  get(): { config: PublicModelConfig | null } {
    const config = this.repository.get();
    return { config: config ? { protocol: config.protocol, baseUrl: config.baseUrl, modelId: config.modelId,
      reasoning: config.reasoning, contextLength: config.contextLength, hasApiKey: Boolean(config.apiKeyEncrypted) } : null };
  }
  forInference(): InferenceConfig | null {
    const saved = this.repository.get();
    if (!saved) return null;
    const { protocol, baseUrl, modelId, reasoning, contextLength, apiKeyEncrypted } = saved;
    return { protocol, baseUrl: normalizeBaseUrl(baseUrl), modelId, reasoning, contextLength,
      apiKey: decrypt(apiKeyEncrypted, encryptionKey(this.options.encryptionKey)) };
  }
  private credentials(input: ModelConfigInput, protocol: ModelProtocol, baseUrl: string): { key: string; encrypted: string } {
    const saved = this.repository.get(), supplied = apiKey(input.apiKey), key = encryptionKey(this.options.encryptionKey);
    if (supplied) return { key: supplied, encrypted: encrypt(supplied, key) };
    if (!saved || saved.protocol !== protocol || saved.baseUrl !== baseUrl) throw new AppError("API_KEY_REQUIRED", "协议或地址变化后请重新输入 API Key。", 400);
    return { key: decrypt(saved.apiKeyEncrypted, key), encrypted: saved.apiKeyEncrypted };
  }
  async list(input: ModelConfigInput): Promise<{ items: ModelListItem[] }> {
    const protocol = inputProtocol(input.protocol), baseUrl = normalizeBaseUrl(input.baseUrl);
    const { key } = this.credentials(input, protocol, baseUrl);
    const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), this.options.requestTimeoutMs ?? 15_000);
    try {
      const root = protocol === "openai-responses" ? baseUrl.replace(/\/responses$/, "") : baseUrl;
      const url = new URL(`${root}/models`), result = new Map<string, ModelListItem>(), seen = new Set<string>();
      for (let page = 0; page < 100; page++) {
        let response: Response;
        try {
          response = await this.request(url, { headers: protocol === "gemini" ? { "x-goog-api-key": key } :
            protocol === "anthropic" ? { "x-api-key": key, "anthropic-version": "2023-06-01" } : { authorization: `Bearer ${key}` },
            redirect: "error", cache: "no-store", signal: controller.signal });
        } catch (error) {
          if (controller.signal.aborted) throw new AppError("MODEL_LIST_TIMEOUT", "获取模型列表超过 15 秒，请重试。", 503, true);
          throw new AppError("MODEL_LIST_UNAVAILABLE", "无法连接模型服务，请检查地址和网络。", 503, true);
        }
        if (!response.ok) {
          const messages: Record<number, string> = { 401: "请检查 API Key。", 403: "当前密钥无权访问模型列表。", 404: "未找到模型列表，请检查协议和 Base URL。", 429: "模型服务请求过于频繁，请稍后重试。" };
          throw new AppError("MODEL_LIST_FAILED", messages[response.status] ?? `模型服务返回 HTTP ${response.status}。`, 503, true);
        }
        let data: Record<string, unknown>;
        try { data = await response.json() as Record<string, unknown>; }
        catch { throw new AppError("MODEL_LIST_INVALID", "模型服务未返回有效 JSON。", 503); }
        const rows = protocol === "gemini" ? data.models : data.data;
        if (!Array.isArray(rows)) throw new AppError("MODEL_LIST_INVALID", "模型列表格式与 API 协议不符。", 503);
        for (const row of rows) {
          if (!row || typeof row !== "object") continue;
          const record = row as Record<string, unknown>;
          if (protocol === "gemini" && Array.isArray(record.supportedGenerationMethods) && !record.supportedGenerationMethods.includes("generateContent")) continue;
          const rawId = protocol === "gemini" ? record.name : record.id;
          if (typeof rawId !== "string") continue;
          const id = (protocol === "gemini" ? rawId.replace(/^models\//, "") : rawId).trim();
          if (!id || id.length > 256) continue;
          const rawLimit = record.context_length ?? record.inputTokenLimit ?? record.max_input_tokens;
          const contextLength = typeof rawLimit === "number" && Number.isSafeInteger(rawLimit) && rawLimit > 0 ? rawLimit : null;
          result.set(id, { id, contextLength });
        }
        const next = protocol === "gemini" ? data.nextPageToken : protocol === "anthropic" && data.has_more === true ? data.last_id : null;
        if (!next) return { items: [...result.values()] };
        if (typeof next !== "string" || !next || seen.has(next)) throw new AppError("MODEL_LIST_INVALID", "模型列表分页无效或重复。", 503);
        seen.add(next);
        url.searchParams.set(protocol === "gemini" ? "pageToken" : "after_id", next);
      }
      throw new AppError("MODEL_LIST_INVALID", "模型列表分页过多，已停止获取。", 503);
    } finally { clearTimeout(timeout); }
  }
  save(input: ModelConfigInput, actorUserId: number): { config: PublicModelConfig } {
    const protocol = inputProtocol(input.protocol), baseUrl = normalizeBaseUrl(input.baseUrl);
    const { encrypted } = this.credentials(input, protocol, baseUrl);
    if (typeof input.modelId !== "string" || !input.modelId.trim() || input.modelId.trim().length > 256) throw new AppError("INVALID_ARGUMENT", "请选择一个有效模型。", 400);
    if (typeof input.reasoning !== "string" || !reasoningLevels.has(input.reasoning as ReasoningLevel)) throw new AppError("INVALID_ARGUMENT", "思考等级无效。", 400);
    if (!Number.isSafeInteger(input.contextLength) || (input.contextLength ?? 0) < 1) throw new AppError("INVALID_ARGUMENT", "上下文长度必须是正整数。", 400);
    const config: StoredModelConfig = { protocol, baseUrl, modelId: input.modelId.trim(), reasoning: input.reasoning as ReasoningLevel,
      contextLength: input.contextLength!, apiKeyEncrypted: encrypted };
    this.database.transaction(() => {
      this.repository.save(config, this.now().toISOString());
      this.audit.audit(actorUserId, "model.save", "model_config", this.now().toISOString(),
        { protocol, baseUrl, modelId: config.modelId, reasoning: config.reasoning, contextLength: config.contextLength });
    });
    return this.get() as { config: PublicModelConfig };
  }
}
