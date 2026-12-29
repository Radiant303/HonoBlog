import ToastHost from '../src/components/shared/ToastHost.vue';
import { flushPromises, mount } from "@vue/test-utils";
import { defineComponent, h, nextTick, ref } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import BlogChat from "../src/components/site/BlogChat.vue";
import App from "../src/App.vue";
import { useChat } from "../src/composables/useChat";

const headers = { "content-type": "application/x-ndjson; charset=utf-8" };
const text = { type: "text", text: "《视频笔记》里说，id 填 bvid。" };
function stream(...events: unknown[]) {
  return new Response(events.map(item => JSON.stringify(item)).join("\n") + "\n", { headers });
}
function answer() {
  return stream({ type: "tool", name: "search_posts", status: "ok", count: 1 },
    { type: "tool", name: "read_post", status: "ok", count: 1 }, text, { type: "done", status: "answer", links: [{ title: "视频笔记", url: "/posts/video-note" }] });
}
const wrappers: { unmount: () => void }[] = [];
afterEach(() => {
  wrappers.splice(0).forEach(wrapper => wrapper.unmount());
  vi.restoreAllMocks(); vi.unstubAllGlobals();
});
async function setup(touch = false) {
  const fetcher = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetcher);
  const slug = ref<string>();
  const media = window.matchMedia("(pointer: fine)");
  Object.defineProperty(media, "matches", { value: !touch });
  vi.spyOn(window, "matchMedia").mockReturnValue(media);
  const wrapper = mount(defineComponent({ setup() {
    const chat = useChat(() => slug.value);
    return () => [h(BlogChat, { slug: slug.value, turns: chat.turns.value, busy: chat.busy.value,
      onSend: chat.send, onStop: chat.stop, onReset: chat.reset }), h(App)];
  } }), { attachTo: document.body, global: { stubs: { RouterView: true, ToastHost: true } } });
  wrappers.push(wrapper);
  const launcher = wrapper.get(".bc-launch");
  await launcher.trigger("click");
  await nextTick();
  const input = wrapper.get("textarea");
  async function ask(question: string) {
    await input.setValue(question);
    await input.trigger("keydown", { key: "Enter" });
    await flushPromises();
  }
  return { wrapper, input, launcher, ask, slug, fetcher };
}

