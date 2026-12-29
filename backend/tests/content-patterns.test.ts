import { expect, test } from "bun:test";
import { defaultSiteSettings } from "../src/common/site";
import { extractHeadings } from "../src/services/markdown";
import { normalizeBaseUrl } from "../src/services/models";
import { urlField, validateSettings } from "../src/services/settings";
import {
  asciiLower, isAsciiDigit, isAsciiWordChar, isDecimalInteger, isHexadecimal,
  normalizeDate, normalizeLineEndings, normalizePostSlug, slugifyTaxonomy,
} from "../src/utils/text";

test("ASCII 字符判断不接受空串、多字符、兼容字符和其他语言的数字", () => {
  expect(asciiLower("AİＫ𠀀Z")).toBe("aİＫ𠀀z");
  for (const value of ["0", "9"]) expect(isAsciiDigit(value)).toBe(true);
  for (const value of ["A", "a", "0", "_"]) expect(isAsciiWordChar(value)).toBe(true);
  for (const value of ["", "01", "-", "１", "٣", "é", "İ", "K"]) {
    expect(isAsciiDigit(value)).toBe(false);
    expect(isAsciiWordChar(value)).toBe(false);
  }
  expect(isHexadecimal("aF09")).toBe(true);
  for (const value of ["", "0xff", "ag", "７", "a "]) expect(isHexadecimal(value)).toBe(false);
});

test("日期要求完整年月日，带时间时必须指明时区，秒后最多保留 3 位小数", () => {
  for (const [input, expected] of [
    ["2024-02-29", "2024-02-29T00:00:00.000Z"],
    [" 2024-02-29T09:30Z ", "2024-02-29T09:30:00.000Z"],
    ["2024-02-29T09:30:05.12+08:00", "2024-02-29T01:30:05.120Z"],
    ["2024-02-29T00:00:00.1-02:30", "2024-02-29T02:30:00.100Z"],
    ["2024-02-29T00:00:00.123Z", "2024-02-29T00:00:00.123Z"],
  ] as const) expect(normalizeDate(input)).toBe(expected);
  for (const input of [
    "2023-02-29", "2024-2-29", "2024-02-29T09:30", "2024-02-29T09:30.12Z", "2024-02-29T09:30:00.1234Z",
    "2024-02-29T09:30:00.Z", "2024-02-29T09:30+0800", "2024-02-29T09:30Ztail", "2024-02-29T09:30ZT",
    "2024-02-29T09:30:00:Z", "2024-02-29T09:30:00.2.3Z", "2024-02-29-T09:30Z", "2024-02-29T09:30+8:00",
  ]) expect(() => normalizeDate(input)).toThrow();
});

test("文章地址和分类地址分别校验开头字符和边缘分隔符", () => {
  expect(normalizePostSlug("文章-1.2")).toBe("文章-1.2");
  expect(normalizePostSlug("Ｘ._~-１")).toBe("x._~-1");
  expect(normalizePostSlug("𠀀")).toBe("𠀀");
  expect(normalizePostSlug("٣文")).toBe("٣文");
  expect(normalizePostSlug("文".repeat(128))).toHaveLength(128);
  for (const value of ["-文章", "文章/1", "_a", "a?b", "a%2Fb", "a b", "😀", "文😀", "文".repeat(129)]) {
    expect(() => normalizePostSlug(value)).toThrow();
  }
  expect(slugifyTaxonomy("_a-b_")).toBe("a-b");
  expect(slugifyTaxonomy("a_b")).toBe("a_b");
  expect(slugifyTaxonomy("文___ ٣😀𠀀")).toBe("文___-٣𠀀");
  expect(slugifyTaxonomy("_--Ａ \t--😀-- 字_2--___")).toBe("a-字_2");
  expect(slugifyTaxonomy("___---")).toBe("");
  expect(normalizeLineEndings("a\r\r\nb\nc\rd")).toBe("a\n\nb\nc\nd");
  for (const value of ["0", "02", "1000"]) expect(isDecimalInteger(value)).toBe(true);
  for (const value of ["", "+2", "2e0", "2.0", "２", " 2", "2\n"]) expect(isDecimalInteger(value)).toBe(false);
});

