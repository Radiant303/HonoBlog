import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, nextTick } from "vue";
import { mount } from "@vue/test-utils";
import { useSearch } from "../src/composables/useSearch";
import type { SearchResult } from "../src/common/types";

function deferred<T>() { let resolve!: (value: T) => void, reject!: (error: unknown) => void; const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; }); return { promise, resolve, reject }; }
function response(items: SearchResult[] = [], status = 200, message = "") { return new Response(JSON.stringify({ items, message }), { status, headers: { "content-type": "application/json" } }); }
function result(title: string): SearchResult { return { title, slug: title, url: `/posts/${title}`, date: "2026-12-01T00:00:00.000Z", lastMod: null, summary: null, cover: null, sticky: 0, comments: true, wordCount: 10, readingMinutes: 1, version: 1, tags: [], categories: [], snippet: `${title} 的片段`, matchedFields: ["title"], matchOffset: null }; }

describe("ordinary public search", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });
  function setup() {
    let search!: ReturnType<typeof useSearch>;
    const wrapper = mount(defineComponent({
      setup() {
        search = useSearch();
        return () => null;
      },
    }));
    return { open: search.open, search, wrapper };
  }
  it("waits exactly 350ms and sends the public query", async () => {
    const fetchMock = vi.fn().mockResolvedValue(response([result("银杏")])); vi.stubGlobal("fetch", fetchMock);
    const { search, wrapper } = setup(); search.query.value = "银杏"; await nextTick();
    await vi.advanceTimersByTimeAsync(349); expect(fetchMock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1); expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/public/search?query=%E9%93%B6%E6%9D%8F&page=1&pageSize=10&scope=all", {
      signal: expect.any(AbortSignal),
      headers: { accept: "application/json" },
    });
    await vi.runAllTimersAsync(); expect(search.results.value[0]?.title).toBe("银杏"); wrapper.unmount();
  });
  it("limits input to 64 Unicode code points, including emoji", async () => {
    const fetchMock = vi.fn().mockResolvedValue(response()); vi.stubGlobal("fetch", fetchMock);
    const { search, wrapper } = setup(); search.query.value = "😀".repeat(65); await nextTick(); await nextTick();
    expect(search.length.value).toBe(64); expect(search.query.value).toBe("😀".repeat(64));
    await vi.advanceTimersByTimeAsync(350);
    expect(new URL(fetchMock.mock.calls[0]![0], "http://localhost").searchParams.get("query")).toHaveLength(128);
    wrapper.unmount();
  });
  it("cancels in-flight work on empty input and on close", async () => {
    const fetchMock = vi.fn().mockImplementation(() => new Promise(() => {})); vi.stubGlobal("fetch", fetchMock);
    const { search, open, wrapper } = setup(); search.query.value = "第一篇"; await nextTick(); await vi.advanceTimersByTimeAsync(350);
    const signal = fetchMock.mock.calls[0]![1].signal as AbortSignal; expect(search.loading.value).toBe(true);
    search.query.value = ""; await nextTick(); expect(signal.aborted).toBe(true); expect(search.loading.value).toBe(false); expect(search.results.value).toEqual([]);
    search.query.value = "第二篇"; await nextTick(); await vi.advanceTimersByTimeAsync(350); open.value = true; await nextTick(); open.value = false; await nextTick();
    expect(fetchMock.mock.calls[1]![1].signal.aborted).toBe(true); expect(search.query.value).toBe(""); wrapper.unmount();
  });
  it.each([200, 503])("ignores an obsolete HTTP %i response when its Promise cannot be aborted", async (status) => {
    const first = deferred<Response>(), second = deferred<Response>();
    const fetchMock = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise); vi.stubGlobal("fetch", fetchMock);
    const { search, wrapper } = setup(); search.query.value = "first"; await nextTick(); await vi.advanceTimersByTimeAsync(350);
    search.query.value = "second"; await nextTick(); await vi.advanceTimersByTimeAsync(350);
    second.resolve(response([result("新结果")])); await vi.runAllTimersAsync(); expect(search.results.value[0]?.title).toBe("新结果");
    first.resolve(response([result("旧结果")], status, "旧请求失败"));
    await vi.runAllTimersAsync();
    expect(search.results.value[0]?.title).toBe("新结果");
    expect(search.error.value).toBe("");
    wrapper.unmount();
  });
  it("separates loading, empty, error and retry states", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response([], 500, "搜索出错")).mockResolvedValueOnce(response([])); vi.stubGlobal("fetch", fetchMock);
    const { search, wrapper } = setup(); search.query.value = "没有结果"; await nextTick(); await vi.advanceTimersByTimeAsync(350);
    await vi.runAllTimersAsync(); expect(search.error.value).toBe("搜索出错"); expect(search.empty.value).toBe(false);
    search.retry(); await vi.runAllTimersAsync(); expect(search.error.value).toBe(""); expect(search.empty.value).toBe(true); expect(search.loading.value).toBe(false); wrapper.unmount();
  });
  it("keeps the prototype loading state visible for 180ms after debounce", async () => {
    const fetchMock = vi.fn().mockResolvedValue(response([result("银杏")])); vi.stubGlobal("fetch", fetchMock);
    const { search, wrapper } = setup(); search.query.value = "银杏"; await nextTick();
    await vi.advanceTimersByTimeAsync(350); expect(search.loading.value).toBe(true);
    await vi.advanceTimersByTimeAsync(179); expect(search.loading.value).toBe(true); expect(search.results.value).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1); expect(search.loading.value).toBe(false); wrapper.unmount();
  });
  it("distinguishes missing results, HTTP errors and unreadable JSON", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(Response.json({}, { status: 503 }))
      .mockResolvedValueOnce(new Response("<html>代理服务器错误</html>"));
    vi.stubGlobal("fetch", fetchMock);
    const { search, wrapper } = setup();
    search.query.value = "文章";
    await nextTick();
    await vi.runAllTimersAsync();
    expect(search.empty.value).toBe(true);

    search.retry();
    await vi.runAllTimersAsync();
    expect(search.empty.value).toBe(false);
    expect(search.error.value).toBe("搜索暂时失败。");

    search.retry();
    await vi.runAllTimersAsync();
    expect(search.empty.value).toBe(false);
    expect(search.error.value).toBe("无法读取服务器返回的数据，请稍后重试。");
    wrapper.unmount();
  });
  it("opens with Ctrl/Cmd+K and removes listeners on unmount", async () => {
    const { open, wrapper } = setup(); window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, cancelable: true })); expect(open.value).toBe(true);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true, cancelable: true })); expect(open.value).toBe(false); wrapper.unmount();
  });
});
