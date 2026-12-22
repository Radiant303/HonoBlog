import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { AppError } from "../common/common";
import { OAUTH_BROWSER_COOKIE, SESSION_COOKIE, type AuthEnv, type AuthUser, type GithubProfile } from "../common/auth";
import type { AppDatabase } from "../database/connection";
import { mergeLikes } from "../database/comments";
import { AuthRepository, type OAuthStateRecord } from "../database/auth";
import { OAuthConfigService, type OAuthPublicStatus } from "./oauth";

export interface AuthServiceOptions {
  /** 认证环境配置，包含会话密钥和 GitHub OAuth 配置，必填。 */
  env: AuthEnv;
  /** OAuth 请求使用的 fetch 实现，默认使用 globalThis.fetch。 */
  fetch?: typeof fetch;
  /** 获取当前时间的函数，默认返回当前系统时间。 */
  now?: () => Date;
  /** 会话有效天数，默认 7 天。 */
  sessionDays?: number;
  /** 会话 Cookie 是否附加 Secure 属性，默认 true。 */
  cookieSecure?: boolean;
}
interface TokenResponse { access_token?: unknown; }

function cookies(header: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  for (const part of header?.split(";") ?? []) {
    const separator = part.indexOf("=");
    if (separator < 1) continue;
    try { result[part.slice(0, separator).trim()] = decodeURIComponent(part.slice(separator + 1).trim()); }
    catch { /* 忽略格式错误的 Cookie，继续解析其余字段。 */ }
  }
  return result;
}
function randomToken(): string { return randomBytes(32).toString("base64url"); }
function cookie(name: string, value: string, secure: boolean, maxAge: number): string {
  return `${name}=${encodeURIComponent(value)}; HttpOnly; ${secure ? "Secure; " : ""}SameSite=Lax; Path=/; Max-Age=${maxAge}`;
}
function safeReturnTo(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/admin";
  if (value.length > 2048 || /[\r\n\t]/.test(value)) return "/admin";
  const target = new URL(value, 'https://site.invalid');
  if (/^\/admin(?:\/|$)/.test(target.pathname)) return target.pathname + target.search + target.hash;
  if (/^\/(?:friends|about|posts\/[^/]+)$/.test(target.pathname)) return target.pathname + '#comments';
  return '/admin';
}
function optionalUrl(value: unknown, fallback: string | null): string | null {
  if (typeof value !== "string" || value.trim() === "") return fallback;
  try { const parsed = new URL(value); if (parsed.protocol === "https:" && parsed.hostname === "github.com" || parsed.protocol === "https:" && parsed.hostname === "avatars.githubusercontent.com") return parsed.href.slice(0, 500); } catch { /* 可选资料地址解析失败时使用回退值。 */ }
  return fallback;
}

