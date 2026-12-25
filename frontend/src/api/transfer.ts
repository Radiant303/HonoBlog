import type { ContentArchive, ImportReport } from '../common/transfer';
import { request } from './request';

export const transfer = {
  download: (sections: string[], signal: AbortSignal) =>
    request<ContentArchive>('/api/admin/data/export?include=' + sections.join(','), { signal }),
  preview: (body: string, signal: AbortSignal) =>
    request<ImportReport>('/api/admin/data/preview', { method: 'POST', body, signal }),
  apply: (body: string, previewId: string, signal: AbortSignal) =>
    request<ImportReport>('/api/admin/data/import', {
      method: 'POST', body, signal, headers: { 'x-import-preview': previewId },
    }),
};
