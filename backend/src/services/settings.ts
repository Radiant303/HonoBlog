import { defaultSiteSettings, type PublicSiteSettings, type Signature } from '../common/site';
import { assertInteger, assertText } from '../utils/text';
import { booleanField, invalid, isoDate, objectFields } from '../utils/validation';

export function urlField(value: unknown, label: string, image=false) {
  const raw = assertText(value,label,2048);
  if (image && /^\/(?!\/)/.test(raw) && !raw.includes('\\')) return raw;
  try {
    const url = new URL(raw);
    if (['https:','http:'].includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch { /* Report a field error below. */ }
  return invalid(`${label}必须是有效的 HTTP(S) 地址。`);
}
function signature(input:unknown):Signature {
  const {mode,paths} = objectFields(input,['mode','paths']);
  if (!Array.isArray(paths) || paths.length>256 || JSON.stringify(paths).length>131072) invalid('签名过大。');
  if (mode==='auto' && !paths.length) return {mode,paths:[]};
  if ((mode!=='draw' && mode!=='upload') || !paths.length) invalid('请提供 1–256 条签名笔迹。');
  return { mode, paths: paths.map(row => {
    const {d,width,filled,duration} = objectFields(row,['d','width','filled','duration']);
    if (typeof d!=='string' || !/^[Mm][MmZzLlHhVvCcSsQqTtAa0-9eE.,+\s-]+$/.test(d) || !/\d/.test(d) ||
        typeof width!=='number' || !(width>0 && width<=100)) invalid('签名路径或线宽无效。');
    return {d,width,filled:booleanField(filled,'填充状态'),duration:assertInteger(duration,'笔迹时长',1,600000)};
  }) };
}
export function validateSettings(input: unknown):PublicSiteSettings {
  const s = objectFields(input,Object.keys(defaultSiteSettings));
  const text = (key:string,max=500) => assertText(s[key],key,max,0);
  const image = (v:unknown) => v==='' || v===null ? null : urlField(v,'图片',true);
  const reward = objectFields(s.reward,['wechat','alipay']);
  const language=text('language'), accent=text('accent'), twitter=text('twitter',30).replace(/^@/,'');
  if (!['zh-CN','en-US'].includes(language)) invalid('语言无效。');
  if (!['random','#F55555','#0396FF','#FB7287','#F072B6','#9F44D3','#32CCBC'].includes(accent)) invalid('强调色无效。');
  if (twitter && !/^\w{1,15}$/.test(twitter)) invalid('Twitter ID 无效。');
  if (!Array.isArray(s.keywords) || s.keywords.length>20 || !Array.isArray(s.social) || s.social.length>20) invalid('关键词或社交链接过多。');
  const url = s.url===null || s.url==='' ? null : urlField(s.url,'站点地址').replace(/\/$/,'');
  if (url && new URL(url).origin!==url) invalid('站点地址请填写站点根地址。');
  return {
    title:assertText(s.title,'站点名称',80),subtitle:text('subtitle'),description:text('description',2000),author:assertText(s.author,'作者名称',40),
    url,avatar:image(s.avatar) ?? defaultSiteSettings.avatar,footer:text('footer'),startTime:isoDate(s.startTime),language,twitter,accent,
    pageSize:assertInteger(s.pageSize,'每页文章数',1,50),signature:signature(s.signature),
    keywords:s.keywords.map(v=>assertText(v,'关键词',60)),grayDays:booleanField(s.grayDays,'特殊日期灰度'),reduceMotion:booleanField(s.reduceMotion,'减少动效'),
    heroName:text('heroName',80),heroBio:text('heroBio'),heroDescription:text('heroDescription'),heroQuote:text('heroQuote'),hitokoto:booleanField(s.hitokoto,'一言'),
    social:s.social.map(v=>{
      const {name,url,icon,color}=objectFields(v,['name','url','icon','color']);
      if (icon && (typeof icon!=='string'||!/^icon-[a-z0-9-]+$/i.test(icon))) invalid('社交图标格式无效。');
      if (color && (typeof color!=='string'||!/^#[\da-f]{3,8}$|^rgb\([\d ,]+\)$/i.test(color))) invalid('图标颜色无效。');
      return { name:assertText(name,'社交入口',40),url:typeof url==='string' && /^mailto:[^\s?]+@[^\s?]+$/i.test(url)?url:urlField(url,'社交链接'),
        ...(icon?{icon:String(icon)}:{}),...(color?{color:String(color)}:{}) };
    }),
    friendsApplication:text('friendsApplication',3000), reward:{wechat:image(reward.wechat),alipay:image(reward.alipay)},
    requireLogin:booleanField(s.requireLogin,'强制登录'),moderateComments:booleanField(s.moderateComments,'评论审核'),friendsComments:booleanField(s.friendsComments,'友链评论'),
  };
}
