export type UserRole = "admin" | "user";

export interface AuthUser {
  id: number;
  role: UserRole;
  login: string;
  displayName: string;
  avatarUrl: string | null;
  profileUrl: string | null;
}

export interface GithubProfile {
  githubUserId: string;
  login: string;
  displayName: string;
  avatarUrl: string | null;
  profileUrl: string | null;
}

export interface AuthEnv {
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  GITHUB_CALLBACK_URL?: string;
  SESSION_SECRET?: string;
  ADMIN_PASSWORD_MD5?: string;
  MODEL_CONFIG_ENCRYPTION_KEY?: string;
}

export const SESSION_COOKIE = "honoblog_session";
export const OAUTH_BROWSER_COOKIE = "honoblog_oauth";
