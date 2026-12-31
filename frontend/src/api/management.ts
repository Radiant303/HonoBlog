import { adminMessages as t } from "../common/i18n/admin";
import { request, json } from './request';
import { ApiRequestError } from '../common/api';
import type { Paged, SiteSettings } from '../common/types';
import type { AboutForm, LinkDraft, LinkKind, LinkRecord, OAuthForm, OAuthStatus, SiteConfiguration } from '../common/management';

// 保存会提交整份设置，缺失的分组不能直接用空值覆盖。
function checkedSettings<T extends Omit<SiteConfiguration, 'oauth'>>(data: T): T {
  const settings = data?.settings;
  const signature = settings?.signature;
  if (!settings || !Number.isSafeInteger(data.version) || data.version < 0 ||
      typeof settings.title !== 'string' || typeof settings.author !== 'string' ||
      !Array.isArray(settings.social) || settings.social.some(link => typeof link?.name !== 'string' || typeof link.url !== 'string') ||
      !settings.reward || typeof settings.reward !== 'object' || Array.isArray(settings.reward) ||
      !signature || !['auto', 'draw', 'upload'].includes(signature.mode) ||
      !Array.isArray(signature.paths) || signature.paths.some(path => typeof path?.d !== 'string')) {
    throw new ApiRequestError('INVALID_SETTINGS', t.value.invalidSettings);
  }
  return data;
}

export const management = {
  list: (kind:LinkKind,page:number,signal:AbortSignal) => request<Paged<LinkRecord>>(`/api/admin/${kind}?page=${page}&pageSize=24`,{signal}),
  saveLink: (kind:LinkKind,id:number,form:LinkDraft) => request(`/api/admin/${kind}${id?'/'+id:''}`,json(id?'PUT':'POST',form)),
  change: (kind:LinkKind,row:LinkRecord,remove=false) => request(`/api/admin/${kind}/${row.id}`,remove ? json('DELETE',{version:row.version}) : json('PATCH',{visible:!row.visible,version:row.version})),
  about: (signal:AbortSignal) => request<AboutForm & { contentHtml: string }>('/api/admin/pages/about',{signal}),
  saveAbout: (form:AboutForm) => request<AboutForm & { contentHtml: string }>('/api/admin/pages/about',json('PUT',form)),
  settings: async (signal:AbortSignal) => {
    const data = checkedSettings(await request<SiteConfiguration>('/api/admin/settings',{signal}));
    if (typeof data.oauth?.configured !== 'boolean') throw new ApiRequestError('INVALID_SETTINGS', t.value.invalidLogin);
    return data;
  },
  saveSettings: async (settings:SiteSettings,version:number) =>
    checkedSettings(await request<Omit<SiteConfiguration,'oauth'>>('/api/admin/settings',json('PUT',{settings,version}))),
  saveOAuth: (form:Omit<OAuthForm,'clientSecret'> & {clientSecret?:string}) => request<OAuthStatus>('/api/admin/oauth',json('PUT',form)),
};
