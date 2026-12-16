import type { AppDatabase } from "./connection";
import type { ModelProtocol, ReasoningLevel } from "../common/models";

export interface StoredModelConfig {
  protocol: ModelProtocol;
  baseUrl: string;
  modelId: string;
  reasoning: ReasoningLevel;
  contextLength: number;
  maxOutputTokens: number;
  apiKeyEncrypted: string;
}
interface ConfigRow {
  protocol: ModelProtocol;
  base_url: string;
  model_id: string;
  reasoning: ReasoningLevel;
  context_length: number;
  max_output_tokens: number;
  api_key_encrypted: string;
}
export class ModelRepository {
  constructor(private readonly database: AppDatabase) {}
  get(): StoredModelConfig | null {
    const row = this.database.query<ConfigRow>("SELECT * FROM model_config WHERE id = 1;").get();
    return row ? { protocol: row.protocol, baseUrl: row.base_url, modelId: row.model_id,
      reasoning: row.reasoning, contextLength: row.context_length, maxOutputTokens: row.max_output_tokens,
      apiKeyEncrypted: row.api_key_encrypted } : null;
  }
  save(config: StoredModelConfig, now: string): void {
    this.database.query(`INSERT INTO model_config (
      id, protocol, base_url, model_id, reasoning, context_length, max_output_tokens, api_key_encrypted, updated_at
    ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET
      protocol = excluded.protocol, base_url = excluded.base_url, model_id = excluded.model_id,
      reasoning = excluded.reasoning, context_length = excluded.context_length,
      max_output_tokens = excluded.max_output_tokens,
      api_key_encrypted = excluded.api_key_encrypted, updated_at = excluded.updated_at;`)
      .run(config.protocol, config.baseUrl, config.modelId, config.reasoning,
        config.contextLength, config.maxOutputTokens, config.apiKeyEncrypted, now);
  }
}
