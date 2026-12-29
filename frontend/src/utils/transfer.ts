import { maxArchiveBytes, type ContentArchive } from '../common/transfer';
import { beijingDateTime } from './siteTime';

function archiveFile(data: ContentArchive, suffix = '') {
  const name = `honoblog-${beijingDateTime(data.exportedAt).slice(0, 10)}${suffix}.json`;
  return new File([JSON.stringify(data)], name, { type: 'application/json' });
}

/** 按完整记录拆分，每份文件都能单独预览和导入。 */
export function archiveFiles(data: ContentArchive, limit = maxArchiveBytes): File[] {
  const file = archiveFile(data);
  if (file.size <= limit) return [file];

  const files: File[] = [];
  const empty = (): ContentArchive => ({ ...data, about: null, posts: [], friends: [], projects: [] });
  let part = { ...empty(), about: data.about };
  let bytes = archiveFile(part).size;
  const encoder = new TextEncoder();
  for (const kind of ['posts', 'friends', 'projects'] as const) {
    for (const row of data[kind]) {
      const size = encoder.encode(JSON.stringify(row)).length;
      if (bytes + size + Number(part[kind].length > 0) > limit) {
        files.push(archiveFile(part, `-${files.length + 1}`));
        part = empty();
        bytes = archiveFile(part).size;
      }
      if (bytes + size > limit) throw new Error('单条内容超过导入上限，请缩小内容后再导出。');
      bytes += size + Number(part[kind].length > 0);
      part[kind].push(row);
    }
  }
  files.push(archiveFile(part, `-${files.length + 1}`));
  return files;
}