test("目录提取要求标题层级一致，只解码支持的实体并保留多行正文", () => {
  const html = '<h1 id="a&amp;b"> <i>A</i>\n&#65;&#x41;&nbsp;&amp; </h1><h6 id="z">&quot;&apos;&lt;&gt;&#xZZ;&amp</h6>';
  expect(extractHeadings(html)).toEqual([
    { depth: 1, id: "a&b", text: "A\nAA&nbsp;&" },
    { depth: 6, id: "z", text: "\"'<>&#xZZ;&amp" },
  ]);
  expect(extractHeadings('<h2 data-id="section">章节</h2>')).toEqual([
    { depth: 2, id: "section", text: "章节" },
  ]);
  expect(extractHeadings('<h3 id="a>b">&amp;lt; &#x; &#12A;</h3>')).toEqual([
    { depth: 3, id: "a>b", text: "&lt; &#x; &#12A;" },
  ]);
  for (const invalid of [
    '<h0 id="a">标题</h0>', '<h7 id="a">标题</h7>', '<h2>标题</h2>', '<h2 id="">标题</h2>',
    '<h2 id="a">标题</h3>', "<h2 id='a'>标题</h2>", '<h2 titleid="a">标题</h2>',
  ]) expect(extractHeadings(invalid)).toEqual([]);
});

test("根相对路径拒绝双斜杠和反斜杠，模型地址只删除完整末尾路径段", () => {
  expect(urlField("/images/a.png", "图片", true)).toBe("/images/a.png");
  for (const path of ["//example.org", "/\\example.org", "/a\\b"]) {
    expect(() => urlField(path, "图片", true)).toThrow();
  }
  expect(normalizeBaseUrl("https://api.example.org/v1/models///")).toBe("https://api.example.org/v1");
  expect(normalizeBaseUrl("https://api.example.org/v1/mymodels/")).toBe("https://api.example.org/v1/mymodels");
  expect(normalizeBaseUrl("https://api.example.org/models/x")).toBe("https://api.example.org/models/x");
});

test("签名要求起始移动命令、允许的路径字符、坐标数字和有效线宽", () => {
  function signature(d: string, width = 1) {
    const path = { d, width, filled: false, duration: 1 };
    return validateSettings({ ...defaultSiteSettings, signature: { mode: "draw", paths: [path] } }).signature;
  }
  expect(signature("M0,0 L2,3", 100).paths).toHaveLength(1);
  expect(signature("m-1.2e+2,0 z").paths).toHaveLength(1);
  for (const d of ["", "M", "MZ", "M0,0 X1", "L2,3", "M０,０"]) expect(() => signature(d)).toThrow();
  for (const width of [0, 101, NaN]) expect(() => signature("M0,0", width)).toThrow();
});

test("社交链接限制邮箱、图标和颜色格式，Twitter 账号只去掉一个前导 @", () => {
  function settings(url: string, color = "#abc", twitter = "@Example_1", icon = "icon-x") {
    return validateSettings({ ...defaultSiteSettings, twitter, social: [{ name: "联系", url, color, icon }] });
  }
  const mail = "mailto:a@example.org";
  expect(settings(mail).twitter).toBe("Example_1");
  expect(settings(mail, "rgb(1, 2, 3)").social[0]?.url).toBe(mail);
  expect(settings(mail, "RGB(1, 2, 3)", "abc", "ICON-TEST").social[0]?.icon).toBe("ICON-TEST");
  expect(settings("MAILTO:a@example.org", "#12345678", "A".repeat(15)).twitter).toHaveLength(15);
  for (const url of ["mailto:a@example.org?subject=Hi", "mailto:@example.org", "mailto:a@", "mailto:a b@example.org"]) {
    expect(() => settings(url)).toThrow();
  }
  for (const color of ["#ab", "#123456789", "#abcg", "rgb()", "rgb(0,0,0)x", "rgb(1,\t2,3)"]) {
    expect(() => settings(mail, color)).toThrow();
  }
  for (const name of ["@@a", "a-b", "a".repeat(16)]) expect(() => settings(mail, "#abc", name)).toThrow();
  expect(() => settings(mail, "#abc", "a", "icon-")).toThrow();
});
