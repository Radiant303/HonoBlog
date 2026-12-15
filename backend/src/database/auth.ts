import type { AppDatabase } from "./connection";
import type { AuthUser, GithubProfile, UserRole } from "../common/auth";

interface UserRow {
  id: number;
  github_user_id: string;
  role: UserRole;
  login: string;
  display_name: string;
  avatar_url: string | null;
  profile_url: string | null;
}
export interface OAuthStateRecord {
  tokenHash: string;
  browserHash: string;
  returnTo: string;
  setupAuthorized: boolean;
  expiresAt: string;
}
export interface SessionRecord { tokenHash: string; userId: number; expiresAt: string; }

function publicUser(row: UserRow): AuthUser {
  return { id: row.id, role: row.role, login: row.login, displayName: row.display_name,
    avatarUrl: row.avatar_url, profileUrl: row.profile_url };
}

export class AuthRepository {
  constructor(private readonly database: AppDatabase) {}
  countUsers(): number {
    return this.database.query<{ count: number }>("SELECT COUNT(*) AS count FROM users;").get()!.count;
  }
  countAdmins(): number {
    return this.database.query<{ count: number }>("SELECT COUNT(*) AS count FROM users WHERE role = 'admin';").get()!.count;
  }
  saveSetupVerifier(verifier: string): void {
    this.database.query(`INSERT INTO admin_setup (id, verifier)
      SELECT 1, ? WHERE NOT EXISTS (SELECT 1 FROM users)
      ON CONFLICT(id) DO UPDATE SET verifier = excluded.verifier;`).run(verifier);
  }
  setupVerifier(): string | undefined {
    return this.database.query<{ verifier: string }>("SELECT verifier FROM admin_setup WHERE id = 1;").get()?.verifier;
  }
  clearSetupVerifier(): void {
    this.database.query("DELETE FROM admin_setup;").run();
  }
  getUser(id: number): AuthUser | null {
    const row = this.database.query<UserRow>("SELECT * FROM users WHERE id = ?;").get(id);
    return row ? publicUser(row) : null;
  }
  getUserByGithubId(githubUserId: string): AuthUser | null {
    const row = this.database.query<UserRow>("SELECT * FROM users WHERE github_user_id = ?;").get(githubUserId);
    return row ? publicUser(row) : null;
  }
  createUser(profile: GithubProfile, role: UserRole, now: string): number {
    return Number(this.database.query(`INSERT INTO users (
      github_user_id, role, login, display_name, avatar_url, profile_url,
      created_at, updated_at, last_login_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`).run(profile.githubUserId, role, profile.login,
      profile.displayName, profile.avatarUrl, profile.profileUrl, now, now, now).lastInsertRowid);
  }
  syncUser(id: number, profile: GithubProfile, now: string): void {
    this.database.query(`UPDATE users SET login = ?, display_name = ?, avatar_url = ?, profile_url = ?,
      updated_at = ?, last_login_at = ? WHERE id = ?;`).run(profile.login, profile.displayName,
      profile.avatarUrl, profile.profileUrl, now, now, id);
  }
  saveState(state: OAuthStateRecord, now: string): void {
    this.database.query("DELETE FROM oauth_states WHERE expires_at <= ? OR consumed_at IS NOT NULL;").run(now);
    this.database.query(`INSERT INTO oauth_states (
      token_hash, browser_hash, return_to, setup_authorized, expires_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?);`).run(state.tokenHash, state.browserHash, state.returnTo,
      state.setupAuthorized ? 1 : 0, state.expiresAt, now);
  }
  claimState(tokenHash: string, browserHash: string, now: string): OAuthStateRecord | null {
    const row = this.database.query<{ token_hash: string; browser_hash: string; return_to: string;
      setup_authorized: number; expires_at: string }>(`SELECT * FROM oauth_states
      WHERE token_hash = ? AND browser_hash = ? AND consumed_at IS NULL AND expires_at > ?;`)
      .get(tokenHash, browserHash, now);
    if (!row) return null;
    const claimed = this.database.query(`UPDATE oauth_states SET consumed_at = ?
      WHERE token_hash = ? AND consumed_at IS NULL;`).run(now, tokenHash);
    if (claimed.changes !== 1) return null;
    return { tokenHash: row.token_hash, browserHash: row.browser_hash, returnTo: row.return_to,
      setupAuthorized: row.setup_authorized === 1, expiresAt: row.expires_at };
  }
  createSession(session: SessionRecord, now: string): void {
    this.database.query("DELETE FROM sessions WHERE expires_at <= ?;").run(now);
    this.database.query("INSERT INTO sessions (user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?);")
      .run(session.userId, session.tokenHash, session.expiresAt, now);
  }
  userForToken(tokenHash: string, now: string): AuthUser | null {
    const row = this.database.query<UserRow>(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > ?;`).get(tokenHash, now);
    return row ? publicUser(row) : null;
  }
  deleteSession(tokenHash: string): void {
    this.database.query("DELETE FROM sessions WHERE token_hash = ?;").run(tokenHash);
  }
  audit(actorUserId: number | null, action: string, target: string | null, now: string, metadata?: Record<string, unknown>): void {
    this.database.query(`INSERT INTO audit_logs (actor_user_id, action, target, metadata_json, created_at)
      VALUES (?, ?, ?, ?, ?);`).run(actorUserId, action, target, metadata ? JSON.stringify(metadata) : null, now);
  }
}
