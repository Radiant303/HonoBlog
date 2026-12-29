import { afterEach, describe, expect, test } from "bun:test";
import { getCurrentTools } from "@earendil-works/pi-ai";
import { inputFromPost, postInput } from "./helpers";
import { ask, call, fakeConfig, fixture, question, quote, readHit, scripted, searchArgs } from "./chat-fixtures";

type Site = Awaited<ReturnType<typeof fixture>>;
const sites: Site[] = [];
async function setup(...args: Parameters<typeof fixture>) {
  const site = await fixture(...args);
  sites.push(site);
  return site;
}
afterEach(() => { for (const site of sites.splice(0)) site.cleanup(); });

describe("Pi + SQLite + /api/chat", () => {
  test("conversation preserves the model's wording without article tools or citations", async () => {
    const cases = [
      ["你好", "你好呀，今天过得怎么样？"],
      ["你好", "嗨，见到你很开心。"],
      ["你知道我是谁吗？", "还不知道呢。怎么称呼你呀？"],
      ["今天有点累。", "辛苦啦。想安静一会儿也可以。"],
    ] as const;
    const script = scripted((_, i) => cases[i]![1]);
    const s = await setup(script.stream);
    for (const [message, expected] of cases) {
      const reply = await s.chat(ask(message, "video-note"));
      expect(reply.log).toMatchObject({ status: "conversation", tool_calls: 0, model_calls: 1 });
      expect(reply.links).toBeUndefined();
      expect(reply.text).toBe(expected);
    }
    const prompt = JSON.stringify(script.requests[0]!.messages[0]);
    for (const trait of ["软糯", "礼貌", "慢悠悠", "情绪稳定", "简洁但温暖", "冷幽默", "呆萌", "收起玩笑"]) {
      expect(prompt).toContain(trait);
    }
  });

  test("a preferred name comes from the supplied history and does not persist across chats", async () => {
    const script = scripted((_, i) => i ? "还不知道呢。" : "小满呀。");
    const s = await setup(script.stream);
    const followUp = "你知道我是谁吗？";
    const current = await s.chat({ messages: [
      { role: "user", content: "叫我小满吧。" }, { role: "assistant", content: "好呀。" },
      { role: "user", content: followUp },
    ] });
    expect(current.text).toBe("小满呀。");
    expect(JSON.stringify(script.requests[0]!.messages)).toContain("叫我小满吧。");
    const fresh = await s.chat(ask(followUp));
    expect(fresh.text).toBe("还不知道呢。");
    expect(JSON.stringify(script.requests[1]!.messages)).not.toContain("小满");
  });

  test("current title comes directly from read_post even when absent from the body", async () => {
    const script = scripted(([read]) => {
      if (!read) return call("read_post", { slug: "sister" });
      if (!("text" in read)) throw new Error("expected read_post");
      expect(read.text).not.toContain(read.title);
      return `这篇文章的标题是《${read.title}》。`;
    });
    const s = await setup(script.stream);
    await s.write.createPublished(postInput({ slug: "sister", title: "我不是个好姐姐", contentMarkdown: "这是一段回忆。" }));
    const r = await s.chat(ask("这篇文章标题是什么", "sister"));
    expect(r.events).toEqual([
      { type: "tool", name: "read_post", status: "ok", count: 1 },
      { type: "text", text: "这篇文章的标题是《我不是个好姐姐》。" },
      { type: "done", status: "answer", links: [{ title: "我不是个好姐姐", url: "/posts/sister" }] },
    ]);
    expect(r.log).toMatchObject({ tool_calls: 1, model_calls: 2, error_code: null });
    const messages = JSON.stringify(script.requests[0]!.messages);
    expect(messages).toContain("sister");
    for (const text of ["只返回以下", "逐字引文", "resultId"]) expect(messages).not.toContain(text);
  });

  test("the model writes its own lists and handles empty pages", async () => {
    const tools = [call("list_posts", { pageSize: 2 }), call("list_posts", { page: 2, pageSize: 2 }),
      call("list_posts", { sort: "home", pageSize: 1 }), call("list_tags"),
      call("search_posts_by_tag", { tag: "VIDEO" }), call("search_posts_by_tag", { tag: "internal" }),
      call("search_posts", { query: "bvid" }), call("search_posts", { query: "bvid", scope: "content", tag: "blog" }),
      call("list_posts", { page: 99 })];
    const script = scripted(([page], i) => {
      if (!page) return tools[i / 2];
      if (!("items" in page)) throw new Error("expected list");
      return page.items.map(item => "title" in item ? `《${item.title}》` : item.name).join("、") || "这次没找到。";
    });
    const s = await setup(script.stream);
    const responses = [];
    for (const tool of tools) responses.push(await s.chat(ask(tool.name)));
    expect(responses.map(r => r.text)).toEqual([
      "《新笔记》、《视频笔记》", "《早期指南》", "《早期指南》", "blog、video", "《视频笔记》", "这次没找到。",
      "《新笔记》、《视频笔记》", "《视频笔记》", "这次没找到。",
    ]);
    expect(responses[0]!.links?.map(item => item.url)).toEqual(["/posts/new-note", "/posts/video-note"]);
    expect(responses.every(r => r.log.model_calls === 2)).toBe(true);
  });

  test("a model can adapt its search to earlier empty results before answering", async () => {
    const script = scripted(([first, second, third]) => {
      if (!first) return call("search_posts", { query: "播放器参数", scope: "title" });
      if (!second) return call("search_posts", { query: "播放器", scope: "content" });
      if (!third) return call("search_posts", { query: "Bilibili", scope: "content" });
      return "可以看看《视频笔记》。";
    });
    const s = await setup(script.stream);
    const r = await s.chat(ask("哪篇提过 Bilibili 播放器参数？"));
    expect(r.events.slice(0, 3)).toEqual([0, 0, 1].map(count => ({
      type: "tool", name: "search_posts", status: "ok", count,
    })));
    expect(r.text).toBe("可以看看《视频笔记》。");
    expect(r.log).toMatchObject({ model_calls: 4, tool_calls: 3, error_code: null });
  });

  test("only unambiguous titles returned by this round can be links", async () => {
    const script = scripted(([list]) => list ? "《早期指南》《新笔记》《未发布笔记》" : call("list_posts"));
    const s = await setup(script.stream);
    await s.write.createPublished(postInput({ title: "新笔记", slug: "same-title" }));
    const reply = await s.chat(ask("有哪些文章？"));
    expect(reply.links).toEqual([{ title: "早期指南", url: "/posts/guide-old" }]);
    expect(reply.log.error_code).toBeNull();
  });

  test("Q04: tag + keyword → read at hit → natural answer, then a fresh read on follow-up", async () => {
    const script = scripted(([hit, read], i) => {
      if (!hit) return call("search_posts", { ...searchArgs, query: i ? "示例进度" : searchArgs.query });
      if (!read) return readHit(hit);
      return i === 2 ? "id 填 bvid。" : "示例进度为 50%。";
    });
    const s = await setup(script.stream);
    const a = await s.chat(ask(question, "guide-old"));
    expect(a.res.headers.get("content-type")).toBe("application/x-ndjson; charset=utf-8");
    expect(a.events).toEqual([
      { type: "tool", name: "search_posts", status: "ok", count: 1 },
      { type: "tool", name: "read_post", status: "ok", count: 1 },
      { type: "text", text: "id 填 bvid。" }, { type: "done", status: "answer" },
    ]);
    expect(getCurrentTools(script.requests[0]!.messages).map(tool => tool.name)).toEqual([
      "list_posts", "list_tags", "search_posts_by_tag", "search_posts", "read_post"]);
    expect(JSON.stringify(script.requests[0])).not.toContain(quote);
    expect(script.results[2]![1]).toMatchObject({ slug: "video-note", nextOffset: null });
    const end = script.results[2]![1]!;
    expect("offset" in end && end.offset > 4500).toBe(true);
    const b = await s.chat({ messages: [...ask(question).messages, { role: "assistant", content: a.text! },
      { role: "user", content: "它提到的示例进度呢？" }] });
    expect(b.text).toContain("50%。");
    expect(script.results[5]![1]!.resultId).not.toBe(end.resultId);
    for (const r of [a, b]) {
      expect(r.links).toBeUndefined();
      expect(r.log).toMatchObject({ status: "answer", model_calls: 3, tool_calls: 2, error_code: null });
      expect(JSON.parse(r.log.usage_json)).toHaveLength(3);
      expect(JSON.parse(r.log.usage_json)[0]).toMatchObject({ source: "provider", input: 20, output: 12 });
      for (const secret of [question, fakeConfig.apiKey, "video-note", "Bilibili", "bvid", "content", "query"]) {
        expect(JSON.stringify(r.log)).not.toContain(secret);
      }
    }
  });

  test("only a public current slug enters the prompt; clarification is ordinary text", async () => {
    const script = scripted(([read], i) => i > 1 ? "你指的是哪一篇呢？" : !read
      ? call("read_post", { slug: "video-note", limit: 500 }) : "开头介绍了视频参数。");
    const site = await setup(script.stream);
    const summary = await site.chat(ask("总结这篇", "video-note"));
    expect(summary.text).toBe("开头介绍了视频参数。");
    expect(JSON.stringify(script.requests[0])).toContain("video-note");
    for (const pageSlug of ["missing-page", "hidden-note", undefined]) {
      const r = await site.chat(ask("总结这篇", pageSlug));
      expect(r.text).toBe("你指的是哪一篇呢？");
      expect(r.log.tool_calls).toBe(0);
      if (pageSlug) expect(JSON.stringify(script.requests.at(-1))).not.toContain(pageSlug);
    }
  });

  test("empty search, private posts and missing information do not require special answer types", async () => {
    const script = scripted((_, i) => {
      if (i === 0) return call("search_posts", { query: "雾蓝草稿" });
      if (i === 2) return call("read_post", { slug: "hidden-note" });
      if (i === 4) return call("read_post", { slug: "video-note", offset: 5000 });
      return i === 5 ? "这篇没有说明默认分辨率。" : "没找到这篇公开文章。";
    }, true);
    const s = await setup(script.stream);
    const zero = await s.chat(ask("找雾蓝草稿"));
    expect(zero.events[0]).toMatchObject({ type: "tool", status: "ok", count: 0 });
    const guessed = await s.chat(ask("隐藏的笔记呢？"));
    expect(guessed.events[0]).toEqual({ type: "tool", name: "read_post", status: "error" });
    expect(guessed.text).toBe("没找到这篇公开文章。");
    const followUp = JSON.stringify(script.requests[3]);
    expect(followUp).not.toContain("私有正文");
    expect(followUp).not.toContain("未发布笔记");
    const missing = await s.chat(ask("默认分辨率是多少？"));
    expect(missing.text).toBe("这篇没有说明默认分辨率。");
    expect(JSON.parse(missing.log.usage_json)[0]).toMatchObject({ source: "unavailable" });
    expect(JSON.stringify(missing.log)).not.toContain("分辨率");
  });

  test("Q08: catalog refreshes after changes to ranking, tags and slugs", async () => {
    let site: Site;
    const script = scripted(async ([page], i) => {
      if (!page) return call("search_posts_by_tag", { tag: "video" });
      if (i === 1) {
        const post = site.repository.getPublicBySlug("video-note")!;
        await site.write.editPost(post.id, inputFromPost(post, { tags: [], slug: "renamed" }), post.version);
        await site.write.createPublished(postInput({ slug: "fresh", tags: [{ name: "video" }] }));
      }
      return "items" in page ? page.items.map(item => "title" in item ? `《${item.title}》` : item.name).join("、") : "";
    });
    site = await setup(script.stream);
    const r = await site.chat(ask("video 标签有哪些？"));
    expect(r.links?.map(item => item.url)).toEqual(["/posts/fresh"]);
    expect(r.raw).not.toContain("视频笔记");
    expect(r.log).toMatchObject({ tool_calls: 2, model_calls: 4 });
    expect(JSON.stringify(script.requests[2])).not.toContain("video-note");
  });

  test("Q05/Q08: cross-version continuation is discarded and the question is retried once", async () => {
    let site: Site;
    const script = scripted(async ([read], i) => {
      if (i === 0) return call("read_post", { slug: "video-note", limit: 300 });
      if (i === 1 && read && "text" in read) {
        const p = site.repository.getPublicBySlug(read.slug)!;
        await site.write.editPost(p.id, inputFromPost(p, { contentMarkdown: "视频参数已变更。" }), p.version);
        return call("read_post", { slug: read.slug, offset: read.nextOffset, version: read.version });
      }
      if (i === 2) return call("read_post", { slug: "video-note" });
      return "视频参数已变更。";
    });
    site = await setup(script.stream);
    const r = await site.chat(ask("总结这篇", "video-note"));
    expect(r.log).toMatchObject({ model_calls: 4, tool_calls: 3, status: "answer" });
    expect(r.events[1]).toEqual({ type: "tool", name: "read_post", status: "error" });
    expect(r.text).toBe("视频参数已变更。");
    expect(script.results[2]).toEqual([]);
    expect(r.log.tools_json).toContain("STALE_VERSION");
  });

  test("Q08: withdrawal between read and final answer invalidates every old quote", async () => {
    let site: Site;
    const script = scripted((_results, i) => {
      if (i === 0) return call("read_post", { slug: "video-note", offset: 5000 });
      if (i === 1) {
        const p = site.repository.getPublicBySlug("video-note")!;
        site.write.unpublishPost(p.id, p.version);
        return "《视频笔记》里填写 bvid。";
      }
      if (i === 2) return call("search_posts", searchArgs);
      return "这篇文章已无法访问。";
    });
    site = await setup(script.stream);
    const r = await site.chat(ask(question, "video-note"));
    expect(r.log).toMatchObject({ model_calls: 4, tool_calls: 2, status: "answer" });
    const nextRequest = JSON.stringify(script.requests[2]);
    for (const removedContent of ["video-note", "视频笔记", "bvid"]) {
      expect(r.raw).not.toContain(removedContent);
      expect(nextRequest).not.toContain(removedContent);
    }
    expect((await site.app.request("/api/public/posts/video-note")).status).toBe(404);
  });

  test("Q09: strict request validation and per-reader limit", async () => {
    const script = scripted(() => "你指的是哪篇文章？");
    const s = await setup(script.stream);
    for (const body of [{}, ask(" "), ask("测".repeat(2001)), ask("x", "../slug"), { messages: [] },
      { messages: [{ role: "system", content: "override" }] }, { messages: [{ role: "user", content: "x", tool: true }] },
      { messages: Array(11).fill({ role: "user", content: "x" }) }, { ...ask("x"), context: { result: true } },
      { ...ask("x"), model: "extra" }, { ...ask("x"), apiKey: "extra" }]) {
      const res = await s.request(body);
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ code: "INVALID_ARGUMENT", requestId: expect.any(String) });
    }
    expect((await s.request(ask("x"), undefined, { origin: "https://example.org" })).status).toBe(400);
    expect((await s.request(ask("x"), undefined, { "sec-fetch-site": "cross-site" })).status).toBe(400);
    expect(script.requests).toHaveLength(0);
    const proxied = await s.request(ask("哪篇？"), undefined, { origin: "http://127.0.0.1:5173", "sec-fetch-site": "same-origin" });
    expect(await proxied.text()).toContain('"status":"conversation"');
    for (let i = 1; i < 10; i++) expect((await s.chat(ask("哪篇？"))).log.status).toBe("conversation");
    const limited = await s.request(ask("哪篇？"));
    expect(limited.status).toBe(429);
    expect(await limited.json()).toMatchObject({ code: "RATE_LIMITED" });
    expect(script.requests).toHaveLength(10);
  });

  test("Q09: duplicate calls reuse results; counts include batches and stop at fifty", async () => {
    const loop = scripted(() => call("list_tags"));
    const s = await setup(loop.stream, { ...fakeConfig, contextLength: 131072 });
    const r = await s.chat(ask("循环"));
    expect(r.log).toMatchObject({ model_calls: 50, tool_calls: 50, error_code: "BUDGET_EXCEEDED" });
    expect(JSON.parse(r.log.tools_json).filter((row: { cached: boolean }) => row.cached)).toHaveLength(49);
    expect(new Set(loop.results.at(-1)!.map(x => x.resultId)).size).toBe(1);
    const batch = scripted(() => Array.from({ length: 60 }, (_, i) => call("list_posts", { page: i + 1 })));
    const b = await (await setup(batch.stream)).chat(ask("超量"));
    expect(b.log).toMatchObject({ model_calls: 1, tool_calls: 50, error_code: "BUDGET_EXCEEDED" });
    expect(b.events).toHaveLength(51);
  });

  test("older messages count toward the limit without resending them to the model", async () => {
    const script = scripted(() => "在呢。");
    const contextLength = 131_072;
    const s = await setup(script.stream, { ...fakeConfig, contextLength });
    const messages = Array.from({ length: 9 }, (_, i) => ({
      role: i % 2 ? "assistant" as const : "user" as const, content: "嗨",
    }));
    const earlierBytes = (contextLength - messages.length) * 3;
    expect((await s.chat({ messages, earlierBytes })).text).toBe("在呢。");
    expect(JSON.stringify(script.requests[0])).not.toContain("earlierBytes");
    const full = await s.request({ messages, earlierBytes: earlierBytes + 1 });
    expect(full.status).toBe(400);
    expect(await full.json()).toMatchObject({ code: "CONTEXT_EXCEEDED", message: expect.stringContaining("请新开会话") });
    for (const count of [-1, 1.2, null, "0"]) {
      expect(await (await s.request({ messages, earlierBytes: count })).json()).toMatchObject({ code: "INVALID_ARGUMENT" });
    }
    expect(script.requests).toHaveLength(1);
    expect((await s.chat(ask("嗨"))).text).toBe("在呢。");
  });

  test("Q09: Pi coercion cannot make incorrectly typed parameters valid; retry only once", async () => {
    const script = scripted((_, i) => call("list_posts", { page: i ? 101 : "2" }));
    const r = await (await setup(script.stream)).chat(ask("文章"));
    expect(r.events.map(e => e.type)).toEqual(["tool", "tool", "error"]);
    expect(r.events[0]).toMatchObject({ status: "error" });
    expect(r.log).toMatchObject({ error_code: "INVALID_ARGUMENT", tool_calls: 2 });
  });

  test("Q09: failed queries and transport errors stay separate from zero results", async () => {
    const script = scripted(() => call("list_posts"));
    const site = await setup(script.stream);
    site.query.listPosts = () => { throw new Error("private SQL detail"); };
    const failed = await site.chat(ask("有文章吗"));
    expect(failed.events[0]).toEqual({ type: "tool", status: "error", name: "list_posts" });
    expect(failed.log.error_code).toBe("TEMPORARY_FAILURE");
    expect(failed.raw + JSON.stringify(failed.log)).not.toContain("private SQL detail");
    const broken = scripted(() => { throw new Error(fakeConfig.apiKey); });
    const r = await (await setup(broken.stream)).chat(ask("问"));
    expect(r.events).toEqual([{ type: "error", code: "MODEL_UNAVAILABLE", message: expect.any(String), retryable: true }]);
    expect(r.raw + JSON.stringify(r.log)).not.toContain(fakeConfig.apiKey);
  });

  test("Q09: remove complete oldest pairs, retain the question and truncate long tool results", async () => {
    const script = scripted(([read]) => read ? "已阅读部分正文。"
      : call("read_post", { slug: "video-note", limit: 4000, offset: 2100 }));
    const s = await setup(script.stream, { ...fakeConfig, contextLength: 14336 });
    const input = ask("本轮问题");
    input.messages.unshift({ role: "user", content: "oldest" }, { role: "assistant", content: "甲".repeat(3999) },
      { role: "user", content: "newest" }, { role: "assistant", content: "新" });
    const r = await s.chat(input);
    expect(script.requests).toHaveLength(2);
    const first = JSON.stringify(script.requests[0]);
    expect(first).not.toContain("oldest");
    expect(first).toContain("newest");
    expect(first).toContain("本轮问题");
    expect(JSON.stringify(script.results[1])).not.toContain("50%");
    expect(r.text).toBe("已阅读部分正文。");
    s.models.save({ ...fakeConfig, contextLength: 50 }, 1);
    const rejected = await s.request(ask("本轮问题"));
    expect(rejected.status).toBe(400);
    expect(await rejected.json()).toMatchObject({ code: "CONTEXT_EXCEEDED" });
    expect(script.requests).toHaveLength(2);
  });

  test("Q10: abort during a provider request, consumer disconnect, timeout and late completion", async () => {
    for (const mode of ["abort", "cancel", "timeout"] as const) {
      const late = Promise.withResolvers<void>(), started = Promise.withResolvers<void>();
      const script = scripted(async (_, i) => {
        if (i === 0) return call("list_tags");
        started.resolve();
        await late.promise;
        return call("list_posts");
      });
      const s = await setup(script.stream, fakeConfig, mode === "timeout" ? 70 : 1000);
      const abort = new AbortController();
      const res = await s.request(ask("查找"), abort.signal);
      const reader = res.body!.getReader();
      const first = await reader.read();
      expect(new TextDecoder().decode(first.value)).toContain('"type":"tool"');
      await started.promise;
      if (mode === "cancel") await reader.cancel();
      if (mode === "abort") abort.abort();
      if (mode === "timeout") expect(new TextDecoder().decode((await reader.read()).value)).toContain('"TIMEOUT"');
      expect((await reader.read()).done).toBe(true);
      await Bun.sleep(5);
      expect(script.signals[1]!.aborted).toBe(true);
      late.resolve();
      await Bun.sleep(5);
      expect(script.requests).toHaveLength(2);
      expect(s.log(res.headers.get("x-request-id")!)).toMatchObject({ model_calls: 2, tool_calls: 1,
        status: mode === "timeout" ? "error" : "cancelled", error_code: mode === "timeout" ? "TIMEOUT" : "CANCELLED" });
    }
  });

  test("Q10: missing model preserves search and public detail; stream tolerates byte splits", async () => {
    const s = await setup(undefined, null);
    const unavailable = await s.request(ask(question));
    expect(unavailable.status).toBe(503);
    expect(await unavailable.json()).toMatchObject({ code: "MODEL_NOT_CONFIGURED" });
    expect((await s.app.request("/api/public/posts/video-note")).status).toBe(200);
    expect((await s.app.request("/api/public/search?query=bvid")).status).toBe(200);
    const script = scripted(() => "你指的是哪篇文章？");
    const response = await (await setup(script.stream)).request(ask("这篇？"));
    const bytes = new Uint8Array(await response.arrayBuffer()), decoder = new TextDecoder("utf-8", { fatal: true });
    let text = "";
    for (const byte of bytes) text += decoder.decode(new Uint8Array([byte]), { stream: true });
    text += decoder.decode();
    expect(text).toContain("文章");
    expect(text.trim().split("\n").map(line => JSON.parse(line).type)).toEqual(["text", "done"]);
  });
});