export class AuthService {
  readonly repository: AuthRepository;
  private readonly request: typeof fetch;
  private readonly now: () => Date;
  private readonly sessionDays: number;
  private readonly cookieSecure: boolean;
  private attempts: { count: number; resetAt: number } = { count: 0, resetAt: 0 };
  private readonly oauth: OAuthConfigService;
  constructor(private readonly database: AppDatabase, private readonly options: AuthServiceOptions) {
    this.repository = new AuthRepository(database);
    this.request = options.fetch ?? globalThis.fetch;
    this.now = options.now ?? (() => new Date());
    this.sessionDays = options.sessionDays ?? 7;
    this.cookieSecure = options.cookieSecure ?? true;
    this.oauth = new OAuthConfigService(database, { env: options.env, encryptionKey: options.env.MODEL_CONFIG_ENCRYPTION_KEY, now: this.now });
    // 部署完成后配置文件会清空口令。只保存绑定本站密钥的校验值，允许首次授权前重启。
    const digest = options.env.ADMIN_PASSWORD_MD5;
    if (digest && /^[a-f0-9]{32}$/.test(digest) && this.sessionConfigured()) {
      this.repository.saveSetupVerifier(this.setupHash(digest));
    }
  }
  private readonly fallback = randomToken();
  visitor(header?: string) {
    const sign = (id: string) => createHmac('sha256', this.options.env.SESSION_SECRET || this.fallback).update('visitor:' + id).digest('base64url');
    const existing = cookies(header).blog_visitor ?? '', id = existing.slice(0,43);
    const valid = /^[\w-]{43}$/.test(id) && existing === `${id}.${sign(id)}`;
    const token = valid ? id : randomToken();
    return { key: 'guest:' + createHash('sha256').update(token).digest('hex'),
      cookie: valid ? null : cookie('blog_visitor', `${token}.${sign(token)}`,this.cookieSecure,31_536_000) };
  }
  private time(): string { return this.now().toISOString(); }
  private hash(token: string): string {
    const secret = this.options.env.SESSION_SECRET;
    if (!secret || secret.length < 32) throw new AppError("AUTH_NOT_CONFIGURED", "登录服务尚未配置。", 503);
    return createHmac("sha256", secret).update(token).digest("hex");
  }
  private sessionConfigured(): boolean {
    const secret = this.options.env.SESSION_SECRET;
    return Boolean(secret && secret.length >= 32);
  }
  private oauthConfig() {
    try {
      const config = this.oauth.authConfig();
      return config && this.sessionConfigured() ? config : null;
    } catch { return null; }
  }
  configured(): boolean {
    return Boolean(this.oauthConfig());
  }
  oauthStatus(): OAuthPublicStatus {
    const status = this.oauth.publicStatus();
    return { ...status, configured: Boolean(status.configured && this.sessionConfigured()) };
  }
  private assertConfigured() {
    const config = this.oauthConfig();
    if (!config) throw new AppError("AUTH_NOT_CONFIGURED", "GitHub 登录尚未配置，请联系部署者。", 503);
    return config;
  }
  saveOAuthConfig(input: unknown, actorUserId: number): OAuthPublicStatus {
    return this.database.transaction(() => {
      this.oauth.save(input);
      this.repository.audit(actorUserId, "oauth.update", "oauth_config", this.time());
      return this.oauthStatus();
    });
  }
  me(cookieHeader?: string): { needsSetup: boolean; user: AuthUser | null } {
    return { needsSetup: this.repository.countUsers() === 0, user: this.userFromCookies(cookieHeader) };
  }
  userFromCookies(cookieHeader?: string): AuthUser | null {
    const token = cookies(cookieHeader)[SESSION_COOKIE];
    if (!token || !this.options.env.SESSION_SECRET) return null;
    return this.repository.userForToken(this.hash(token), this.time());
  }
  requireUser(cookieHeader?: string): AuthUser {
    const user = this.userFromCookies(cookieHeader);
    if (!user) throw new AppError("UNAUTHENTICATED", "请先登录。", 401);
    return user;
  }
  requireAdmin(cookieHeader?: string): AuthUser {
    const user = this.requireUser(cookieHeader);
    if (user.role !== "admin") throw new AppError("FORBIDDEN", "当前 GitHub 账号没有后台管理权限。", 403);
    return user;
  }
  private setupHash(digest: string): string {
    return this.hash("admin-setup:" + digest);
  }
  private setupValid(password: unknown): boolean {
    if (typeof password !== "string" || password.length === 0 || password.length > 512) return false;
    const expected = this.repository.setupVerifier();
    if (!expected) return false;
    const digest = createHash("md5").update(password, "utf8").digest("hex");
    const actual = this.setupHash(digest);
    return timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
  }
  beginAuthorization(input: { returnTo?: unknown; setupPassword?: unknown; oauth?: unknown }): { authorizationUrl: string; cookies: string[] } {
    if (!this.sessionConfigured()) throw new AppError("AUTH_NOT_CONFIGURED", "登录服务尚未配置。", 503);
    const now = this.now().getTime();
    if (now >= this.attempts.resetAt) this.attempts = { count: 0, resetAt: now + 15 * 60_000 };
    if (++this.attempts.count > 10) throw new AppError("RATE_LIMITED", "登录尝试过于频繁，请稍后再试。", 429, true);
    const needsSetup = this.repository.countUsers() === 0;
    if (needsSetup && safeReturnTo(input.returnTo).endsWith('#comments')) throw new AppError('INITIALIZATION_REQUIRED','站点尚未初始化，请先由管理员完成注册。',403);
    if (needsSetup && !this.setupValid(input.setupPassword)) throw new AppError("INVALID_SETUP_PASSWORD", "初始化口令缺失或不正确。", 403);
    if (input.oauth !== undefined) {
      if (!needsSetup) throw new AppError("INVALID_ARGUMENT", "初始化阶段已结束，请在后台设置中更新 GitHub 登录配置。", 400);
      this.oauth.save(input.oauth);
      this.repository.audit(null, "oauth.update", "oauth_config", this.time());
    }
    const config = this.assertConfigured();
    const token = randomToken(), browser = randomToken();
    const state: OAuthStateRecord = { tokenHash: this.hash(token), browserHash: this.hash(browser),
      returnTo: safeReturnTo(input.returnTo), setupAuthorized: needsSetup,
      expiresAt: new Date(now + 10 * 60_000).toISOString() };
    this.database.transaction(() => this.repository.saveState(state, this.time()));
    const target = new URL("https://github.com/login/oauth/authorize");
    target.searchParams.set("client_id", config.clientId);
    target.searchParams.set("redirect_uri", config.callbackUrl);
    target.searchParams.set("state", token);
    target.searchParams.set("scope", "read:user");
    return { authorizationUrl: target.href, cookies: [cookie(OAUTH_BROWSER_COOKIE, browser, this.cookieSecure, 600)] };
  }
  private async githubProfile(code: string, config: { clientId: string; clientSecret: string; callbackUrl: string }): Promise<GithubProfile> {
    const tokenResponse = await this.request("https://github.com/login/oauth/access_token", {
      method: "POST", headers: { accept: "application/json", "content-type": "application/json", "user-agent": "HonoBlog" },
      body: JSON.stringify({ client_id: config.clientId, client_secret: config.clientSecret,
        code, redirect_uri: config.callbackUrl }), redirect: "error", signal: AbortSignal.timeout(10_000),
    });
    if (!tokenResponse.ok) throw new AppError("GITHUB_AUTH_FAILED", "GitHub 授权交换失败，请重新登录。", 403);
    const token = await tokenResponse.json() as TokenResponse;
    if (typeof token.access_token !== "string" || !token.access_token) throw new AppError("GITHUB_AUTH_FAILED", "GitHub 未返回有效授权，请重新登录。", 403);
    const response = await this.request("https://api.github.com/user", { headers: { accept: "application/vnd.github+json",
      authorization: `Bearer ${token.access_token}`, "user-agent": "HonoBlog", "x-github-api-version": "2022-11-28" },
      redirect: "error", signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new AppError("GITHUB_PROFILE_FAILED", "无法读取 GitHub 账号资料，请重新登录。", 403);
    const raw = await response.text();
    const match = /"id"\s*:\s*([0-9]+)/.exec(raw);
    if (!match?.[1]) throw new AppError("GITHUB_PROFILE_FAILED", "GitHub 账号资料缺少有效数值 ID。", 403);
    let data: Record<string, unknown>;
    try { data = JSON.parse(raw) as Record<string, unknown>; } catch { throw new AppError("GITHUB_PROFILE_FAILED", "GitHub 返回了无效账号资料。", 403); }
    if (typeof data.login !== "string" || !/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/.test(data.login)) throw new AppError("GITHUB_PROFILE_FAILED", "GitHub 用户名无效。", 403);
    const displayName = typeof data.name === "string" && data.name.trim() ? data.name.trim().slice(0, 200) : data.login;
    return { githubUserId: BigInt(match[1]).toString(), login: data.login, displayName,
      avatarUrl: optionalUrl(data.avatar_url, null), profileUrl: optionalUrl(data.html_url, `https://github.com/${data.login}`) };
  }
  private storedUser(id: number): AuthUser {
    // 用户刚在同一写事务中创建或更新，正常数据库状态下必须能读回。
    return this.repository.getUser(id)!;
  }

  private loginUserInTransaction(profile: GithubProfile, setupAuthorized: boolean, now: string): AuthUser {
    const count = this.repository.countUsers();
    // 已有用户时仍先检查唯一管理员约束，避免异常状态下继续扩散账号写入。
    if (count > 0 && this.repository.countAdmins() !== 1) {
      throw new AppError("ADMIN_STATE_INVALID", "管理员数据异常，已停止登录，请检查数据库。", 503);
    }

    const existing = this.repository.getUserByGithubId(profile.githubUserId);
    if (existing) {
      this.repository.syncUser(existing.id, profile, now);
      return this.storedUser(existing.id);
    }

    if (count === 0 && !setupAuthorized) {
      throw new AppError("INITIALIZATION_REQUIRED", "请先验证初始化口令。", 403);
    }
    const userId = this.repository.createUser(profile, count === 0 ? "admin" : "user", now);
    if (count === 0) this.repository.clearSetupVerifier();
    return this.storedUser(userId);
  }

  private loginInTransaction(
    profile: GithubProfile,
    claim: OAuthStateRecord,
    token: string,
    now: string,
    cookieHeader: string | undefined,
  ): AuthUser {
    const account = this.loginUserInTransaction(profile, claim.setupAuthorized, now);
    const guest = this.visitor(cookieHeader);
    // 只有复用了已有游客 Cookie 才合并点赞，新签发的游客标识尚未积累点赞记录。
    if (!guest.cookie) mergeLikes(this.database, guest.key, account.id);
    const sessionExpiresAt = new Date(this.now().getTime() + this.sessionDays * 86_400_000).toISOString();
    this.repository.createSession({ tokenHash: this.hash(token), userId: account.id, expiresAt: sessionExpiresAt }, now);
    this.repository.audit(account.id, "auth.login", account.id.toString(), now);
    return account;
  }

  /**
   * 消费一次性 OAuth state，换取 GitHub 资料并在单个写事务内创建用户与会话。
   * @param input 回调中的 `state`、`code` 和浏览器 Cookie 请求头。
   * @returns 新会话令牌、公开用户、安全回跳地址及会话和浏览器绑定 Cookie。
   * @throws {AppError} 登录配置缺失、回调参数无效、`state` 过期或重放、GitHub 资料失败、初始化口令无效或管理员状态异常时抛出。
   */
  async completeAuthorization(input: { state?: string; code?: string; cookieHeader?: string }): Promise<{
    token: string;
    user: AuthUser;
    returnTo: string;
    cookies: string[];
  }> {
    const config = this.assertConfigured();
    const state = input.state;
    const code = input.code;
    const cookieHeader = input.cookieHeader;
    if (!state || !code) throw new AppError("OAUTH_INVALID", "GitHub 授权已取消或回调不完整。", 400);
    const browser = cookies(cookieHeader)[OAUTH_BROWSER_COOKIE];
    if (!browser) throw new AppError("OAUTH_INVALID", "登录流程已失效，请重新发起授权。", 400);

    const claim = this.database.transaction(() => this.repository.claimState(this.hash(state), this.hash(browser), this.time()));
    if (!claim) throw new AppError("OAUTH_INVALID", "登录流程已过期或已使用，请重新发起授权。", 400);
    const profile = await this.githubProfile(code, config);

    const token = randomToken();
    const now = this.time();
    const user = this.database.transaction(() => this.loginInTransaction(profile, claim, token, now, cookieHeader));
    const returnTo = user.role === "user" && claim.returnTo.startsWith("/admin") ? "/admin/login?reason=forbidden" : claim.returnTo;
    return {
      token,
      user,
      returnTo,
      cookies: [
        cookie(SESSION_COOKIE, token, this.cookieSecure, this.sessionDays * 86_400),
        cookie(OAUTH_BROWSER_COOKIE, "", this.cookieSecure, 0),
      ],
    };
  }
  logout(cookieHeader?: string): string {
    const user = this.userFromCookies(cookieHeader), token = cookies(cookieHeader)[SESSION_COOKIE];
    if (token && this.options.env.SESSION_SECRET) this.database.transaction(() => {
      this.repository.deleteSession(this.hash(token));
      this.repository.audit(user?.id ?? null, "auth.logout", user?.id.toString() ?? null, this.time());
    });
    return cookie(SESSION_COOKIE, "", this.cookieSecure, 0);
  }
}

export function assertSameOrigin(request: { url: string; header(name: string): string | undefined }): void {
  const origin = request.header("origin"), fetchSite = request.header("sec-fetch-site");
  if (fetchSite && !["same-origin", "none"].includes(fetchSite)) throw new AppError("CSRF_REJECTED", "请求来源无效。", 403);
  const expected = new URL(request.url).origin;
  const forwardedProto = request.header("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  const forwardedHost = request.header("x-forwarded-host")?.split(",")[0]?.trim();
  let expectedOrigin = expected;
  const validHost = forwardedHost && /^[A-Za-z0-9.\-:\[\]]+$/.test(forwardedHost);
  if (forwardedProto === "http" || forwardedProto === "https" || validHost) {
    const protocol = forwardedProto === "http" || forwardedProto === "https" ? forwardedProto : new URL(expected).protocol.slice(0, -1);
    const host = validHost ? forwardedHost : new URL(expected).host;
    try { expectedOrigin = new URL(`${protocol}://${host}`).origin; } catch { expectedOrigin = expected; }
  }
  if (origin && origin !== expectedOrigin) throw new AppError("CSRF_REJECTED", "请求来源无效。", 403);
  if (!origin && !fetchSite) throw new AppError("CSRF_REJECTED", "缺少请求来源校验信息。", 403);
}

export async function jsonBody(request: { header(name: string): string | undefined; json(): Promise<unknown> }): Promise<Record<string, unknown>> {
  if (!request.header("content-type")?.toLowerCase().startsWith("application/json")) throw new AppError("INVALID_CONTENT_TYPE", "请使用 JSON 提交。", 400);
  try { const body = await request.json(); if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error(); return body as Record<string, unknown>; }
  catch { throw new AppError("INVALID_ARGUMENT", "请求内容不是有效 JSON 对象。", 400); }
}
