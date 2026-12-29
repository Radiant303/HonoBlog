import siteDefaults from "../../../shared/site-defaults.json";

export interface SocialLink {
  /** 社交入口名称，去除首尾空白后为 1～40 字，无默认值。 */
  name: string;
  /** 社交入口地址，使用 HTTP(S) 地址或 mailto: 邮箱地址，无默认值。 */
  url: string;
  /** 可选的图标类名，非空时须为 icon- 开头的字母、数字或连字符组合，省略时不返回该字段。 */
  icon?: string;
  /** 可选的图标颜色，非空时须为十六进制颜色或 rgb() 颜色，省略时不返回该字段。 */
  color?: string;
}

export interface SignaturePath {
  /** SVG 路径命令字符串，须以 M 或 m 开头，只含受支持的路径指令和数值。 */
  d: string;
  /** 线条宽度，必须大于 0 且不超过 100。 */
  width: number;
  /** 是否填充路径内部区域，无默认值。 */
  filled: boolean;
  /** 笔迹动画时长，单位为毫秒，取值为 1～600,000 的整数。 */
  duration: number;
}

export interface Signature {
  /** 签名模式；auto 只接受空笔迹列表，draw 和 upload 要求 1～256 条笔迹。 */
  mode: 'auto' | 'draw' | 'upload';
  /** 签名笔迹最多 256 条，JSON 序列化后的字符串长度上限为 131,072。 */
  paths: SignaturePath[];
}

export type LinkKind = 'friends' | 'projects';

export interface ManagedLink extends PublicLink {
  /** 记录编号，新建时由数据库生成。 */
  id: number;
  /** 是否在公开页面展示，默认 true。 */
  visible: boolean;
  /** 排序权重，取值为 -1,000,000～1,000,000 的整数，默认 0。 */
  sortOrder: number;
  /** 乐观锁版本号，数据库默认从 1 开始，更新后递增。 */
  version: number;
}

export interface PublicSiteSettings {
  /** 每页文章数，默认 10，范围是 1～50 的整数。 */
  pageSize: number;
  /** 界面语言，默认 zh-CN，只支持 zh-CN 或 en-US。 */
  language: string;
  /** X 平台用户名，默认空字符串；去掉开头的 @ 后须为 1～15 位字母、数字或下划线，留空表示不展示。 */
  twitter: string;
  /** 特殊日期是否启用灰度模式，默认 true。 */
  grayDays: boolean;
  /** 是否减少界面动效，默认 false。 */
  reduceMotion: boolean;
  /** 强调色设置，默认 random；也可使用设置校验器允许的预设色值。 */
  accent: string;
  /** 签名配置，默认 auto 模式和空笔迹列表。 */
  signature: Signature;
  /** 站点名称，默认 HonoBlog，范围是 1～80 字。 */
  title: string;
  /** 站点描述，默认为默认简介，长度不超过 2000 字，允许空字符串。 */
  description: string;
  /** 站点根地址，默认 null；填写时须为不含路径的 HTTP(S) 源地址，保存时不带末尾斜杠。 */
  url: string | null;
  /** 作者名称，默认 Hanbing，范围是 1～40 字。 */
  author: string;
  /** 头像地址，默认 /images/hanbing.jpg；校验时空值会回退到默认头像，也可使用根相对路径。 */
  avatar: string | null;
  /** 页脚文字，默认为默认页脚文案，长度不超过 500 字，允许空字符串。 */
  footer: string;
  /** 站点创建时间，必须是规范化的 ISO 时间字符串，默认见 defaultSiteSettings。 */
  startTime: string;
  /** 社交入口列表，默认空列表，最多 20 项。 */
  social: SocialLink[];
  /** 首页主视觉名称，默认空字符串，长度不超过 80 字。 */
  heroName: string;
  /** 首页主视觉简介，默认空字符串，长度不超过 500 字。 */
  heroBio: string;
  /** 首页主视觉描述，默认空字符串，长度不超过 500 字。 */
  heroDescription: string;
  /** 首页主视觉引言，默认空字符串，长度不超过 500 字。 */
  heroQuote: string;
  /** 是否启用一言内容，默认 true。 */
  hitokoto: boolean;
  /** 赞赏码图片配置，两个键都必须提供，图片地址允许为 null，默认均为 null。 */
  reward: { alipay: string | null; wechat: string | null };
  /** 友链申请说明，默认见 defaultSiteSettings，长度不超过 3000 字，允许空字符串。 */
  friendsApplication: string;
  /** 评论是否要求登录，默认 true。 */
  requireLogin: boolean;
  /** 新评论是否默认进入审核，默认 true。 */
  moderateComments: boolean;
  /** 友链页面是否开放评论，默认 true。 */
  friendsComments: boolean;
}

export const defaultSiteSettings: PublicSiteSettings = {
  title: "HonoBlog",
  description: "一个关于技术、学习与生活的独立博客。",
  url: null,
  author: siteDefaults.author,
  pageSize: 10, language: 'zh-CN', twitter: '', grayDays: true, reduceMotion: false, accent: 'random',
  signature: { mode: 'auto', paths: [] },
  avatar: siteDefaults.avatar,
  footer: "用文字记录每一次思考。",
  startTime: siteDefaults.startTime,
  social: [],
  heroName: "",
  heroBio: "",
  heroDescription: "",
  heroQuote: "",
  hitokoto: true,
  reward: { alipay: null, wechat: null },
  requireLogin: true, moderateComments: true, friendsComments: true,
  friendsApplication: "欢迎交换友链。请先在贵站添加本站链接，再留下站点名称、地址、头像与简介。",
};

export interface PublicPage {
  /** 页面标识，公开页面查询使用固定 slug，无默认值。 */
  slug: string;
  /** 页面标题，管理端保存时限制为 1～200 字。 */
  title: string;
  /** 页面描述，管理端保存时不超过 1000 字，未填写时为 `null`。 */
  description: string | null;
  /** 是否开放评论，初始化导入关于页时默认 `false`。 */
  comments: boolean;
  /** 已渲染并清洗的 HTML 正文，非纯文本字符串。 */
  contentHtml: string;
  /** 最后更新时间，使用规范化 ISO 时间字符串。 */
  updatedAt: string;
}

export interface PublicLink {
  /** 展示名称，保存时限制为 1～100 字。 */
  title: string;
  /** 简介，未填写时为 `null`，管理端保存时限制为不超过 500 字。 */
  description: string | null;
  /** 目标链接，使用有效的 HTTP(S) 地址。 */
  link: string;
  /** 封面或头像地址，未设置时为 `null`。 */
  image: string | null;
}

export interface SiteImportLink {
  /** 导入项名称，去除首尾空白后为 1～100 字。 */
  title: string;
  /** 可选简介，省略或为 null 时存为 null。 */
  description?: string | null;
  /** 目标链接，使用有效的 HTTP(S) 地址。 */
  link: string;
  /** 可选图片地址，省略或为 null 时存为 null。 */
  image?: string | null;
  /** 是否公开展示，默认 true，只有显式传入 false 才隐藏。 */
  visible?: boolean;
  /** 排序权重，取值为 -1,000,000～1,000,000 的整数，默认 0。 */
  sortOrder?: number;
}
