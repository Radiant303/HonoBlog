export type ModelProtocol = "openai" | "openai-responses" | "anthropic" | "gemini";
export type ReasoningLevel = "auto" | "low" | "medium" | "high";
export interface ModelConfigInput {
  protocol: ModelProtocol;
  baseUrl: string;
  apiKey?: string;
  modelId?: string;
  reasoning?: ReasoningLevel;
  contextLength?: number;
}
export interface PublicModelConfig {
  protocol: ModelProtocol;
  baseUrl: string;
  modelId: string;
  reasoning: ReasoningLevel;
  contextLength: number;
  hasApiKey: boolean;
}
export type InferenceConfig = Omit<PublicModelConfig, "hasApiKey"> & { apiKey: string };
export interface ModelListItem { id: string; contextLength: number | null; }
