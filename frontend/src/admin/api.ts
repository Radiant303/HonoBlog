import { ApiRequestError } from "../common/api";
import type { MeResponse, ModelConfig, ModelItem, Post, PostPayload, Taxonomy, User } from "./types";

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body) headers.set("content-type", "application/json");
  try {
    const response = await fetch(path, { ...options, headers, credentials: "same-origin", cache: "no-store" });
    const data = await response.json().catch(() => ({})) as { code?: string; message?: string; requestId?: string };
    if (!response.ok) throw new ApiRequestError(data.code ?? "REQUEST_FAILED", data.message ?? `请求失败（HTTP ${response.status}）。`, response.status, data.requestId);
    return data as T;
  } catch (error) {
    if (error instanceof ApiRequestError || error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiRequestError("NETWORK_ERROR", "无法连接服务器，请稍后重试。");
  }
}
export const authApi = {
  me: () => request<MeResponse>("/api/auth/me"),
  login: (returnTo: string, setupPassword?: string) => request<{ authorizationUrl: string }>("/api/auth/github", {
    method: "POST", body: JSON.stringify({ returnTo, ...(setupPassword === undefined ? {} : { setupPassword }) }) }),
  logout: () => request<{ ok: true }>("/api/auth/logout", { method: "POST", body: "{}" }),
};
export interface AdminPostFilters { page: number; pageSize: number; title?: string; content?: string; tags?: string; category?: string; status?: string; from?: string; to?: string; }
export const postsApi = {
  list: (filters: AdminPostFilters, signal?: AbortSignal) => {
    const query = new URLSearchParams(); Object.entries(filters).forEach(([key, value]) => { if (value) query.set(key, String(value)); });
    return request<{ items: Post[]; page: number; pageSize: number; total: number; hasMore: boolean }>(`/api/admin/posts?${query}`, { signal });
  },
  get: (id: number, signal?: AbortSignal) => request<{ post: Post }>(`/api/admin/posts/${id}`, { signal }),
  create: (post: PostPayload, status: string) => request<{ post: Post }>("/api/admin/posts", { method: "POST", body: JSON.stringify({ post, status }) }),
  update: (id: number, post: PostPayload, status: string, version: number) => request<{ post: Post }>(`/api/admin/posts/${id}`, { method: "PUT", body: JSON.stringify({ post, status, version }) }),
  remove: (id: number, version: number) => request<{ post: Post }>(`/api/admin/posts/${id}`, { method: "DELETE", body: JSON.stringify({ version }) }),
  bulkDelete: (items: { id: number; version: number }[]) => request<{ deleted: number }>("/api/admin/posts/bulk-delete", { method: "POST", body: JSON.stringify({ items }) }),
  taxonomies: (signal?: AbortSignal) => request<{ tags: Taxonomy[]; categories: Taxonomy[] }>("/api/admin/taxonomies", { signal }),
  preview: (contentMarkdown: string, signal?: AbortSignal) => request<{ contentHtml: string; contentText: string; wordCount: number; readingMinutes: number }>("/api/admin/preview", { method: "POST", body: JSON.stringify({ contentMarkdown }), signal }),
};
export interface ModelSaveInput { protocol: string; baseUrl: string; apiKey?: string; modelId?: string; reasoning?: string; contextLength?: number; }
export const modelsApi = {
  get: (signal?: AbortSignal) => request<{ config: ModelConfig | null }>("/api/admin/model-config", { signal }),
  list: (input: ModelSaveInput, signal?: AbortSignal) => request<{ items: ModelItem[] }>("/api/admin/model-config/models", { method: "POST", body: JSON.stringify(input), signal }),
  save: (input: ModelSaveInput) => request<{ config: ModelConfig }>("/api/admin/model-config", { method: "PUT", body: JSON.stringify(input) }),
};
export type { User };
