import type { SiteSettings } from './types';
export type LinkKind = 'projects' | 'friends';
export interface LinkDraft {title:string;description:string;link:string;image:string;sortOrder:number;visible:boolean;version?:number}
export interface LinkRecord extends LinkDraft {id:number;version:number}
export interface AboutForm { title:string; description:string; contentMarkdown:string; comments:boolean; version:number }
export interface OAuthStatus { configured:boolean; clientId:string|null; callbackUrl:string|null; hasClientSecret:boolean; source:'database'|'environment'|null }
export interface OAuthForm { clientId:string; clientSecret:string; callbackUrl:string }
export interface SiteConfiguration { settings:Required<SiteSettings>; version:number; oauth:OAuthStatus }
