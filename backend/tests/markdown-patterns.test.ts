import { expect, test } from "bun:test";
import { countWords, markdownToText, renderMarkdown } from "@honoblog/markdown";
import { isLetterOrNumber } from "@honoblog/markdown/characters";

test("字母和数字按 Unicode 类别判断，排除连接符、组合标记和表情", () => {
  for (const character of ["汉", "𠀀", "文", "Ж", "é", "٣", "Ⅲ", "²"]) {
    expect(isLetterOrNumber(character)).toBe(true);
  }
  for (const character of ["", "_", "-", "\u0301", "🙂", "\ud800"]) {
    expect(isLetterOrNumber(character)).toBe(false);
  }
});

test("YouTube 视频编号去除首尾空白后只接受 6～30 个允许的字符", async () => {
  for (const id of ["  a_1-bC  ", "a".repeat(30)]) {
    const { html } = await renderMarkdown(`::youtube{id="${id}"}`);
    expect(html).toContain(`youtube-nocookie.com/embed/${id.trim()}"`);
  }
  for (const id of ["a_1-b", "a".repeat(31), "a/1-bC", "示例1234", "aK1234"]) {
    const { html } = await renderMarkdown(`::youtube{id="${id}"}`);
    expect(html).not.toContain("<iframe");
  }
});

test("Bilibili 视频编号区分 BV 的大小写，后面必须有 10 位且不能包含短横线", async () => {
  const video = await renderMarkdown('::bilibili{id="BV123456789_"}');
  expect(video.html).toContain("bvid=BV123456789_");
  for (const id of ["bv123456789_", "BV123456789", "BV12345678901", "BV123456789-"]) {
    const { html } = await renderMarkdown(`::bilibili{id="${id}"}`);
    expect(html).not.toContain("<iframe");
  }
});

test("CodePen 分别校验作品编号和作者，作者无效时仍展示作品", async () => {
  const longestId = "a".repeat(100);
  const longestAuthor = "b".repeat(80);
  const valid = await renderMarkdown(`::codepen{id="${longestId}" author="${longestAuthor}"}`);
  expect(valid.html).toContain(`codepen.io/${longestAuthor}/embed/${longestId}`);
  for (const author of ["", "bad/name", longestAuthor + "b"]) {
    const { html } = await renderMarkdown(`::codepen{id="a" author="${author}"}`);
    expect(html).toContain("codepen.io/anonymous/embed/a");
  }
  for (const id of ["", "a/b", longestId + "a"]) {
    const { html } = await renderMarkdown(`::codepen{id="${id}" author="a_1-b"}`);
    expect(html).not.toContain("<iframe");
  }
});

test("双竖线只隐藏同一行中的非空片段，保留相邻片段和两侧正文", async () => {
  const { html } = await renderMarkdown("前||甲||||乙||后");
  expect(html).toContain("前<span");
  expect(html).toContain(">甲</span><span");
  expect(html).toContain(">乙</span>后");
  for (const source of ["||||", "||甲|乙||", "||甲\n乙||", "||结局", "结局||"]) {
    expect((await renderMarkdown(source)).html).toBe(`<p>${source}</p>`);
  }
});

test("连续的竖线允许从中间开始匹配，前面的无效标记不会吞掉下一段", async () => {
  const overlap = await renderMarkdown("|||结局||");
  expect(overlap.html).toContain('<p>|<span class="spoiler"');
  const invalid = await renderMarkdown("||甲|乙||结局||");
  expect(invalid.html).toContain('<p>||甲|乙<span class="spoiler"');
  expect(invalid.html).toContain(">结局</span>");
});

test("带有语言名的代码类名通过清洗，空语言名和非前缀类名被移除", async () => {
  const { html } = await renderMarkdown('<code class="language-ts language- not-language-js">示例</code>');
  expect(html).toContain('<code class="language-ts">示例</code>');
});

test("只有完整的 HTTP 和 HTTPS 协议前缀会添加外链标记", async () => {
  for (const url of ["http://example.org", "https://example.org"]) {
    const { html } = await renderMarkdown(`[文章](${url})`);
    expect(html).toContain('target="_blank" rel="noopener noreferrer"');
    expect(html).toContain("icon-external-link");
  }
  for (const url of ["/posts/example", "//example.org", "http:/example.org", "mailto:a@example.org"]) {
    const { html } = await renderMarkdown(`[文章](${url})`);
    expect(html).not.toContain('target="_blank"');
    expect(html).not.toContain("icon-external-link");
  }
});

test("一级和六级标题都有锚点，七个井号仍按正文显示", async () => {
  const { html } = await renderMarkdown("# 一级\n\n###### 六级\n\n####### 七级");
  expect(html).toContain('class="heading-anchor" href="#一级"');
  expect(html).toContain('class="heading-anchor" href="#六级"');
  expect(html).toContain("<p>####### 七级</p>");
});

test("纯文本统一换行并合并多余空行，保留代码缩进和尾部空格", async () => {
  const { text } = await renderMarkdown("- 甲\r- 乙\r\n\r\n\r\n\r\n丙");
  expect(text).toBe("- 甲\n- 乙\n\n丙");
  const value = "\r\n\r  甲\r乙\n\n\n丙  \n\n";
  expect(markdownToText({ type: "root", children: [{ type: "code", value }] })).toBe("  甲\n乙\n\n丙  ");
  expect(markdownToText({ type: "root", children: [{ type: "code", value: "\n\n\n" }] })).toBe("");
  expect(markdownToText({ type: "root", children: [{ type: "code", value: "甲\n \n乙" }] })).toBe("甲\n \n乙");
});

test("汉字、假名和韩文逐字统计，相邻的其他文字按词统计", () => {
  expect(countWords("")).toBe(0);
  expect(countWords("文章")).toBe(2);
  expect(countWords("あア한글")).toBe(4);
  expect(countWords("Vue𠀀React")).toBe(3);
  expect(countWords("🚀，。")).toBe(0);
});

test("重音字母和非十进制数字可以组成单词，标点和组合标记会分词", () => {
  expect(countWords("é٣Ⅳ")).toBe(1);
  expect(countWords("é，٣🚀Ⅳ")).toBe(3);
  expect(countWords("e\u0301clair")).toBe(2);
});

test("一个连接符可连接两段字母或数字，连续连接符会分词", () => {
  expect(countWords("don't l’été key_1 Vue-3")).toBe(4);
  expect(countWords("Vue--3 a_-b")).toBe(4);
  expect(countWords("_前- 后'")).toBe(2);
  expect(countWords("’_-")).toBe(0);
});
