import type { PostWriteService } from "../src/services/posts/write";
import type { SiteImportService } from "../src/services/site";
import { defaultSiteSettings } from "../src/common/site";
import { postInput, seedSamples } from "./helpers";

export const richMarkdown = `# 一级标题

这是一段**正文**，包含 ||hide content||、[外部链接](https://example.com) 和数学 $a^2+b^2=c^2$。

## 代码块

\`\`\`ts
const message = "你好，代码";
console.log(message);
const deliberatelyLongCodeLine = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
\`\`\`

## 表格

| 项目 | 状态 |
| :--- | ---: |
| 首屏 | 已接通 |

| 第一列 | 第二列 | 第三列 | 第四列 | 第五列 | 第六列 |
| --- | --- | --- | --- | --- | --- |
| 很长的表格内容用于验证容器横向滚动 | LongTableContentWithoutBreaking | 很长的表格内容用于验证容器横向滚动 | LongTableContentWithoutBreaking | 很长的表格内容用于验证容器横向滚动 | LongTableContentWithoutBreaking |

## 图片

![示例替代文本](/favicon.svg "示例图注")

## 受控嵌入

::bilibili{id="BV1xx411c7XX"}

::youtube{id="dQw4w9WgXcQ"}

::codepen{id="abcdef" author="example"}

<iframe src="https://evil.example"></iframe><script>alert(1)</script>
`;

export async function seedSiteSamples(write: PostWriteService, site: SiteImportService): Promise<void> {
  await seedSamples(write);
  for (let index = 1; index <= 12; index++) {
    await write.createPublished(postInput({ slug: `paged-${String(index).padStart(2, "0")}`,
      title: `分页文章 ${String(index).padStart(2, "0")}`,
      summary: `第 ${index} 篇用于验证分页与置顶的隔离文章。`,
      contentMarkdown: `第 ${index} 篇公开正文。\n\n${index === 12 ? "包含公开搜索词：银杏。" : "普通的记录内容。"}`,
      date: index === 2 || index === 3 ? "2026-02-01T00:00:00.000Z" : `2026-01-${String(13 - index).padStart(2, "0")}T00:00:00.000Z`,
      sticky: index === 2 || index === 3 ? 9 : index === 1 ? 5 : 0,
      tags: [{ name: "记录", slug: "notes" }], categories: [{ name: "随笔", slug: "notes" }] }));
  }
  await write.createPublished(postInput({ slug: "markdown-sample", title: "Markdown 排版示例",
    summary: "验证标题、代码、表格、数学、图注与安全嵌入。", contentMarkdown: richMarkdown,
    date: "2026-12-10T00:00:00.000Z", tags: [{ name: "排版", slug: "typography" }],
    categories: [{ name: "教程", slug: "guide" }] }));
  await write.createPublished(postInput({ slug: "expired-sample", title: "一篇旧文章",
    summary: "这篇文章需要过期提示。", contentMarkdown: "旧文章的正文仍然可读。", date: "2026-11-01T00:00:00.000Z" }));
  await write.createDraft(postInput({ slug: "private-typography", title: "私有排版", contentMarkdown: "不可公开。",
    date: "2026-12-11T00:00:00.000Z", tags: [{ name: "私有排版", slug: "private-typography" }] }));
  await site.importAbout({ title: "关于本站", description: "关于这个小小站点。", contentMarkdown: "## 关于本站\n\n这里记录公开的自述。\n\n## 关于作者\n\n一位喜欢写作的作者。\n\n## 致谢\n\n感谢每一位读者。" });
  site.importLinks("projects", [
    { title: "公开项目", description: "一个真实导入的项目。", link: "https://example.com/project", sortOrder: 10 },
    { title: "隐藏项目", description: "不应公开。", link: "https://example.com/private-project", visible: false },
  ]);
  site.importLinks("friends", [
    { title: "示例朋友", description: "朋友的公开介绍。", link: "https://example.com/friend", sortOrder: 5 },
    { title: "隐藏朋友", description: "不应公开。", link: "https://example.com/private-friend", visible: false },
  ]);
  site.saveSettings({ ...defaultSiteSettings, title: "雾屿笔记", author: "Hanbing", avatar: "/images/prototype-avatar.webp",
    subtitle: "A static blog template built with Hono and Vue.", heroName: "Hanbing", heroBio: "A static blog template built with Hono and Vue.",
    heroDescription: "Clean, Cute, Fast.", heroQuote: "当第一颗卫星飞向大气层外，我们便以为自己终有一日会征服宇宙。", startTime: "2024-04-14T00:00:00.000Z",
    description: "隔离样本站点，不写入开发或生产库。", keywords: ["测试", "博客", "公开文章"],
    social: [{ name: "GitHub", url: "https://github.com/", icon: "icon-github", color: "rgb(24, 23, 23)" },
      { name: "X", url: "https://x.com/", icon: "icon-x", color: "rgb(36, 46, 54)" },
      { name: "Email", url: "mailto:hello@example.com", icon: "icon-mail", color: "rgb(212, 70, 56)" }] });
}
