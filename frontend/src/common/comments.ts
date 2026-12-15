export interface Comment {
  id: number; parentId: number | null; rootId: number; author: string; avatar: string | null; profileUrl: string | null;
  content: string; createdAt: string; likes: number; liked: boolean;
}
export type Order = 'asc' | 'desc' | 'hot';
export interface Comments {
  items: Comment[]; total: number; page: number; hasMore: boolean; requireLogin: boolean; needsSetup: boolean; oauthConfigured?: boolean;
  viewer: { displayName: string; login: string; avatarUrl: string | null; profileUrl: string | null } | null;
}
export interface ManagedComment extends Omit<Comment,'liked' | 'rootId'> {
  version: number; article: string; path: string; login: string | null; status: 'pending' | 'approved' | 'spam';
  ip: string | null;
  parentAuthor: string | null; parentExcerpt: string | null; parentStatus: ManagedComment['status'] | null;
}
