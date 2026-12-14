export interface SocialLink {
  name: string;
  url: string;
  icon?: string;
  color?: string;
}

export interface PublicSiteSettings {
  title: string;
  subtitle: string;
  description: string;
  url: string | null;
  author: string;
  avatar: string | null;
  keywords: string[];
  footer: string;
  startTime: string;
  social: SocialLink[];
  heroName: string;
  heroBio: string;
  heroDescription: string;
  heroQuote: string;
  hitokoto: boolean;
  reward: { alipay: string | null; wechat: string | null };
  friendsApplication: string;
}

export const defaultSiteSettings: PublicSiteSettings = {
  title: "HonoBlog",
  subtitle: "记录技术，也记录生活",
  description: "一个关于技术、学习与生活的独立博客。",
  url: null,
  author: "HonoBlog",
  avatar: "/images/hanbing.jpg",
  keywords: ["博客", "技术", "生活"],
  footer: "用文字记录每一次思考。",
  startTime: "2024-04-14T00:00:00.000Z",
  social: [],
  heroName: "",
  heroBio: "",
  heroDescription: "",
  heroQuote: "",
  hitokoto: true,
  reward: { alipay: null, wechat: null },
  friendsApplication: "欢迎交换友链。请先在贵站添加本站链接，再留下站点名称、地址、头像与简介。",
};

export interface PublicPage {
  slug: string;
  title: string;
  description: string | null;
  comments: boolean;
  contentHtml: string;
  updatedAt: string;
}

export interface PublicLink {
  title: string;
  description: string | null;
  link: string;
  image: string | null;
}

export interface SiteImportLink {
  title: string;
  description?: string | null;
  link: string;
  image?: string | null;
  visible?: boolean;
  sortOrder?: number;
}
