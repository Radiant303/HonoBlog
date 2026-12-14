import type { Overview, Range } from '../common/overview';
import { request } from './request';

export function getOverview(range:Range, signal:AbortSignal) {
  return request<Overview>(`/api/admin/overview?range=${range}`,{signal});
}
