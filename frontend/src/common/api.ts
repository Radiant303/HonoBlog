export interface HealthResponse {
  status: "ok";
  database: "ok";
  migrationVersion: number;
  requestId: string;
}

export interface ApiErrorPayload {
  code?: string;
  message?: string;
  requestId?: string;
  retryable?: boolean;
}

export class ApiRequestError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status?: number,
    public readonly requestId?: string,
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}
