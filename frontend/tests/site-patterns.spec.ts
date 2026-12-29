import { expect, test, vi } from "vitest";
import { createBrowserQueries, loadSitePage } from "../src/api/public";
import { canonicalUrl, extractTextDescription, headingsFromHtml } from "../src/utils/format";
import { isPostSlug } from "@honoblog/markdown/characters";
import { isAdminPath } from "../src/utils/sitePath";
import { signaturePaths } from "../src/utils/signature";

test("后台入口和文章固定链接都按完整路径段判断", () => {
  for (const path of ["/admin", "/admin.html", "/admin/", "/admin/posts"]) expect(isAdminPath(path)).toBe(true);
  for (const path of ["/Admin", "/admin-old", "/admin.html/x", "/posts/admin"]) expect(isAdminPath(path)).toBe(false);
  for (const slug of ["文", "1", "文章-1.0", "a_~.", "𠀀", "Ⅲ", "α", "１_𠀀"]) expect(isPostSlug(slug)).toBe(true);
  for (const slug of ["", "-文章", ".a", "_", "文章/1", "x\n", "x?", "📝", "a\u0301"]) expect(isPostSlug(slug)).toBe(false);
  expect(canonicalUrl("https://a.cn/", "/posts/标题///")).toBe("https://a.cn/posts/%E6%A0%87%E9%A2%98");
});

test("分页只接受十进制数字，公开路由忽略查询串、片段和末尾斜线", async () => {
  const { posts, site } = createBrowserQueries();
  const requests = vi.spyOn(globalThis, "fetch").mockImplementation(async path => {
    if (path === "/api/public/settings") return Response.json({ title: "博客", pageSize: 10 });
    return Response.json({ items: [], page: 1, pageSize: 10, total: 0 });
  });
  try {
    const settings = await site.getSettings();
    const load = (path: string) => loadSitePage(path, posts, site, settings);
    for (const path of ["/page/1", "/page/01///?a#b", "/page/1#a?b"]) {
      expect(await load(path)).toMatchObject({ kind: "home", number: 1 });
    }
    requests.mockClear();
    for (const path of ["/page/0", "/page/1001", "/page/1e0", "/page/+1", "/page/１", "/posts/a/b",
      "posts/a", "/posts/a%2fb", "/tags/a/b", "/categories/b/%", "/posts/", "/posts/%"]) {
      expect(await load(path)).toMatchObject({ kind: "notfound" });
    }
    expect(requests).not.toHaveBeenCalled();
  } finally {
    requests.mockRestore();
  }
});

test("目录提取带 id 的同级标题，跳过缺少标识或级别不匹配的标题", () => {
  const html = '<h1 id="a">一</h1><h6 class="x" id="b">第\n<em>六</em>节</h6>';
  expect(headingsFromHtml(html)).toEqual([
    { depth: 1, id: "a", text: "一" },
    { depth: 6, id: "b", text: "第\n六节" },
  ]);
  expect(headingsFromHtml('<h2 data-id="section">章节</h2>')).toEqual([
    { depth: 2, id: "section", text: "章节" },
  ]);
  expect(headingsFromHtml('<h1 id="a" data-id=">标题</h1><br title="tip">')).toEqual([
    { depth: 1, id: "a", text: "标题" },
  ]);
  for (const invalid of ['<h0 id="x">零</h0>', '<h7 id="x">七</h7>', '<h2>介绍</h2>',
    '<h2 id="">介绍</h2>', '<h2 id="a">标题</h3>', '<h2 hiddenid="x">介绍</h2>']) {
    expect(headingsFromHtml(invalid)).toEqual([]);
  }
  expect(extractTextDescription("<p>第一段</p>\n<p>第二段\t内容</p>")).toBe("第一段 第二段 内容");
  expect(extractTextDescription("字".repeat(151))).toHaveLength(150);
});

test("签名允许有符号的小数、科学计数法和指令连写，拒绝残缺参数及越界坐标", () => {
  const parse = (d: string) => signaturePaths('<svg><path d="' + d + '"/></svg>');
  for (const d of ["M0 1L2 3", "m-.5,+1.e+2l1e-2 -2Z", "M1e7 0H-1E7", "M0 0C1 2 3 4 5 6", "M.5-1L1e-2.3"]) {
    expect(parse(d)[0]?.d).toBe(d);
  }
  for (const d of ["L0 1L2 3", "M0 0", "M0 0Z1", "M0 0L1", "M0 0H", "M0;1L2 3", "M0 1R2 3",
    "M0 1L. 3", "M0 1L1e+ 3", "M0 1L2 +", "M0 0H10000001", "M0 0H1e999"]) {
    expect(() => parse(d)).toThrow("签名路径或线宽无效");
  }
});

test("签名拒绝大小写混合的外部声明和属性中的资源引用", () => {
  const svg = '<svg><path fill="red" d="M0 1L2 3"/></svg>';
  expect(signaturePaths(svg)).toHaveLength(1);
  for (const prefix of ["<!DoCtYpE svg>", "<!EnTiTy x>"]) {
    expect(() => signaturePaths(prefix + svg)).toThrow("外部声明");
  }
  for (const fill of ["url(#paint)", "UrL  (x)"]) {
    expect(() => signaturePaths(svg.replace("red", fill))).toThrow("外部引用");
  }
});
