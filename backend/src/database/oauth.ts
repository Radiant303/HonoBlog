import type { AppDatabase } from "./connection";

export interface StoredOAuthConfig {
  clientId: string;
  clientSecretEncrypted: string;
  callbackUrl: string;
  updatedAt: string;
}

export class OAuthConfigRepository {
  constructor(private readonly database: AppDatabase) {}

  get(): StoredOAuthConfig | null {
    const row = this.database.query<{ client_id: string; client_secret_encrypted: string; callback_url: string; updated_at: string }>(
      "SELECT client_id, client_secret_encrypted, callback_url, updated_at FROM oauth_config WHERE id = 1;",
    ).get();
    return row ? { clientId: row.client_id, clientSecretEncrypted: row.client_secret_encrypted,
      callbackUrl: row.callback_url, updatedAt: row.updated_at } : null;
  }

  save(config: StoredOAuthConfig): void {
    this.database.query(`INSERT INTO oauth_config (id, client_id, client_secret_encrypted, callback_url, updated_at)
      VALUES (1, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET client_id = excluded.client_id, client_secret_encrypted = excluded.client_secret_encrypted,
        callback_url = excluded.callback_url, updated_at = excluded.updated_at;`)
      .run(config.clientId, config.clientSecretEncrypted, config.callbackUrl, config.updatedAt);
  }
}
