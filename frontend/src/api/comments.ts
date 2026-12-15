import type { Comments, Order } from '../common/comments';
import { json, request } from './request';

export const commentsApi = {
  list: (path: string, order: Order, page: number, signal: AbortSignal) =>
    request<Comments>(`/api/comments?${new URLSearchParams({path,order,page:String(page)})}`, { signal }),
  submit: (path: string, content: string, parentId: number | null) =>
    request<{status:'approved'|'pending'}>('/api/comments',json('POST',{ path, content, parentId })),
  like: (id: number, liked: boolean, signal: AbortSignal) =>
    request<{ liked: boolean; likes: number }>(`/api/comments/${id}/like`, { ...json('PUT', { liked }), signal }),
  login: (path: string) => request<{authorizationUrl:string}>('/api/auth/github',json('POST',{returnTo:`${path}#comments`})),
  logout: () => request('/api/auth/logout',json('POST',{})),
};
