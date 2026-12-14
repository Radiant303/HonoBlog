import { afterEach, describe, expect, it, vi } from "vitest";
import { mount } from "@vue/test-utils";
import SearchDialog from "../src/components/site/SearchDialog.vue";

afterEach(() => { vi.restoreAllMocks(); document.body.innerHTML = ""; });
describe("search dialog keyboard behavior", () => {
  it("opens, closes with Escape and restores focus without a pending request", async () => {
    const fetchMock = vi.fn().mockImplementation(() => new Promise(() => {})); vi.stubGlobal("fetch", fetchMock);
    const trigger = document.createElement("button"); document.body.append(trigger); trigger.focus();
    const wrapper = mount(SearchDialog, { attachTo: document.body });
    window.dispatchEvent(new Event("site-search-open")); await wrapper.vm.$nextTick(); await wrapper.vm.$nextTick();
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    const input = document.querySelector<HTMLInputElement>('.search-panel > input.search-input')!;
    expect(input).not.toBeNull(); expect(input.type).toBe("text"); expect(input.placeholder).toBe("Search...");
    expect(document.querySelector('.search-state svg')).not.toBeNull();
    expect(document.querySelector('.search-brand')).toBeNull(); expect(document.querySelector('.search-footer')).toBeNull();
    expect(document.activeElement).toBe(input);
    input.value = "银杏"; input.dispatchEvent(new Event("input")); await new Promise((resolve) => setTimeout(resolve, 380));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.search-state svg.spin')).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true })); await wrapper.vm.$nextTick();
    expect(document.querySelector('[role="dialog"]')).toBeNull(); expect(fetchMock.mock.calls[0]![1].signal.aborted).toBe(true);
    expect(document.activeElement).toBe(trigger); wrapper.unmount();
  });
  it("renders the prototype result count, title and snippet", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ items: [{ title: "银杏文章", slug: "ginkgo", url: "/posts/ginkgo", snippet: "银杏叶在秋天变黄。" }] }), { status: 200, headers: { "content-type": "application/json" } })); vi.stubGlobal("fetch", fetchMock);
    const wrapper = mount(SearchDialog, { attachTo: document.body });
    window.dispatchEvent(new Event("site-search-open")); await wrapper.vm.$nextTick();
    const input = document.querySelector<HTMLInputElement>(".search-input")!;
    input.value = "银杏"; input.dispatchEvent(new Event("input"));
    await vi.waitFor(() => expect(document.querySelectorAll(".search-result")).toHaveLength(1));
    expect(document.querySelector(".search-count")?.textContent).toBe("找到以下 1 条结果");
    expect(document.querySelector(".search-result-title")?.textContent).toBe("银杏文章");
    expect(document.querySelector(".search-result p")?.textContent).toBe("银杏叶在秋天变黄。");
    expect(document.querySelector(".search-result > span")).toBeNull(); expect(document.querySelector(".search-brand")).toBeNull();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true })); await wrapper.vm.$nextTick(); wrapper.unmount();
  });
  it("keeps the search icon during debounce before loading and empty states", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ items: [] }), { status: 200, headers: { "content-type": "application/json" } })); vi.stubGlobal("fetch", fetchMock);
    const wrapper = mount(SearchDialog, { attachTo: document.body });
    window.dispatchEvent(new Event("site-search-open")); await wrapper.vm.$nextTick();
    const input = document.querySelector<HTMLInputElement>(".search-input")!;
    input.value = "没有结果"; input.dispatchEvent(new Event("input")); await wrapper.vm.$nextTick();
    expect(document.querySelector(".search-state svg")).not.toBeNull(); expect(document.querySelector(".search-state svg.spin")).toBeNull();
    expect(document.querySelector(".search-state")?.textContent).not.toBe("无内容");
    await vi.waitFor(() => expect(document.querySelector(".search-state svg.spin")).not.toBeNull());
    await vi.waitFor(() => expect(document.querySelector(".search-state")?.textContent).toBe("无内容"));
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true })); await wrapper.vm.$nextTick(); wrapper.unmount();
  });
});
