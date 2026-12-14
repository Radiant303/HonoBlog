import { ApiRequestError } from '../common/api';

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body) headers.set('content-type', 'application/json');
  try {
    const response = await fetch(path, { ...options, headers, credentials: 'same-origin', cache: 'no-store' });
    const data = await response.json() as { code?: string; message?: string; requestId?: string };
    if (!response.ok) {
      if (response.status === 401 && path.startsWith('/api/admin/') && typeof window !== 'undefined') window.dispatchEvent(new Event('admin-session-expired'));
      throw new ApiRequestError(data.code ?? 'REQUEST_FAILED', data.message ?? `请求失败（HTTP ${response.status}）。`, response.status, data.requestId);
    }
    return data as T;
  } catch (error) {
    if (error instanceof ApiRequestError || error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiRequestError('NETWORK_ERROR', '无法连接服务器，请稍后重试。');
  }
}
export const json = (method: string, body: unknown) => ({ method, body: JSON.stringify(body) });
