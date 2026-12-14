import { json, request } from './request';
import type { ManagedComment } from '../common/comments';
import type { Paged } from '../common/types';

export const reviewApi = {
  pending: () => request<{pending:number}>('/api/admin/comments/pending'),
  list: (params:URLSearchParams,signal:AbortSignal) => request<Paged<ManagedComment> & {pending:number}>(`/api/admin/comments?${params}`,{signal}),
  review: (items:ManagedComment[],status:string) => request<{updated:number;pending:number}>('/api/admin/comments/review',json('POST',{status,items:items.map(({id,version}) => ({id,version}))})),
};
