import { AppError } from "../common/common";
import type { InferenceConfig, ModelConfigInput, ModelListItem, ModelProtocol, PublicModelConfig, ReasoningLevel } from "../common/models";
import type { AppDatabase } from "../database/connection";
import { ModelRepository, type StoredModelConfig } from "../database/models";
import { AuthRepository } from "../database/auth";
import { removeSuffix } from "../utils/text";
import { decrypt, encrypt, encryptionKey } from "./secrets";

export interface ModelServiceOptions {
  /**
   * 加密 API Key 的主密钥，支持 64 位十六进制字符串，或解码后长度为 32 字节的 Base64 字符串。
   * 无内部默认值；生产入口从 MODEL_CONFIG_ENCRYPTION_KEY 传入，缺省时读写密钥会抛出配置异常。
   */
  encryptionKey?: string;
  /** 发起模型列表请求的 fetch 实现，默认使用 globalThis.fetch。 */
  fetch?: typeof fetch;
  /** 获取当前时间的函数，默认返回当前系统时间，测试可注入固定时间。 */
  now?: () => Date;
  /** 获取模型列表的总超时时间，默认 15,000 毫秒。超时后取消未完成的请求。 */
  requestTimeoutMs?: number;
}

const protocols = new Set<ModelProtocol>(["openai", "openai-responses", "anthropic", "gemini"]);
const pageTokenParameter: Record<ModelProtocol, string> = {
  openai: "after",
  "openai-responses": "after",
  anthropic: "after_id",
  gemini: "pageToken",
};
const reasoningLevels = new Set<ReasoningLevel>(["auto", "low", "medium", "high"]);
const defaultContextLength = 131_072;
const defaultMaxOutputTokens = 32_768;
const defaultRequestTimeoutMs = 15_000;
type ModelConfigRequestInput = ModelConfigInput | Record<string, unknown>;

/**
 * 规范化模型服务地址。
 * @param value 待校验的基础地址，允许字符串。
 * @returns 去除末尾斜杠和 models 后缀后的 HTTPS 地址，本机地址允许 HTTP。
 * @throws {AppError} 地址格式、协议或组成字段不符合要求时抛出 INVALID_BASE_URL。
 */
export function normalizeBaseUrl(value: unknown): string {
  if (typeof value !== "string" || value.length > 1000) {
    throw new AppError("INVALID_BASE_URL", "请输入有效的 Base URL。", 400);
  }
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new AppError("INVALID_BASE_URL", "请输入有效的 Base URL。", 400);
  }
  const isLocalHttp = url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  const hasCredentials = url.username !== "" || url.password !== "";
  if ((url.protocol !== "https:" && !isLocalHttp) || hasCredentials || url.search !== "" || url.hash !== "") {
    throw new AppError("INVALID_BASE_URL", "Base URL 必须是不含账号、查询串或片段的 HTTPS 地址，本机可使用 HTTP。", 400);
  }
  let path = url.pathname;
  while (path.endsWith("/")) path = path.slice(0, -1);
  url.pathname = removeSuffix(path, "/models");
  return removeSuffix(url.href, "/");
}

function parseModelProtocol(value: unknown): ModelProtocol {
  if (typeof value !== "string" || !protocols.has(value as ModelProtocol)) {
    throw new AppError("INVALID_ARGUMENT", "API 协议无效。", 400);
  }
  return value as ModelProtocol;
}

function parseApiKey(value: unknown): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || value.trim().length === 0 || value.length > 4096) {
    throw new AppError("INVALID_ARGUMENT", "API Key 无效。", 400);
  }
  return value.trim();
}

function requestHeaders(protocol: ModelProtocol, apiKey: string): Record<string, string> {
  if (protocol === "gemini") return { "x-goog-api-key": apiKey };
  if (protocol === "anthropic") return { "x-api-key": apiKey, "anthropic-version": "2023-06-01" };
  return { authorization: `Bearer ${apiKey}` };
}

