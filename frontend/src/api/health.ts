import {
  ApiRequestError,
  type ApiErrorPayload,
  type HealthResponse,
} from "../common/api";

function isHealthResponse(value: unknown): value is HealthResponse {
  if (value === null || typeof value !== "object") {
    return false;
  }

  const response = value as Partial<HealthResponse>;

  if (response.status !== "ok" || response.database !== "ok") {
    return false;
  }

  return (
    typeof response.migrationVersion === "number" &&
    typeof response.requestId === "string"
  );
}

export async function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  let response: Response;

  try {
    response = await fetch("/api/health", {
      headers: { Accept: "application/json" },
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiRequestError("NETWORK_ERROR", "无法连接后端，请确认后端已启动后重试。");
  }

  const payload = (await response.json().catch(() => null)) as
    | (HealthResponse & ApiErrorPayload)
    | null;

  if (!response.ok) {
    throw new ApiRequestError(
      payload?.code ?? "HTTP_ERROR",
      payload?.message ?? `健康检查失败（HTTP ${response.status}）。`,
      response.status,
      payload?.requestId ?? response.headers.get("x-request-id") ?? undefined,
    );
  }

  if (!isHealthResponse(payload)) {
    throw new ApiRequestError(
      "INVALID_RESPONSE",
      "后端返回了无法识别的健康检查数据。",
      response.status,
    );
  }

  return payload;
}
