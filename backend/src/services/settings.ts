import { defaultSiteSettings, type PublicSiteSettings, type Signature, type SignaturePath, type SocialLink } from '../common/site';
import {
  asciiLower, assertInteger, assertText, isAsciiAlphanumeric, isAsciiDigit, isAsciiWordChar, isHexadecimal, removeSuffix,
} from '../utils/text';
import { booleanField, invalid, isoDate, objectFields } from '../utils/validation';

/**
 * 校验链接字段并返回规范化地址。
 * @param value 待校验值，字符串去除首尾空白后最长 2048 字。
 * @param label 错误消息中使用的字段名称。
 * @param allowRelative 是否允许以单个 / 开头且不含反斜杠的根相对路径，默认 false。
 * @returns HTTP(S) 规范化地址，或在允许时的根相对路径。
 * @throws {AppError} 值不是字符串、超长或不是有效地址时抛出 INVALID_ARGUMENT。
 */
export function urlField(value: unknown, label: string, allowRelative = false): string {
  const raw = assertText(value, label, 2048);
  if (allowRelative && raw.startsWith('/') && !raw.startsWith('//') && !raw.includes('\\')) return raw;
  try {
    const url = new URL(raw);
    const isHttp = ['https:', 'http:'].includes(url.protocol);
    if (isHttp && url.username === '' && url.password === '') return url.href;
  } catch {
    // URL 解析失败时统一走下方的字段错误，避免暴露解析器细节。
  }
  return invalid(`${label}必须是有效的 HTTP(S) 地址。`);
}

function isSignaturePath(value: unknown): value is string {
  if (typeof value !== 'string' || (value[0] !== 'M' && value[0] !== 'm')) return false;
  const commands = 'MmZzLlHhVvCcSsQqTtAa';
  const numberSymbols = 'eE.,+-';
  let hasDigit = false;
  for (const char of value) {
    if (isAsciiDigit(char)) hasDigit = true;
    else if (!commands.includes(char) && !numberSymbols.includes(char) && char.trim() !== '') return false;
  }
  return hasDigit;
}

function validateSignaturePath(input: unknown): SignaturePath {
  const { d, width, filled, duration } = objectFields(input, ['d', 'width', 'filled', 'duration']);
  const validWidth = typeof width === 'number' && Number.isFinite(width) && width > 0 && width <= 100;
  if (!isSignaturePath(d) || !validWidth) {
    invalid('签名路径或线宽无效。');
  }
  return {
    d,
    width,
    filled: booleanField(filled, '填充状态'),
    duration: assertInteger(duration, '笔迹时长', 1, 600000),
  };
}

function validateSignature(input: unknown): Signature {
  const { mode, paths } = objectFields(input, ['mode', 'paths']);
  if (!Array.isArray(paths) || paths.length > 256 || JSON.stringify(paths).length > 131072) invalid('签名过大。');
  if (mode === 'auto' && paths.length === 0) return { mode, paths: [] };
  if ((mode !== 'draw' && mode !== 'upload') || paths.length === 0) invalid('请提供 1–256 条签名笔迹。');
  return { mode, paths: paths.map(validateSignaturePath) };
}

function optionalImageUrl(value: unknown): string | null {
  if (value === '' || value === null) return null;
  return urlField(value, '图片', true);
}

function isSocialIcon(value: unknown): boolean {
  const prefix = 'icon-';
  if (typeof value !== 'string' || asciiLower(value.slice(0, prefix.length)) !== prefix) return false;
  const name = value.slice(prefix.length);
  return name.length > 0 && Array.from(name).every(char => isAsciiAlphanumeric(char) || char === '-');
}

function isIconColor(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  if (value.startsWith('#')) {
    const digits = value.slice(1);
    return digits.length >= 3 && digits.length <= 8 && isHexadecimal(digits);
  }
  if (asciiLower(value.slice(0, 4)) !== 'rgb(' || !value.endsWith(')')) return false;
  const components = value.slice(4, -1);
  return components.length > 0 && Array.from(components).every(char => isAsciiDigit(char) || char === ' ' || char === ',');
}

