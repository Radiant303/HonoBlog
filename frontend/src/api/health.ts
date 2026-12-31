import { apiMessage } from "../common/i18n/errors";
import { browserMessages } from "../common/i18n";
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
    throw new ApiRequestError("NETWORK_ERROR", browserMessages().backendOffline);
  }

  const payload = (await response.json().catch(() => null)) as
    | (HealthResponse & ApiErrorPayload)
    | null;

  if (!response.ok) {
    throw new ApiRequestError(
      payload?.code ?? "HTTP_ERROR",
      apiMessage(payload?.code, payload?.message ?? browserMessages().healthFailure(response.status)),
      response.status,
      payload?.requestId ?? response.headers.get("x-request-id") ?? undefined,
    );
  }

  if (!isHealthResponse(payload)) {
    throw new ApiRequestError(
      "INVALID_RESPONSE",
      browserMessages().invalidHealth,
      response.status,
    );
  }

  return payload;
}
