export type ModelProtocol = "openai" | "openai-responses" | "anthropic" | "gemini";
export type ReasoningLevel = "auto" | "low" | "medium" | "high";

export interface ModelConfigInput {
  /** 接口协议，只支持四种已知协议，无默认值。 */
  protocol: ModelProtocol;
  /**
   * 模型服务基础地址，无默认值。
   * 限制为 1000 字以内，使用 HTTPS；本机地址允许使用 HTTP，且不能包含账号、查询串或片段。
   */
  baseUrl: string;
  /**
   * 可选的 API 密钥，省略、为 `null` 或为空字符串时沿用同协议、同地址的已存密钥；无已存密钥时必须提供。
   * 非空时必须为不超过 4096 字的字符串，保存前会去除首尾空白。
   */
  apiKey?: string;
  /**
   * 模型标识，获取模型列表时不使用。
   * 保存配置时必填，去除首尾空白后长度为 1～256 字。
   */
  modelId?: string;
  /**
   * 思考等级，获取模型列表时不使用。
   * 保存配置时必填，可选值为 `auto`、`low`、`medium` 和 `high`。
   */
  reasoning?: ReasoningLevel;
  /** 上下文窗口的 Token 数，保存配置时默认 131,072，必须是正的安全整数。 */
  contextLength?: number;
  /** 单次最大输出 Token 数，保存配置时默认 32,768，必须是正的安全整数。 */
  maxOutputTokens?: number;
}

export interface PublicModelConfig {
  /** 已保存的接口协议，取值为 `openai`、`openai-responses`、`anthropic` 或 `gemini`。 */
  protocol: ModelProtocol;
  /** 已保存并规范化后的基础地址，使用 HTTPS；本机服务允许 HTTP。 */
  baseUrl: string;
  /** 已保存的模型标识，长度为 1～256 字。 */
  modelId: string;
  /** 已保存的思考等级，取值为 `auto`、`low`、`medium` 或 `high`。 */
  reasoning: ReasoningLevel;
  /** 已保存的上下文窗口 Token 数，为正的安全整数。 */
  contextLength: number;
  /** 已保存的单次最大输出 Token 数，为正的安全整数。 */
  maxOutputTokens: number;
  /** 是否已保存非空密钥，公开配置不会返回密钥本身。 */
  hasApiKey: boolean;
}

export type InferenceConfig = Omit<PublicModelConfig, "hasApiKey"> & { apiKey: string };

export interface ModelListItem {
  /** 模型标识，已去除 Gemini 的 `models/` 前缀和首尾空白。 */
  id: string;
  /** 上游返回的上下文长度，未提供有效正整数时为 `null`。 */
  contextLength: number | null;
}
