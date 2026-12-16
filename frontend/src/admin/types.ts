export type Role = "admin" | "user";
export interface User { id: number; role: Role; login: string; displayName: string; avatarUrl: string | null; profileUrl: string | null; }
export interface MeResponse { needsSetup: boolean; user: User | null; }
export interface Taxonomy { id: number; name: string; slug: string; }
export interface Post {
  id: number; slug: string; title: string; summary: string | null; cover: string | null;
  contentMarkdown: string; contentText: string; contentHtml: string; wordCount: number;
  readingMinutes: number; status: "draft" | "published"; date: string; lastMod: string | null;
  sticky: number; comments: boolean; createdAt: string; updatedAt: string; deletedAt: string | null;
  version: number; tags: Taxonomy[]; categories: Taxonomy[];
}
export interface PostListItem extends Post { ip: string | null }
export interface PostPayload {
  slug: string; title: string; summary: string | null; cover: string | null;
  contentMarkdown: string; date: string; lastMod?: string | null; sticky: number;
  comments: boolean; tags: { name: string; slug?: string }[]; categories: { name: string; slug?: string }[];
}
export type Protocol = "openai" | "openai-responses" | "anthropic" | "gemini";
export interface ModelItem { id: string; contextLength: number | null; }
export interface ModelConfig { protocol: Protocol; baseUrl: string; modelId: string; reasoning: "auto" | "low" | "medium" | "high"; contextLength: number; maxOutputTokens: number; hasApiKey: boolean; }
