import { ApiRequestError } from '../common/api';

/**
 * 发送同源 JSON 请求并将失败响应转换为统一错误。
 * 管理接口返回 401 时会广播会话失效事件，供会话层清理当前用户状态。
 * @param path 请求路径。
 * @param options fetch 请求配置，默认不附加请求体和自定义请求头。
 * @returns 解析后的响应 JSON。
 * @throws {ApiRequestError} HTTP 失败时抛出服务端错误码，网络或非 JSON 响应失败时抛出 NETWORK_ERROR。
 */
export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body) headers.set('content-type', 'application/json');
  try {
    const response = await fetch(path, { ...options, headers, credentials: 'same-origin', cache: 'no-store' });
    const data = await response.json() as { code?: string; message?: string; requestId?: string };
    if (!response.ok) {
      if (response.status === 401 && path.startsWith('/api/admin/') && typeof window !== 'undefined') {
        window.dispatchEvent(new Event('admin-session-expired'));
      }
      throw new ApiRequestError(
        data.code ?? 'REQUEST_FAILED',
        data.message ?? `请求失败（HTTP ${response.status}）。`,
        response.status,
        data.requestId,
      );
    }
    return data as T;
  } catch (error) {
    if (error instanceof ApiRequestError || (error instanceof DOMException && error.name === 'AbortError')) throw error;
    throw new ApiRequestError('NETWORK_ERROR', '无法连接服务器，请稍后重试。');
  }
}

export function json(method: string, body: unknown) {
  return { method, body: JSON.stringify(body) };
}
