import { browserMessages } from "../common/i18n";
import { apiMessage } from "../common/i18n/errors";
import { ApiRequestError, type ApiErrorPayload } from '../common/api';

/**
 * 发送同源 JSON 请求并将失败响应转换为统一错误。
 * 管理接口返回 401 时，浏览器会广播会话失效事件。
 * @param path 请求路径。
 * @param options fetch 请求配置，默认不附加请求体和自定义请求头。
 * @returns 解析后的响应 JSON。
 * @throws {ApiRequestError} HTTP 错误沿用服务端错误码，缺省时使用 `REQUEST_FAILED`。
 * 网络请求失败或成功响应无法解析为 JSON 时使用 `NETWORK_ERROR`。
 * @throws {DOMException} 遇到 `AbortError` 时原样抛出。
 */
export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body) headers.set('content-type', 'application/json');
  try {
    const response = await fetch(path, { ...options, headers, credentials: 'same-origin', cache: 'no-store' });
    if (response.ok) return await response.json() as T;

    if (response.status === 401 && path.startsWith('/api/admin/') && typeof window !== 'undefined') {
      window.dispatchEvent(new Event('admin-session-expired'));
    }
    const data = await response.json().catch((error) => {
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      return null;
    }) as ApiErrorPayload | null;
    throw new ApiRequestError(
      data?.code ?? 'REQUEST_FAILED',
      apiMessage(data?.code, data?.message ?? browserMessages().httpFailure(response.status)),
      response.status,
      data?.requestId ?? response.headers.get('x-request-id') ?? undefined,
    );
  } catch (error) {
    if (error instanceof ApiRequestError || (error instanceof DOMException && error.name === 'AbortError')) throw error;
    throw new ApiRequestError('NETWORK_ERROR', browserMessages().networkError);
  }
}

export function json(method: string, body: unknown) {
  return { method, body: JSON.stringify(body) };
}
