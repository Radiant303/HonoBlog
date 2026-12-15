export type ReviewStatus = "approved" | "spam" | "deleted";
export type CommentOrder = "asc" | "desc" | "hot";
export interface CommentFilters {
  page: number; pageSize: number; author: string; article: string; content: string;
  status: string; from: string; to: string;
}
export interface CommentRow {
  id: number; parentId: number | null; author: string; avatar: string | null;
  profileUrl: string | null; content: string; createdAt: string; likes: number;
}
export interface ReviewRow extends CommentRow {
  version: number; status: "pending" | "approved" | "spam";
  login: string | null; article: string; path: string; ip: string | null;
  parentAuthor: string | null; parentExcerpt: string | null; parentStatus: ReviewRow["status"] | null;
}
