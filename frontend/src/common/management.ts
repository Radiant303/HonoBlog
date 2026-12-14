import type { SiteSettings } from './types';
export type LinkKind = 'projects' | 'friends';
export interface LinkDraft {title:string;description:string;link:string;image:string;sortOrder:number;visible:boolean;version?:number}
export interface LinkRecord extends LinkDraft {id:number;version:number}
export interface AboutForm { title:string; description:string; contentMarkdown:string; comments:boolean; version:number }
export interface SiteConfiguration { settings:Required<SiteSettings>; version:number; oauth:{configured:boolean;callbackUrl:string|null} }
