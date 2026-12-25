import type { PostRecord, PublicTaxonomy } from './posts';
import type { ManagedLink } from './site';

export const exportSections = ['published', 'drafts', 'friends', 'projects', 'about'] as const;

// 跨站文件只携带内容。编号、版本、编辑来源和渲染结果由目标站生成。
export type TransferPost = Pick<PostRecord,
  'slug' | 'title' | 'summary' | 'cover' | 'contentMarkdown' | 'status' |
  'date' | 'lastMod' | 'sticky' | 'comments'
> & { tags: PublicTaxonomy[]; categories: PublicTaxonomy[] };

export type TransferLink = Pick<ManagedLink, 'title' | 'description' | 'link' | 'image' | 'visible' | 'sortOrder'>;
export type TransferAbout = Pick<TransferPost, 'title' | 'contentMarkdown' | 'comments'> & { description: string | null };

export interface ContentArchive {
  format: 'honoblog-content';
  version: 1;
  exportedAt: string;
  posts: TransferPost[];
  friends: TransferLink[];
  projects: TransferLink[];
  /** 未选择关于页或原站从未保存过关于页时为 null。 */
  about: TransferAbout | null;
}
