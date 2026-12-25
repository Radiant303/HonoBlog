export type ApiErrorStatus = 400 | 401 | 403 | 404 | 409 | 413 | 429 | 500 | 503;

export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: ApiErrorStatus = 500,
    public readonly retryable = false,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export interface ApiErrorResponse {
  code: string;
  message: string;
  requestId: string;
  retryable?: boolean;
}

export interface HealthResponse {
  status: "ok";
  database: "ok";
  migrationVersion: number;
  requestId: string;
}
