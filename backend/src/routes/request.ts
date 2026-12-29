import { AppError } from "../common/common";
import { isAsciiAlphanumeric } from "../utils/text";

interface JsonRequest {
  header(name: string): string | undefined;
  json(): Promise<unknown>;
}

function firstCommaValue(value: string | undefined): string | undefined {
  return value?.split(",")[0]?.trim();
}

/**
 * 校验写请求的来源，拒绝跨站 Sec-Fetch-Site 或与预期源不一致的 Origin。
 * @param request 带请求头和 URL 的请求对象。
 * @throws {AppError} 来源不可信或缺少来源校验信息时抛出 `CSRF_REJECTED`（403）。
 */
export function assertSameOrigin(request: { url: string; header(name: string): string | undefined }): void {
  const origin = request.header("origin");
  const fetchSite = request.header("sec-fetch-site");
  const hasOrigin = origin !== undefined && origin !== "";
  const hasFetchSite = fetchSite !== undefined && fetchSite !== "";
  if (hasFetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
    throw new AppError("CSRF_REJECTED", "请求来源无效。", 403);
  }

  const expected = new URL(request.url).origin;
  const rawForwardedProto = firstCommaValue(request.header("x-forwarded-proto"));
  const forwardedProto = rawForwardedProto?.toLowerCase();
  const forwardedHost = firstCommaValue(request.header("x-forwarded-host"));
  const isForwardedProto = forwardedProto === "http" || forwardedProto === "https";
  const hasValidForwardedHost = forwardedHost !== undefined && forwardedHost !== ""
    && Array.from(forwardedHost).every(char => isAsciiAlphanumeric(char) || ".-:[]".includes(char));

  let expectedOrigin = expected;
  if (isForwardedProto || hasValidForwardedHost) {
    const protocol = isForwardedProto ? forwardedProto : new URL(expected).protocol.slice(0, -1);
    const host = hasValidForwardedHost ? forwardedHost : new URL(expected).host;
    try {
      expectedOrigin = new URL(`${protocol}://${host}`).origin;
    } catch {
      expectedOrigin = expected;
    }
  }

  if (hasOrigin && origin !== expectedOrigin) throw new AppError("CSRF_REJECTED", "请求来源无效。", 403);
  if (!hasOrigin && !hasFetchSite) throw new AppError("CSRF_REJECTED", "缺少请求来源校验信息。", 403);
}

/**
 * 校验 JSON Content-Type 并把请求体解析为非数组对象。
 * @param request 带请求头和 JSON 读取方法的请求对象。
 * @returns 请求体对象。
 * @throws {AppError} Content-Type 非 JSON 时抛出 `INVALID_CONTENT_TYPE`；JSON 语法非法或顶层不是对象时抛出 `INVALID_ARGUMENT`。
 */
export async function jsonBody(request: JsonRequest): Promise<Record<string, unknown>> {
  if (!request.header("content-type")?.toLowerCase().startsWith("application/json")) {
    throw new AppError("INVALID_CONTENT_TYPE", "请使用 JSON 提交。", 400);
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new AppError("INVALID_ARGUMENT", "请求内容不是有效 JSON 对象。", 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new AppError("INVALID_ARGUMENT", "请求内容不是有效 JSON 对象。", 400);
  }
  return body as Record<string, unknown>;
}

/**
 * 按顺序执行来源校验与 JSON 请求体解析，来源非法时不读取请求体。
 * @param request 带 URL、请求头和 JSON 读取方法的写请求对象。
 * @returns 解析后的请求体对象。
 * @throws {AppError} 来源非法或请求体不符合 JSON 对象要求时抛出对应 `AppError`。
 */
export async function readWriteJson(request: JsonRequest & { url: string }): Promise<Record<string, unknown>> {
  assertSameOrigin(request);
  return jsonBody(request);
}

/**
 * 解析路由路径中的正整数编号。
 * @param value 原始路径参数值。
 * @param label 错误消息使用的字段名称，包含“ID”。
 * @returns 1 至 Number.MAX_SAFE_INTEGER 之间的安全整数。
 * @throws {AppError} 参数不能转换为正安全整数时抛出 `INVALID_ARGUMENT`（400）。
 */
export function positiveIdParam(value: string | undefined, label: string): number {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) throw new AppError("INVALID_ARGUMENT", `${label} 无效。`, 400);
  return id;
}
