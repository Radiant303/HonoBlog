import type { Taxonomy } from './types';

export const maxArchiveBytes = 32 * 1024 * 1024;
export const transferLabels = { published: "publishedPosts", drafts: "drafts", friends: "friendLinks", projects: "projectList", about: "aboutPage" } as const;

export interface ContentArchive {
  format: 'honoblog-content';
  version: 1;
  exportedAt: string;
  posts: unknown[];
  friends: unknown[];
  projects: unknown[];
  about: unknown;
}

export interface SkippedItem {
  kind: 'posts' | 'friends' | 'projects' | 'about';
  title: string;
  key: string;
  reason: string;
  conflict?: { kind: 'tags' | 'categories'; existing: Taxonomy; incoming: Taxonomy };
}

export interface ImportReport {
  added: { published: number; drafts: number; friends: number; projects: number; about: number };
  publicCount: number;
  skipped: SkippedItem[];
  previewId: string;
}
