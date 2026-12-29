import { AppError } from "../common/common";
import type { AuthEnv } from "../common/auth";
import type { AppDatabase } from "../database/connection";
import { OAuthConfigRepository } from "../database/oauth";
import { hasLineBreakOrTab, isAsciiWordChar } from "../utils/text";
import { decrypt, encrypt, encryptionKey } from "./secrets";

export interface OAuthAuthConfig {
  clientId: string;
  clientSecret: string;
  callbackUrl: string;
  source: "database" | "environment";
}

export interface OAuthPublicStatus {
  configured: boolean;
  clientId: string | null;
  callbackUrl: string | null;
  hasClientSecret: boolean;
  source: "database" | "environment" | null;
}

interface OAuthServiceOptions {
  env?: AuthEnv;
  encryptionKey?: string;
  now?: () => Date;
}

function normalizeCallbackUrl(value: unknown): string {
  if (typeof value !== "string" || value.length > 2048) throw new AppError("INVALID_ARGUMENT", "GitHub 回调地址无效。", 400);
  let url: URL;
  try { url = new URL(value.trim()); } catch { throw new AppError("INVALID_ARGUMENT", "GitHub 回调地址无效。", 400); }
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || url.hash || url.search ||
      url.pathname !== "/api/auth/github/callback") {
    throw new AppError("INVALID_ARGUMENT", "GitHub 回调地址必须是 /api/auth/github/callback 的 HTTP(S) 地址。", 400);
  }
  return url.href;
}

function normalizeClientId(value: unknown): string {
  if (typeof value !== "string") throw new AppError("INVALID_ARGUMENT", "GitHub Client ID 必须是字符串。", 400);
  const clientId = value.trim();
  if (!clientId || clientId.length > 200 || !Array.from(clientId).every(char => isAsciiWordChar(char) || ".-".includes(char))) {
    throw new AppError("INVALID_ARGUMENT", "GitHub Client ID 格式无效。", 400);
  }
  return clientId;
}

function normalizeClientSecret(value: unknown): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 500 || hasLineBreakOrTab(value)) {
    throw new AppError("INVALID_ARGUMENT", "GitHub Client Secret 格式无效。", 400);
  }
  return value;
}

export class OAuthConfigService {
  private readonly repo: OAuthConfigRepository;
  constructor(private readonly database: AppDatabase, private readonly options: OAuthServiceOptions = {}) {
    this.repo = new OAuthConfigRepository(database);
  }

  private envConfig(): OAuthAuthConfig | null {
    const env = this.options.env;
    if (!env?.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET || !env.GITHUB_CALLBACK_URL) return null;
    try {
      return { clientId: normalizeClientId(env.GITHUB_CLIENT_ID), clientSecret: env.GITHUB_CLIENT_SECRET,
        callbackUrl: normalizeCallbackUrl(env.GITHUB_CALLBACK_URL), source: "environment" };
    } catch { return null; }
  }

  private decryptSecret(stored: { clientSecretEncrypted: string }): string {
    try { return decrypt(stored.clientSecretEncrypted, encryptionKey(this.options.encryptionKey)); }
    catch { throw new AppError("OAUTH_CONFIG_INVALID", "已保存的 GitHub 登录配置无法解密，请在后台重新保存。", 503); }
  }

  authConfig(): OAuthAuthConfig | null {
    const stored = this.repo.get();
    if (stored) {
      return { clientId: stored.clientId, callbackUrl: normalizeCallbackUrl(stored.callbackUrl),
        clientSecret: this.decryptSecret(stored), source: "database" };
    }
    return this.envConfig();
  }

  publicStatus(): OAuthPublicStatus {
    try {
      const config = this.authConfig();
      if (config) {
        return {
          configured: true,
          clientId: config.clientId,
          callbackUrl: config.callbackUrl,
          hasClientSecret: true,
          source: config.source,
        };
      }
    } catch {
      // 公开状态不暴露配置读取或密钥解密失败的细节。
    }
    return { configured: false, clientId: null, callbackUrl: null, hasClientSecret: false, source: null };
  }

  save(input: unknown): OAuthPublicStatus {
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new AppError("INVALID_ARGUMENT", "GitHub 登录配置格式无效。", 400);
    const raw = input as Record<string, unknown>;
    if (Object.keys(raw).some((key) => !["clientId", "clientSecret", "callbackUrl"].includes(key))) {
      throw new AppError("INVALID_ARGUMENT", "GitHub 登录配置包含未知字段。", 400);
    }
    const clientId = normalizeClientId(raw.clientId);
    const callbackUrl = normalizeCallbackUrl(raw.callbackUrl);
    const stored = this.repo.get();
    let secret: string;
    if (raw.clientSecret === undefined || raw.clientSecret === null || raw.clientSecret === "") {
      const existing = stored ? this.decryptSecret(stored) : this.envConfig()?.clientSecret;
      if (!existing) throw new AppError("INVALID_ARGUMENT", "请输入 GitHub Client Secret。", 400);
      secret = existing;
    } else {
      secret = normalizeClientSecret(raw.clientSecret);
    }
    const encrypted = encrypt(secret, encryptionKey(this.options.encryptionKey));
    const now = (this.options.now?.() ?? new Date()).toISOString();
    this.database.transaction(() => this.repo.save({ clientId, clientSecretEncrypted: encrypted, callbackUrl, updatedAt: now }));
    return this.publicStatus();
  }
}