function isSocialMailLink(value: unknown): value is string {
  const prefix = 'mailto:';
  if (typeof value !== 'string' || asciiLower(value.slice(0, prefix.length)) !== prefix) return false;
  const address = value.slice(prefix.length);
  const separator = address.indexOf('@', 1);
  if (separator < 0 || separator === address.length - 1) return false;
  return !address.includes('?') && Array.from(address).every(char => char.trim() !== '');
}

function validateSocialLink(input: unknown): SocialLink {
  const { name, url, icon, color } = objectFields(input, ['name', 'url', 'icon', 'color']);
  if (icon && !isSocialIcon(icon)) invalid('社交图标格式无效。');
  if (color && !isIconColor(color)) invalid('图标颜色无效。');
  const socialName = assertText(name, '社交入口', 40);
  const link = isSocialMailLink(url) ? url : urlField(url, '社交链接');
  return {
    name: socialName,
    url: link,
    ...(icon ? { icon: String(icon) } : {}),
    ...(color ? { color: String(color) } : {}),
  };
}

/**
 * 校验完整站点设置并转换为可保存的公开配置。
 * @param input 包含全部设置字段的对象，未知字段会被拒绝。
 * @returns 字段均已规范化且带类型约束的站点设置。
 * @throws {AppError} 任一字段缺失或不符合长度、格式、枚举或数值约束时抛出 `INVALID_ARGUMENT`。
 */
export function validateSettings(input: unknown): PublicSiteSettings {
  const fields = objectFields(input, Object.keys(defaultSiteSettings));
  const readOptionalText = (key: string, maximum = 500) => assertText(fields[key], key, maximum, 0);
  const reward = objectFields(fields.reward, ['wechat', 'alipay']);
  const language = readOptionalText('language');
  const accent = readOptionalText('accent');
  const handle = readOptionalText('twitter', 30);
  const twitter = handle.startsWith('@') ? handle.slice(1) : handle;
  if (!['zh-CN', 'en-US'].includes(language)) invalid('语言无效。');
  if (!['random', '#F55555', '#0396FF', '#FB7287', '#F072B6', '#9F44D3', '#32CCBC'].includes(accent)) invalid('强调色无效。');
  if (twitter.length > 15 || !Array.from(twitter).every(isAsciiWordChar)) invalid('Twitter ID 无效。');

  const social = fields.social;
  if (!Array.isArray(social) || social.length > 20) invalid('社交链接最多可添加 20 个。');
  const siteUrl = fields.url === null || fields.url === '' ? null : removeSuffix(urlField(fields.url, '站点地址'), '/');
  if (siteUrl && new URL(siteUrl).origin !== siteUrl) invalid('站点地址请填写站点根地址。');

  return {
    title: assertText(fields.title, '站点名称', 80),
    description: readOptionalText('description', 2000),
    author: assertText(fields.author, '作者名称', 40),
    url: siteUrl,
    avatar: optionalImageUrl(fields.avatar) ?? defaultSiteSettings.avatar,
    footer: readOptionalText('footer'),
    startTime: isoDate(fields.startTime),
    language,
    twitter,
    accent,
    pageSize: assertInteger(fields.pageSize, '每页文章数', 1, 50),
    signature: validateSignature(fields.signature),
    grayDays: booleanField(fields.grayDays, '特殊日期灰度'),
    reduceMotion: booleanField(fields.reduceMotion, '减少动效'),
    heroName: readOptionalText('heroName', 80),
    heroBio: readOptionalText('heroBio'),
    heroDescription: readOptionalText('heroDescription'),
    heroQuote: readOptionalText('heroQuote'),
    hitokoto: booleanField(fields.hitokoto, '一言'),
    social: social.map(validateSocialLink),
    friendsApplication: readOptionalText('friendsApplication', 3000),
    reward: { wechat: optionalImageUrl(reward.wechat), alipay: optionalImageUrl(reward.alipay) },
    requireLogin: booleanField(fields.requireLogin, '强制登录'),
    moderateComments: booleanField(fields.moderateComments, '评论审核'),
    friendsComments: booleanField(fields.friendsComments, '友链评论'),
  };
}