describe("公开站点对话", () => {
  it("思考文字分段显示，完成时折叠，不进入后续历史", async () => {
    const { wrapper, fetcher, ask } = await setup();
    let upstream!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({ start(c) { upstream = c; } });
    fetcher.mockResolvedValueOnce(new Response(body, { headers }));
    const send = async (event: unknown) => {
      const bytes = new TextEncoder().encode(JSON.stringify(event) + "\n");
      for (const byte of bytes) upstream.enqueue(Uint8Array.of(byte));
      await flushPromises();
    };
    await ask("你好啊");
    expect(wrapper.find(".bc-thinking").exists()).toBe(false);
    await send({ type: "thinking", kind: "process", text: "第一段" });
    expect(wrapper.get(".bc-thinking summary").text()).toBe("思考过程");
    expect(wrapper.get(".bc-thinking").attributes("open")).toBeDefined();
    expect(wrapper.find(".bc-text").exists()).toBe(false);
    await send({ type: "thinking", kind: "process", text: "第二段" });
    expect(wrapper.get(".bc-thought-body").text()).toBe("第一段第二段");
    await send({ type: "thinking_reset" });
    expect(wrapper.find(".bc-thinking").exists()).toBe(false);
    await send({ type: "thinking", kind: "summary", text: "一段摘要" });
    expect(wrapper.get(".bc-thinking summary").text()).toBe("思考摘要");
    await send({ type: "thinking", kind: "process", text: "\n" });
    await send({ type: "thinking", kind: "summary", text: "\n\n另一段摘要" });
    expect(wrapper.get(".bc-thought-body").text()).toBe("一段摘要\n\n另一段摘要");
    await send({ type: "text", text: "你好呀。" });
    await send({ type: "done", status: "conversation" });
    expect(wrapper.get(".bc-thinking").attributes("open")).toBeUndefined();
    expect(wrapper.get(".bc-thinking summary").text()).toBe("思考摘要");
    expect(wrapper.get(".bc-thought-body").text()).toBe("一段摘要\n\n另一段摘要");
    expect(wrapper.get(".bc-text").text()).toBe("你好呀。");
    fetcher.mockResolvedValueOnce(answer());
    await ask("然后呢？");
    const payload = String(fetcher.mock.calls[1]?.[1]?.body);
    expect(payload).toContain("你好呀。");
    for (const text of ["摘要", "第一段", "thinking"]) expect(payload).not.toContain(text);
  });

  it("同一轮切换思考类型时，按原顺序保留所有片段", async () => {
    const { wrapper, fetcher, ask } = await setup();
    fetcher.mockResolvedValueOnce(stream(
      { type: "thinking", kind: "summary", text: "第一段摘要" },
      { type: "thinking", kind: "process", text: "\n\n过程片段" },
      { type: "thinking", kind: "summary", text: "\n\n第二段摘要" },
      { type: "text", text: "你好呀。" }, { type: "done", status: "conversation" },
    ));
    await ask("你好啊");
    expect(wrapper.get(".bc-thinking summary").text()).toBe("思考过程与摘要");
    expect(wrapper.get(".bc-thought-body").text()).toBe("第一段摘要\n\n过程片段\n\n第二段摘要");
  });

  it("只发送最近四轮和更早消息的字节数，超限后从原问题新开会话", async () => {
    const { wrapper, fetcher, ask, input } = await setup();
    fetcher.mockImplementation(async () => stream({ type: "text", text: "好呀。" },
      { type: "done", status: "conversation" }));
    for (const question of ["最早那条", "二", "三", "四", "五"]) await ask(question);
    const message = "这段对话已达到消息上限，请新开会话继续聊。";
    fetcher.mockResolvedValueOnce(Response.json({ code: "CONTEXT_EXCEEDED", message }, { status: 400 }));
    await ask("继续聊吧");
    const payload = JSON.parse(String(fetcher.mock.calls[5]?.[1]?.body));
    expect(payload.messages).toHaveLength(9);
    expect(JSON.stringify(payload)).not.toContain("最早那条");
    expect(payload.earlierBytes).toBe(new TextEncoder().encode("最早那条好呀。").length);
    expect(wrapper.findAll(".bc-text").at(-1)?.text()).toBe(message);
    expect(wrapper.find(".bc-retry, .bc-failure").exists()).toBe(false);
    expect(input.element.readOnly).toBe(true);
    await wrapper.get(".bc-new-chat").trigger("click");
    expect(input.element.value).toBe("继续聊吧");
    expect(input.element.readOnly).toBe(false);
    expect(fetcher).toHaveBeenCalledTimes(6);
    await input.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(JSON.parse(String(fetcher.mock.calls[6]?.[1]?.body))).toEqual({ messages: [{ role: "user", content: "继续聊吧" }] });
  });

  it("开流后上游报告超限时隐藏工具进度，保留在途草稿", async () => {
    const { wrapper, fetcher, ask, input } = await setup();
    let respond!: (response: Response) => void;
    fetcher.mockReturnValueOnce(new Promise<Response>(resolve => { respond = resolve; }));
    await ask("帮我读一下");
    await input.setValue("还没有发出的草稿");
    respond(stream({ type: "tool", name: "read_post", status: "ok", count: 1 },
      { type: "error", code: "CONTEXT_EXCEEDED", message: "请新开会话。", retryable: false }));
    await flushPromises();
    expect(wrapper.get(".bc-text").text()).toBe("请新开会话。");
    expect(wrapper.find(".bc-tool, .bc-failure, .bc-tools").exists()).toBe(false);
    await wrapper.get(".bc-new-chat").trigger("click");
    expect(input.element.value).toBe("还没有发出的草稿");
    expect(wrapper.find(".bc-user").exists()).toBe(false);
  });

  it("shows assistant introductions without a missing-evidence label or sources", async () => {
    const { wrapper, fetcher, ask } = await setup();
    const intro = "我是 HonoBlog 的 AI 阅读助手。";
    fetcher.mockResolvedValueOnce(stream({ type: "text", text: intro },
      { type: "done", status: "conversation" }));
    await ask("你是谁");
    expect(wrapper.get(".bc-text").text()).toBe(intro);
    expect(wrapper.find(".bc-hint, .bc-sources, .bc-failure, .bc-tool").exists()).toBe(false);
    fetcher.mockResolvedValueOnce(answer());
    await ask("你好，video 标签的文章说 Bilibili 的 id 填什么？");
    expect(wrapper.get(".bc-text a").attributes("href")).toBe("/posts/video-note");
    expect(JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body)).messages[1].content).toBe(intro);
  });

  it("keeps the empty state minimal, ignores IME/Shift+Enter, restores focus and hands Ctrl/Cmd+K to search", async () => {
    const { wrapper, input, launcher, fetcher } = await setup();
    expect(document.activeElement).toBe(input.element);
    expect(wrapper.get(".bc-thread").text()).toBe("想了解些什么？");
    expect(wrapper.get(".bc-new").attributes("disabled")).toBeDefined();
    await input.setValue("正在输入");
    await input.trigger("compositionstart");
    await input.trigger("keydown", { key: "Enter" });
    await input.trigger("compositionend");
    await input.trigger("keydown", { key: "Enter", shiftKey: true });
    await input.trigger("keydown", { key: "Enter", keyCode: 229 });
    expect(fetcher).not.toHaveBeenCalled();
    await input.trigger("keydown", { key: "Escape" });
    expect(document.activeElement).toBe(launcher.element);
    for (const modifier of ["ctrlKey", "metaKey"]) {
      await launcher.trigger("click");
      expect(input.element.value).toBe("正在输入");
      await input.trigger("keydown", { key: "k", [modifier]: true });
      await flushPromises();
      expect(launcher.attributes("aria-expanded")).toBe("false");
      expect(document.activeElement).toBe(document.querySelector(".search-input"));
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      await nextTick();
    }
    await launcher.trigger("click");
    await input.setValue("字".repeat(2001));
    expect(wrapper.get(".bc-note").text()).toContain("2000");
    expect(wrapper.get(".bc-send").attributes("disabled")).toBeDefined();
    await wrapper.get(".bc-new").trigger("click");
    expect(input.element.value).toBe("");
  });

  it("流式排版中文回答，完成时只为正文中已核实的文章标题加链接", async () => {
    const { wrapper, fetcher, ask } = await setup();
    let upstream!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({ start(c) { upstream = c; } });
    fetcher.mockResolvedValueOnce(new Response(body, { headers }));
    const send = async (event: unknown) => {
      upstream.enqueue(new TextEncoder().encode(JSON.stringify(event) + "\n"));
      await flushPromises();
    };
    await ask("**姐姐**是谁");
    expect(wrapper.get(".bc-user").text()).toBe("**姐姐**是谁");
    await send({ type: "text", text: "在**《我不是个好" });
    expect(wrapper.get(".bc-text").text()).toContain("我不是个好");
    await send({ type: "text", text: "姐姐》**中（slug：`sister`）\n\n- 她就是**这篇文章的叙述者 “我”**。" });
    expect(wrapper.get(".bc-text p strong").text()).toBe("《我不是个好姐姐》");
    expect(wrapper.get(".bc-text code").text()).toBe("sister");
    expect(wrapper.get(".bc-text ul li strong").text()).toBe("这篇文章的叙述者 “我”");
    expect(wrapper.find(".bc-text a").exists()).toBe(false);
    await send({ type: "text", text: "\n\n```md\n**《我不是个好姐姐》**\n```" });
    await send({ type: "done", status: "answer", links: [{ title: "我不是个好姐姐", url: "/posts/sister" }] });
    expect(wrapper.get(".bc-text strong a").attributes("href")).toBe("/posts/sister");
    expect(wrapper.get(".bc-text pre code").text()).toBe("**《我不是个好姐姐》**");
    expect(wrapper.findAll(".bc-text a")).toHaveLength(1);
  });

  it("支持标题、引用、列表和表格，保留原文复制并朗读可见文字", async () => {
    const speech = { speak: vi.fn(), cancel: vi.fn() };
    vi.stubGlobal("speechSynthesis", speech);
    vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(public text: string) {} });
    const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
    const { wrapper, fetcher, ask } = await setup();
    const source = "## 示例\n\n> **要点**\n\n2. *第一项*\n3. 第二项\n\n| 文章 | 标识 |\n| --- | --- |\n| 视频 | `bvid` |";
    fetcher.mockResolvedValueOnce(stream({ type: "text", text: source }, { type: "done", status: "conversation" }));
    await ask("举例");
    expect(wrapper.get(".bc-text h4").text()).toBe("示例");
    expect(wrapper.get(".bc-text blockquote strong").text()).toBe("要点");
    expect(wrapper.get(".bc-text ol").attributes("start")).toBe("2");
    expect(wrapper.get(".bc-text li em").text()).toBe("第一项");
    expect(wrapper.get(".bc-text td code").text()).toBe("bvid");
    await wrapper.get('[aria-label="复制回复"]').trigger("click");
    expect(write).toHaveBeenCalledWith(source);
    await wrapper.get('[aria-label="朗读回复"]').trigger("click");
    const spoken = speech.speak.mock.calls[0]![0].text;
    expect(spoken).toContain("要点");
    expect(spoken).toContain("bvid");
    for (const marker of ["*", "#", "`", "|"]) expect(spoken).not.toContain(marker);
  });

  it("不加载模型给出的图片或链接，也不解析代码里的标签", async () => {
    const { wrapper, fetcher, ask } = await setup();
    const source = "[阅读](javascript:alert(1)) ![图](https://example.org/a.jpg) https://example.org\n\n" +
      "<img src=x onerror=alert(1)>\n\n`<script>hello</script>`";
    fetcher.mockResolvedValueOnce(stream({ type: "text", text: source }, { type: "done", status: "answer" }));
    await ask("举例");
    expect(wrapper.get(".bc-text code").text()).toBe("<script>hello</script>");
    expect(wrapper.get(".bc-text").text()).toContain("<img src=x onerror=alert(1)>");
    expect(wrapper.find(".bc-text :is(img, a, script)").exists()).toBe(false);
  });

  it("把模型返回的 HTML、外部链接和未匹配文章名当作普通文本", async () => {
    const { wrapper, fetcher, ask } = await setup();
    const content = '<a href="https://example.org">详情</a> 《同名文章》 [1]';
    fetcher.mockResolvedValueOnce(stream({ type: "text", text: content }, { type: "done", status: "answer" }));
    await ask("举个例子");
    expect(wrapper.get(".bc-text").text()).toBe(content);
    expect(wrapper.find(".bc-text a").exists()).toBe(false);
    expect(wrapper.find(".bc-failure").exists()).toBe(false);
  });

  it("Q04–05 links exact article titles, follows the current slug and clears page history on reset", async () => {
    const { wrapper, launcher, fetcher, ask, slug } = await setup();
    fetcher.mockImplementation(async () => answer());
    await ask("video 标签的文章说 Bilibili 的 id 填什么？");
    expect(wrapper.get(".bc-tool summary").text()).toBe("搜索文章 → 阅读原文");
    expect(wrapper.get(".bc-text").text()).toBe(text.text);
    expect(wrapper.find("blockquote").exists()).toBe(false);
    expect(wrapper.get(".bc-text a").attributes("href")).toBe("/posts/video-note");
    expect(wrapper.get(".bc-text a").text()).toBe("《视频笔记》");
    await wrapper.get(".bc-close").trigger("click");
    slug.value = "video-note";
    await launcher.trigger("click");
    await ask("总结这篇");
    const payload = JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body));
    expect(payload.pageSlug).toBe("video-note");
    expect(payload.messages).toHaveLength(3);
    expect(payload.messages[1]).toEqual({ role: "assistant", content: text.text });
    slug.value = undefined;
    await wrapper.get(".bc-new").trigger("click");
    fetcher.mockResolvedValueOnce(stream({ type: "text", text: "你指的是哪篇文章？" },
      { type: "done", status: "conversation" }));
    await ask("总结这篇");
    expect(JSON.parse(String(fetcher.mock.calls[2]?.[1]?.body))).toEqual({ messages: [{ role: "user", content: "总结这篇" }] });
    expect(wrapper.get(".bc-text").text()).toBe("你指的是哪篇文章？");
    expect(wrapper.find(".bc-sources").exists()).toBe(false);
  });

  it("shows plain model text for missing information and keeps tool errors distinct", async () => {
    const { wrapper, fetcher, ask, input } = await setup();
    fetcher.mockResolvedValueOnce(stream({ type: "text", text: "已读内容没有说明默认分辨率。" },
      { type: "done", status: "answer" }));
    await ask("默认分辨率呢？");
    expect(wrapper.get(".bc-text").text()).toBe("已读内容没有说明默认分辨率。");
    expect(wrapper.find(".bc-hint").exists()).toBe(false);
    fetcher.mockResolvedValueOnce(stream({ type: "tool", name: "read_post", status: "error" },
      { type: "error", code: "INVALID_ARGUMENT", message: "文章工具参数有误，请换个问法。", retryable: false }));
    await ask("那篇文章呢？");
    expect(wrapper.get(".bc-tool").text()).toContain("失败");
    expect(wrapper.get(".bc-tool").text()).not.toContain("0 篇");
    expect(wrapper.get(".bc-failure").text()).toContain("工具参数有误");
    expect(wrapper.findAll(".bc-text")).toHaveLength(1);
    expect(wrapper.find(".bc-sources").exists()).toBe(false);
    await wrapper.get(".bc-retry").trigger("click");
    expect(input.element.value).toBe("那篇文章呢？");
  });

  it("每日额度耗尽时显示恢复时间，不提示立即重试", async () => {
    const { wrapper, fetcher, ask, input } = await setup();
    fetcher.mockResolvedValueOnce(Response.json({ code: "DAILY_QUOTA_EXCEEDED", retryable: false,
      message: "今日游客提问已达 20 次，北京时间次日零点恢复。" }, { status: 429 }));
    await ask("提问");
    expect(wrapper.get(".bc-failure").text()).toContain("北京时间次日零点恢复");
    expect(wrapper.get(".bc-failure button").text()).toBe("放回输入框");
    await wrapper.get(".bc-failure button").trigger("click");
    expect(input.element.value).toBe("提问");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("Q10 preserves the question across missing configuration, 429, disconnect, retry and stop", async () => {
    const { wrapper, fetcher, ask, input } = await setup();
    fetcher.mockResolvedValueOnce(Response.json({ code: "MODEL_NOT_CONFIGURED", message: "尚未配置模型。", retryable: false }, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ code: "RATE_LIMITED", message: "提问过于频繁。", retryable: true }, { status: 429 }))
      .mockResolvedValueOnce(stream(text)).mockImplementationOnce(() => new Promise(() => {}))
      .mockResolvedValueOnce(answer());
    await ask("提问");
    expect(wrapper.get(".bc-failure").text()).toContain("尚未配置");
    await ask("提问");
    expect(wrapper.get(".bc-failure").text()).toContain("过于频繁");
    await wrapper.get(".bc-retry").trigger("click");
    await flushPromises();
    expect(wrapper.get(".bc-failure").text()).toContain("回复中断");
    expect(wrapper.find(".bc-tools").exists()).toBe(false);
    await wrapper.get(".bc-retry").trigger("click");
    expect(wrapper.get(".bc-progress").text()).toBe("正在思考…");
    await input.setValue("下一条草稿");
    await input.trigger("keydown", { key: "Enter" });
    await wrapper.get(".bc-busy").trigger("click", { detail: 2 });
    expect(wrapper.get(".bc-send").attributes("aria-label")).toBe("停止生成");
    await wrapper.get(".bc-busy").trigger("click");
    expect(wrapper.get(".bc-failure").text()).toContain("已停止");
    await wrapper.get(".bc-retry").trigger("click");
    await flushPromises();
    expect(input.element.value).toBe("下一条草稿");
    expect(fetcher).toHaveBeenCalledTimes(5);
    expect(new Set(fetcher.mock.calls.map(call => call[1]?.body)).size).toBe(1);
    expect(wrapper.findAll(".bc-user")).toHaveLength(1);
    expect(wrapper.get(".bc-text").text()).toBe(text.text);
  });

  it("fits a touch keyboard and cancels speech on close, reset and pagehide; copy uses only the reply", async () => {
    const viewport = Object.assign(new EventTarget(), { height: 844, offsetTop: 0 });
    vi.stubGlobal("visualViewport", viewport);
    const speech = { speak: vi.fn(), cancel: vi.fn() };
    vi.stubGlobal("speechSynthesis", speech);
    vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(public text: string) {} });
    const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
    const { wrapper, fetcher, ask, launcher } = await setup(true);
    expect(document.activeElement).toBe(wrapper.get(".bc-close").element);
    viewport.height = 360;
    viewport.offsetTop = 10;
    viewport.dispatchEvent(new Event("resize"));
    expect(wrapper.get(".bc-compact").attributes("style")).toContain("--bc-height: 360px");
    fetcher.mockImplementation(async () => answer());
    await ask("id");
    const toasts = mount(ToastHost);
    await wrapper.get('[aria-label="复制回复"]').trigger("click");
    expect(write).toHaveBeenCalledWith(text.text);
    expect(toasts.text()).toContain("回复已复制");
    toasts.unmount();
    const voice = () => wrapper.get('[aria-label="朗读回复"]').trigger("click");
    await voice();
    expect(speech.speak.mock.calls[0]![0].text).toBe(text.text);
    await launcher.trigger("click");
    await launcher.trigger("click");
    await voice();
    speech.speak.mock.calls[0]![0].onend(new Event("end"));
    expect(wrapper.get('[aria-label="停止朗读"]').attributes("aria-pressed")).toBe("true");
    await wrapper.get(".bc-new").trigger("click");
    await ask("id");
    await voice();
    window.dispatchEvent(new Event("pagehide"));
    await nextTick();
    expect(speech.cancel).toHaveBeenCalledTimes(3);
    expect(wrapper.find(".bc-user").exists()).toBe(false);
  });
});
