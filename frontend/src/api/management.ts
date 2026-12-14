import { request, json } from './request';
import type { Paged, SiteSettings } from '../common/types';
import type { AboutForm, LinkDraft, LinkKind, LinkRecord, OAuthForm, OAuthStatus, SiteConfiguration } from '../common/management';

export const management = {
  list: (kind:LinkKind,page:number,signal:AbortSignal) => request<Paged<LinkRecord>>(`/api/admin/${kind}?page=${page}&pageSize=24`,{signal}),
  saveLink: (kind:LinkKind,id:number,form:LinkDraft) => request(`/api/admin/${kind}${id?'/'+id:''}`,json(id?'PUT':'POST',form)),
  change: (kind:LinkKind,row:LinkRecord,remove=false) => request(`/api/admin/${kind}/${row.id}`,remove ? json('DELETE',{version:row.version}) : json('PATCH',{visible:!row.visible,version:row.version})),
  about: (signal:AbortSignal) => request<AboutForm>('/api/admin/pages/about',{signal}),
  saveAbout: (form:AboutForm) => request<AboutForm>('/api/admin/pages/about',json('PUT',form)),
  settings: (signal:AbortSignal) => request<SiteConfiguration>('/api/admin/settings',{signal}),
  saveSettings: (settings:SiteSettings,version:number) => request<Omit<SiteConfiguration,'oauth'>>('/api/admin/settings',json('PUT',{settings,version})),
  saveOAuth: (form:Omit<OAuthForm,'clientSecret'> & {clientSecret?:string}) => request<OAuthStatus>('/api/admin/oauth',json('PUT',form)),
};
