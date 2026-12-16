import { request } from "../api/request";
import type { MeResponse, ModelConfig, ModelItem, Post, PostListItem, PostPayload, Taxonomy, User } from "./types";
export { request };
export const authApi = {
  me: () => request<MeResponse>("/api/auth/me"),
  status: () => request<{ configured: boolean; needsSetup: boolean }>("/api/auth/status"),
  login: (returnTo: string, setupPassword?: string, oauth?: { clientId: string; clientSecret: string; callbackUrl: string }) => request<{ authorizationUrl: string }>("/api/auth/github", {
    method: "POST", body: JSON.stringify({ returnTo, ...(setupPassword === undefined ? {} : { setupPassword }), ...(oauth === undefined ? {} : { oauth }) }) }),
  logout: () => request<{ ok: true }>("/api/auth/logout", { method: "POST", body: "{}" }),
};
export interface AdminPostFilters { page: number; pageSize: number; title?: string; content?: string; tags?: string; category?: string; status?: string; from?: string; to?: string; trash?: '1'; }
export const postsApi = {
  list: (filters: AdminPostFilters, signal?: AbortSignal) => {
    const query = new URLSearchParams(); Object.entries(filters).forEach(([key, value]) => { if (value) query.set(key, String(value)); });
    return request<{ items: PostListItem[]; page: number; pageSize: number; total: number; hasMore: boolean }>(`/api/admin/posts?${query}`, { signal });
  },
  get: (id: number, signal?: AbortSignal) => request<{ post: Post }>(`/api/admin/posts/${id}`, { signal }),
  create: (post: PostPayload, status: string) => request<{ post: Post }>("/api/admin/posts", { method: "POST", body: JSON.stringify({ post, status }) }),
  update: (id: number, post: PostPayload, status: string, version: number) => request<{ post: Post }>(`/api/admin/posts/${id}`, { method: "PUT", body: JSON.stringify({ post, status, version }) }),
  remove: (id: number, version: number) => request<{ post: Post }>(`/api/admin/posts/${id}`, { method: "DELETE", body: JSON.stringify({ version }) }),
  restore: (post: Post, slug: string) => request(`/api/admin/posts/${post.id}/restore`, {
    method: "POST", body: JSON.stringify({ version:post.version, slug }) }),
  purge: (post: Post) => request(`/api/admin/posts/${post.id}/permanent`, {
    method: "DELETE", body: JSON.stringify({ version:post.version }) }),
  bulkDelete: (items: { id: number; version: number }[]) => request<{ deleted: number }>("/api/admin/posts/bulk-delete", { method: "POST", body: JSON.stringify({ items }) }),
  taxonomies: (signal?: AbortSignal) => request<{ tags: Taxonomy[]; categories: Taxonomy[] }>("/api/admin/taxonomies", { signal }),
  deleteCategory: (id: number) => request<{ affectedPosts: number }>(`/api/admin/categories/${id}`, { method: "DELETE", body: "{}" }),
};
export interface ModelSaveInput { protocol: string; baseUrl: string; apiKey?: string; modelId?: string; reasoning?: string; contextLength?: number; maxOutputTokens?: number; }
export const modelsApi = {
  get: (signal?: AbortSignal) => request<{ config: ModelConfig | null }>("/api/admin/model-config", { signal }),
  list: (input: ModelSaveInput, signal?: AbortSignal) => request<{ items: ModelItem[] }>("/api/admin/model-config/models", { method: "POST", body: JSON.stringify(input), signal }),
  save: (input: ModelSaveInput) => request<{ config: ModelConfig }>("/api/admin/model-config", { method: "PUT", body: JSON.stringify(input) }),
};
export type { User };
