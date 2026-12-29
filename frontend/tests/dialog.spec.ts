import { afterEach, describe, expect, it, vi } from "vitest";
import { mount } from "@vue/test-utils";
import { defineComponent, nextTick, ref } from "vue";
import App from "../src/App.vue";
import ModalDialog from "../src/components/shared/ModalDialog.vue";
import { useFocusTrap } from "../src/composables/useFocusTrap";

function mountSearch() {
  return mount(App, { attachTo: document.body, global: { stubs: { RouterView: true, ToastHost: true } } });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
  document.body.style.overflow = "";
});
describe("search dialog keyboard behavior", () => {
  it("ignores composing and repeated keys, and restores focus when the app unmounts", async () => {
    const trigger = document.createElement("button");
    document.body.append(trigger);
    trigger.focus();
    const wrapper = mountSearch();
    const shortcut = (options: KeyboardEventInit) => window.dispatchEvent(new KeyboardEvent("keydown", {
      key: "k", ctrlKey: true, cancelable: true, ...options,
    }));
    shortcut({ isComposing: true });
    shortcut({ repeat: true });
    await wrapper.vm.$nextTick();
    expect(document.querySelector(".search-panel")).toBeNull();
    shortcut({});
    await wrapper.vm.$nextTick();
    expect(document.activeElement).toBe(document.querySelector(".search-input"));
    expect(document.body.style.overflow).toBe("hidden");
    wrapper.unmount();
    expect(document.activeElement).toBe(trigger);
    expect(document.body.style.overflow).toBe("");
    expect(shortcut({})).toBe(true);
  });
  it("opens, closes with Escape and restores focus without a pending request", async () => {
    const fetchMock = vi.fn().mockImplementation(() => new Promise(() => {})); vi.stubGlobal("fetch", fetchMock);
    const trigger = document.createElement("button"); document.body.append(trigger); trigger.focus();
    const wrapper = mountSearch();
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
    const wrapper = mountSearch();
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
    const wrapper = mountSearch();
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

it("keeps Tab and Shift+Tab in the modal and restores the previous scroll setting", () => {
  const trigger = document.createElement("button");
  document.body.append(trigger);
  trigger.focus();
  document.body.style.overflow = "auto";
  const wrapper = mount(ModalDialog, {
    attachTo: document.body,
    props: { title: "分享" },
    slots: { default: '<button id="copy">复制</button>' },
  });
  try {
    const close = document.querySelector('.modal-heading button');
    expect(document.activeElement).toBe(close);
    expect(document.body.style.overflow).toBe("hidden");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey: true }));
    expect(document.activeElement).toBe(document.getElementById("copy"));
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab" }));
    expect(document.activeElement).toBe(close);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(wrapper.emitted("close")).toHaveLength(1);
  } finally {
    wrapper.unmount();
  }
  expect(document.activeElement).toBe(trigger);
  expect(document.body.style.overflow).toBe("auto");
});

it("focuses a newly mounted drawer and waits for the trigger to become interactive again", async () => {
  const wrapper = mount(defineComponent({
    setup() {
      const open = ref(false);
      const panel = ref<HTMLElement | null>(null);
      const input = ref<HTMLInputElement | null>(null);
      useFocusTrap(open, panel, () => { open.value = false; }, input);
      return { open, panel, input };
    },
    template: `<button :inert="open" @click="open = true">导航</button>
      <nav v-if="open" ref="panel"><a href="/">首页</a><input ref="input"></nav>`,
  }), { attachTo: document.body });
  try {
    const button = wrapper.get("button");
    button.element.focus();
    await button.trigger("click");
    await nextTick();
    await nextTick();
    expect(document.activeElement).toBe(wrapper.get("input").element);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await nextTick();
    await nextTick();
    expect(wrapper.find("nav").exists()).toBe(false);
    expect(document.activeElement).toBe(button.element);
    expect(document.body.style.overflow).toBe("");
  } finally {
    wrapper.unmount();
  }
});
