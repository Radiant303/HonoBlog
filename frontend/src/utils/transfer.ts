import { adminMessages as t } from "../common/i18n/admin";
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
      const rowBytes = encoder.encode(JSON.stringify(row)).length;
      let commaBytes = part[kind].length > 0 ? 1 : 0;
      if (bytes + commaBytes + rowBytes > limit) {
        files.push(archiveFile(part, `-${files.length + 1}`));
        part = empty();
        bytes = archiveFile(part).size;
        commaBytes = 0;
        if (bytes + rowBytes > limit) throw new Error(t.value.itemLimit);
      }
      bytes += commaBytes + rowBytes;
      part[kind].push(row);
    }
  }
  files.push(archiveFile(part, `-${files.length + 1}`));
  return files;
}