function parseModelItem(protocol: ModelProtocol, row: unknown): ModelListItem | null {
  if (!row || typeof row !== "object") return null;
  const record = row as Record<string, unknown>;
  if (protocol === "gemini" && Array.isArray(record.supportedGenerationMethods) && !record.supportedGenerationMethods.includes("generateContent")) {
    return null;
  }
  const rawId = protocol === "gemini" ? record.name : record.id;
  if (typeof rawId !== "string") return null;
  const hasModelPrefix = protocol === "gemini" && rawId.startsWith("models/");
  const id = (hasModelPrefix ? rawId.slice("models/".length) : rawId).trim();
  if (id.length === 0 || id.length > 256) return null;
  const rawLimit = record.context_length ?? record.inputTokenLimit ?? record.max_input_tokens;
  const contextLength = typeof rawLimit === "number" && Number.isSafeInteger(rawLimit) && rawLimit > 0 ? rawLimit : null;
  return { id, contextLength };
}

function nextPageToken(protocol: ModelProtocol, data: Record<string, unknown>): string | null {
  let token: unknown;
  if (protocol === "gemini") {
    token = data.nextPageToken;
  } else if (data.has_more === true) {
    token = data.last_id;
  }
  if (token === undefined || token === null || token === "") return null;
  if (typeof token !== "string") {
    throw new AppError("MODEL_LIST_INVALID", "模型列表分页无效或重复。", 503);
  }
  return token;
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

  /**
   * 读取公开模型配置，不暴露密钥密文或明文。
   * @returns 公开配置对象；尚未保存时 config 为 null。
   * @throws {Error} 数据库读取失败时抛出。
   */
  get(): { config: PublicModelConfig | null } {
    const config = this.repository.get();
    return {
      config: config
        ? {
            protocol: config.protocol,
            baseUrl: config.baseUrl,
            modelId: config.modelId,
            reasoning: config.reasoning,
            contextLength: config.contextLength,
            maxOutputTokens: config.maxOutputTokens,
            hasApiKey: Boolean(config.apiKeyEncrypted),
          }
        : null,
    };
  }

  /**
   * 读取推理所需的完整配置并解密 API Key。
   * @returns 推理配置；尚未保存配置时返回 null。
   * @throws {AppError} 加密密钥未配置、地址已失效或密钥无法解密时抛出。
   */
  forInference(): InferenceConfig | null {
    const saved = this.repository.get();
    if (!saved) return null;
    const { protocol, baseUrl, modelId, reasoning, contextLength, maxOutputTokens, apiKeyEncrypted } = saved;
    return {
      protocol,
      baseUrl: normalizeBaseUrl(baseUrl),
      modelId,
      reasoning,
      contextLength,
      maxOutputTokens,
      apiKey: decrypt(apiKeyEncrypted, encryptionKey(this.options.encryptionKey)),
    };
  }

  private credentials(input: ModelConfigRequestInput, protocol: ModelProtocol, baseUrl: string): { key: string; encrypted: string } {
    const saved = this.repository.get();
    const supplied = parseApiKey(input.apiKey);
    const key = encryptionKey(this.options.encryptionKey);
    if (supplied) return { key: supplied, encrypted: encrypt(supplied, key) };
    if (!saved || saved.protocol !== protocol || saved.baseUrl !== baseUrl) {
      throw new AppError("API_KEY_REQUIRED", "协议或地址变化后请重新输入 API Key。", 400);
    }
    return { key: decrypt(saved.apiKeyEncrypted, key), encrypted: saved.apiKeyEncrypted };
  }

  /**
   * 按协议分页获取上游模型列表，并按模型标识去重。
   * @param input 连接参数，只需要 protocol、baseUrl 和按需提供的 apiKey。
   * @returns 去重后的模型列表及其上下文长度。
   * @throws {AppError} 参数或密钥无效、请求超时、网络失败、上游拒绝或分页数据无效时抛出。
   */
  async list(input: ModelConfigRequestInput): Promise<{ items: ModelListItem[] }> {
    const protocol = parseModelProtocol(input.protocol);
    const baseUrl = normalizeBaseUrl(input.baseUrl);
    const { key } = this.credentials(input, protocol, baseUrl);
    const timeoutMs = this.options.requestTimeoutMs ?? defaultRequestTimeoutMs;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    const itemsById = new Map<string, ModelListItem>();
    const seenTokens = new Set<string>();

    try {
      const root = protocol === "openai-responses" ? removeSuffix(baseUrl, "/responses") : baseUrl;
      const url = new URL(`${root}/models`);
      for (let page = 0; page < 100; page++) {
        let response: Response;
        try {
          response = await this.request(url, {
            headers: requestHeaders(protocol, key),
            redirect: "error",
            cache: "no-store",
            signal: controller.signal,
          });
        } catch {
          if (controller.signal.aborted) throw new AppError("MODEL_LIST_TIMEOUT", "获取模型列表超过 15 秒，请重试。", 503, true);
          throw new AppError("MODEL_LIST_UNAVAILABLE", "无法连接模型服务，请检查地址和网络。", 503, true);
        }
        if (!response.ok) {
          const messages: Record<number, string> = {
            401: "请检查 API Key。",
            403: "当前密钥无权访问模型列表。",
            404: "未找到模型列表，请检查协议和 Base URL。",
            429: "模型服务请求过于频繁，请稍后重试。",
          };
          throw new AppError("MODEL_LIST_FAILED", messages[response.status] ?? `模型服务返回 HTTP ${response.status}。`, 503, true);
        }

        let data: Record<string, unknown>;
        try {
          data = await response.json() as Record<string, unknown>;
        } catch {
          throw new AppError("MODEL_LIST_INVALID", "模型服务未返回有效 JSON。", 503);
        }
        const rows = protocol === "gemini" ? data.models : data.data;
        if (!Array.isArray(rows)) throw new AppError("MODEL_LIST_INVALID", "模型列表格式与 API 协议不符。", 503);
        for (const row of rows) {
          const item = parseModelItem(protocol, row);
          if (item) itemsById.set(item.id, item);
        }

        const next = nextPageToken(protocol, data);
        if (next === null) return { items: [...itemsById.values()] };
        if (seenTokens.has(next)) {
          throw new AppError("MODEL_LIST_INVALID", "模型列表分页无效或重复。", 503);
        }
        seenTokens.add(next);
        url.searchParams.set(pageTokenParameter[protocol], next);
      }
      throw new AppError("MODEL_LIST_INVALID", "模型列表分页过多，已停止获取。", 503);
    } finally {
      clearTimeout(timeout);
    }
  }

  /**
   * 校验并加密保存模型配置，同时写入审计日志。
   * @param input 完整模型配置，包含协议、地址、模型、思考等级和长度限制。
   * @param actorUserId 执行保存的管理员用户编号。
   * @returns 保存后的公开配置。
   * @throws {AppError} 参数无效、缺少可用密钥或加密密钥未配置时抛出。
   */
  save(input: ModelConfigRequestInput, actorUserId: number): { config: PublicModelConfig } {
    const protocol = parseModelProtocol(input.protocol);
    const baseUrl = normalizeBaseUrl(input.baseUrl);
    const { encrypted } = this.credentials(input, protocol, baseUrl);
    const modelId = input.modelId;
    const reasoning = input.reasoning;
    if (typeof modelId !== "string" || modelId.trim().length === 0 || modelId.trim().length > 256) {
      throw new AppError("INVALID_ARGUMENT", "请选择一个有效模型。", 400);
    }
    if (typeof reasoning !== "string" || !reasoningLevels.has(reasoning as ReasoningLevel)) {
      throw new AppError("INVALID_ARGUMENT", "思考等级无效。", 400);
    }
    const contextLength = input.contextLength === undefined ? defaultContextLength : input.contextLength;
    if (typeof contextLength !== "number" || !Number.isSafeInteger(contextLength) || contextLength < 1) {
      throw new AppError("INVALID_ARGUMENT", "上下文长度必须是正整数。", 400);
    }
    const maxOutputTokens = input.maxOutputTokens === undefined ? defaultMaxOutputTokens : input.maxOutputTokens;
    if (typeof maxOutputTokens !== "number" || !Number.isSafeInteger(maxOutputTokens) || maxOutputTokens < 1) {
      throw new AppError("INVALID_ARGUMENT", "最大输出长度必须是正整数。", 400);
    }
    const config: StoredModelConfig = {
      protocol,
      baseUrl,
      modelId: modelId.trim(),
      reasoning: reasoning as ReasoningLevel,
      contextLength,
      maxOutputTokens,
      apiKeyEncrypted: encrypted,
    };
    this.database.transaction(() => {
      const now = this.now().toISOString();
      this.repository.save(config, now);
      this.audit.audit(actorUserId, "model.save", "model_config", now);
    });
    return this.get() as { config: PublicModelConfig };
  }
}
