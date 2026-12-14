import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { AppError } from "../common/common";
import { OAUTH_BROWSER_COOKIE, SESSION_COOKIE, type AuthEnv, type AuthUser, type GithubProfile } from "../common/auth";
import type { AppDatabase } from "../database/connection";
import { mergeLikes } from "../database/comments";
import { AuthRepository, type OAuthStateRecord } from "../database/auth";

export interface AuthServiceOptions {
  env: AuthEnv;
  fetch?: typeof fetch;
  now?: () => Date;
  sessionDays?: number;
  cookieSecure?: boolean;
}
interface TokenResponse { access_token?: unknown; }
interface StateClaim extends OAuthStateRecord { token: string; }

function cookies(header: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  for (const part of header?.split(";") ?? []) {
    const separator = part.indexOf("=");
    if (separator < 1) continue;
    try { result[part.slice(0, separator).trim()] = decodeURIComponent(part.slice(separator + 1).trim()); }
    catch { /* Ignore malformed cookies. */ }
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
  try { const parsed = new URL(value); if (parsed.protocol === "https:" && parsed.hostname === "github.com" || parsed.protocol === "https:" && parsed.hostname === "avatars.githubusercontent.com") return parsed.href.slice(0, 500); } catch { /* Invalid optional profile URL. */ }
  return fallback;
}

export class AuthService {
  readonly repository: AuthRepository;
  private readonly request: typeof fetch;
  private readonly now: () => Date;
  private readonly sessionDays: number;
  private readonly cookieSecure: boolean;
  private attempts: { count: number; resetAt: number } = { count: 0, resetAt: 0 };
  constructor(private readonly database: AppDatabase, private readonly options: AuthServiceOptions) {
    this.repository = new AuthRepository(database);
    this.request = options.fetch ?? globalThis.fetch;
    this.now = options.now ?? (() => new Date());
    this.sessionDays = options.sessionDays ?? 7;
    this.cookieSecure = options.cookieSecure ?? true;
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
  configured(): boolean {
    const env = this.options.env;
    return Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET && env.GITHUB_CALLBACK_URL && env.SESSION_SECRET && env.SESSION_SECRET.length >= 32);
  }
  oauthStatus() {
    try {
      this.assertConfigured();
      const url = new URL(this.options.env.GITHUB_CALLBACK_URL!);
      return { configured: true, callbackUrl: url.origin + url.pathname };
    } catch { return { configured: false, callbackUrl: null }; }
  }
  private assertConfigured(): void {
    if (!this.configured()) throw new AppError("AUTH_NOT_CONFIGURED", "GitHub 登录尚未配置，请联系部署者。", 503);
    const callback = new URL(this.options.env.GITHUB_CALLBACK_URL!);
    if (callback.pathname !== "/api/auth/github/callback" || !["https:", "http:"].includes(callback.protocol)) throw new AppError("AUTH_NOT_CONFIGURED", "GitHub 回调配置无效。", 503);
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
  private setupValid(password: unknown): boolean {
    const expected = this.options.env.ADMIN_PASSWORD_MD5;
    if (typeof password !== "string" || password.length === 0 || password.length > 512 || !expected || !/^[a-f0-9]{32}$/.test(expected)) return false;
    const actual = createHash("md5").update(password, "utf8").digest("hex");
    return timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
  }
  beginAuthorization(input: { returnTo?: unknown; setupPassword?: unknown }): { authorizationUrl: string; cookies: string[] } {
    this.assertConfigured();
    const now = this.now().getTime();
    if (now >= this.attempts.resetAt) this.attempts = { count: 0, resetAt: now + 15 * 60_000 };
    if (++this.attempts.count > 10) throw new AppError("RATE_LIMITED", "登录尝试过于频繁，请稍后再试。", 429, true);
    const needsSetup = this.repository.countUsers() === 0;
    if (needsSetup && safeReturnTo(input.returnTo).endsWith('#comments')) throw new AppError('INITIALIZATION_REQUIRED','站点尚未初始化，请先由管理员完成注册。',403);
    if (needsSetup && !this.setupValid(input.setupPassword)) throw new AppError("INVALID_SETUP_PASSWORD", "初始化口令缺失或不正确。", 403);
    const token = randomToken(), browser = randomToken();
    const state: OAuthStateRecord = { tokenHash: this.hash(token), browserHash: this.hash(browser),
      returnTo: safeReturnTo(input.returnTo), setupAuthorized: needsSetup,
      expiresAt: new Date(now + 10 * 60_000).toISOString() };
    this.database.transaction(() => this.repository.saveState(state, this.time()));
    const target = new URL("https://github.com/login/oauth/authorize");
    target.searchParams.set("client_id", this.options.env.GITHUB_CLIENT_ID!);
    target.searchParams.set("redirect_uri", this.options.env.GITHUB_CALLBACK_URL!);
    target.searchParams.set("state", token);
    target.searchParams.set("scope", "read:user");
    return { authorizationUrl: target.href, cookies: [cookie(OAUTH_BROWSER_COOKIE, browser, this.cookieSecure, 600)] };
  }
  private async githubProfile(code: string): Promise<GithubProfile> {
    const tokenResponse = await this.request("https://github.com/login/oauth/access_token", {
      method: "POST", headers: { accept: "application/json", "content-type": "application/json", "user-agent": "HonoBlog" },
      body: JSON.stringify({ client_id: this.options.env.GITHUB_CLIENT_ID, client_secret: this.options.env.GITHUB_CLIENT_SECRET,
        code, redirect_uri: this.options.env.GITHUB_CALLBACK_URL }), redirect: "error", signal: AbortSignal.timeout(10_000),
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
  async completeAuthorization(input: { state?: string; code?: string; cookieHeader?: string }): Promise<{ token: string; user: AuthUser; returnTo: string; cookies: string[] }> {
    this.assertConfigured();
    if (!input.state || !input.code) throw new AppError("OAUTH_INVALID", "GitHub 授权已取消或回调不完整。", 400);
    const browser = cookies(input.cookieHeader)[OAUTH_BROWSER_COOKIE];
    if (!browser) throw new AppError("OAUTH_INVALID", "登录流程已失效，请重新发起授权。", 400);
    const claim = this.database.transaction(() => this.repository.claimState(this.hash(input.state!), this.hash(browser), this.time())) as StateClaim | null;
    if (!claim) throw new AppError("OAUTH_INVALID", "登录流程已过期或已使用，请重新发起授权。", 400);
    const profile = await this.githubProfile(input.code);
    const token = randomToken(), now = this.time();
    const user = this.database.transaction(() => {
      const count = this.repository.countUsers();
      if (count > 0 && this.repository.countAdmins() !== 1) throw new AppError("ADMIN_STATE_INVALID", "管理员数据异常，已停止登录，请检查数据库。", 503);
      let account = this.repository.getUserByGithubId(profile.githubUserId);
      if (!account) {
        if (count === 0 && !claim.setupAuthorized) throw new AppError("INITIALIZATION_REQUIRED", "请先验证初始化口令。", 403);
        const id = this.repository.createUser(profile, count === 0 ? "admin" : "user", now);
        account = this.repository.getUser(id)!;
      } else {
        this.repository.syncUser(account.id, profile, now);
        account = this.repository.getUser(account.id)!;
      }
      const guest = this.visitor(input.cookieHeader);
      if (!guest.cookie) mergeLikes(this.database,guest.key,account.id);
      this.repository.createSession({ tokenHash: this.hash(token), userId: account.id,
        expiresAt: new Date(this.now().getTime() + this.sessionDays * 86_400_000).toISOString() }, now);
      this.repository.audit(account.id, "auth.login", account.id.toString(), now);
      return account;
    });
    const returnTo = user.role === "user" && claim.returnTo.startsWith("/admin") ? "/admin/login?reason=forbidden" : claim.returnTo;
    return { token, user, returnTo, cookies: [cookie(SESSION_COOKIE, token, this.cookieSecure, this.sessionDays * 86_400),
      cookie(OAUTH_BROWSER_COOKIE, "", this.cookieSecure, 0)] };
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
  if (origin && origin !== new URL(request.url).origin) throw new AppError("CSRF_REJECTED", "请求来源无效。", 403);
  if (!origin && !fetchSite) throw new AppError("CSRF_REJECTED", "缺少请求来源校验信息。", 403);
}

export async function jsonBody(request: { header(name: string): string | undefined; json(): Promise<unknown> }): Promise<Record<string, unknown>> {
  if (!request.header("content-type")?.toLowerCase().startsWith("application/json")) throw new AppError("INVALID_CONTENT_TYPE", "请使用 JSON 提交。", 400);
  try { const body = await request.json(); if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error(); return body as Record<string, unknown>; }
  catch { throw new AppError("INVALID_ARGUMENT", "请求内容不是有效 JSON 对象。", 400); }
}
