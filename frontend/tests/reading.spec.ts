import { mount } from "@vue/test-utils";
import { defineComponent, nextTick, ref } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import { calculateReadingProgress, useReadingProgress } from "../src/composables/useReadingProgress";
import type { Heading } from "../src/common/types";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

function requiredElement<T extends HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`缺少测试元素：${selector}`);
  return element;
}

function setNumberProperty(target: object, key: string, value: number): void {
  Object.defineProperty(target, key, { configurable: true, writable: true, value });
}

function installAnimationFrames() {
  let nextId = 1;
  const callbacks = new Map<number, FrameRequestCallback>();
  vi.stubGlobal("requestAnimationFrame", vi.fn((callback: FrameRequestCallback) => {
    const id = nextId++;
    callbacks.set(id, callback);
    return id;
  }));
  vi.stubGlobal("cancelAnimationFrame", vi.fn((id: number) => {
    callbacks.delete(id);
  }));
  return {
    callbacks,
    flush() {
      const pending = [...callbacks.values()];
      callbacks.clear();
      for (const callback of pending) callback(performance.now());
    },
  };
}

function mountReadingProgress() {
  document.body.innerHTML = [
    '<div id="markdown-wrapper"></div>',
    '<h2 id="a">A</h2>',
    '<h2 id="b">B</h2>',
    '<h2 id="c">C</h2>',
    '<nav id="toc"><span data-heading-index="0"></span><span data-heading-index="1"></span><span data-heading-index="2"></span></nav>',
  ].join("");
  const article = requiredElement<HTMLElement>("#markdown-wrapper");
  setNumberProperty(article, "offsetTop", 400);
  setNumberProperty(article, "offsetHeight", 2000);
  const tocElement = requiredElement<HTMLElement>("#toc");
  setNumberProperty(tocElement, "clientHeight", 80);
  tocElement.scrollTop = 0;

  const tops: Record<string, number> = { a: -100, b: -40, c: 120 };
  const rectSpies = ["a", "b", "c"].map((id) => {
    const element = requiredElement<HTMLElement>(`#${id}`);
    return vi.spyOn(element, "getBoundingClientRect").mockImplementation(() => new DOMRect(0, tops[id] ?? 0, 100, 20));
  });
  for (const [index, id] of ["a", "b", "c"].entries()) {
    const item = requiredElement<HTMLElement>(`[data-heading-index="${index}"]`);
    setNumberProperty(item, "offsetTop", [0, 100, 200][index] ?? 0);
    setNumberProperty(item, "offsetHeight", 20);
  }

  const headings = ref<Heading[]>([
    { id: "a", text: "A", depth: 2 },
    { id: "b", text: "B", depth: 2 },
    { id: "c", text: "C", depth: 2 },
  ]);
  const toc = ref<HTMLElement | null>(tocElement);
  const frames = installAnimationFrames();
  setNumberProperty(window, "scrollY", 500);
  window.innerHeight = 800;

  let state!: ReturnType<typeof useReadingProgress>;
  const wrapper = mount(defineComponent({
    setup() {
      state = useReadingProgress(headings, toc);
      return () => null;
    },
  }));
  return { wrapper, state, headings, tops, rectSpies, frames, tocElement, setScrollY: (value: number) => setNumberProperty(window, "scrollY", value) };
}

describe("reading progress boundaries", () => {
  it("uses the article footprint, floors percentages and clamps short pages", () => {
    expect(calculateReadingProgress(0, 400, 2000, 800)).toBe(0);
    expect(calculateReadingProgress(800, 400, 2000, 800)).toBe(50);
    expect(calculateReadingProgress(801, 400, 2000, 800)).toBe(50);
    expect(calculateReadingProgress(1600, 400, 2000, 800)).toBe(100);
    expect(calculateReadingProgress(9999, 400, 2000, 800)).toBe(100);
    expect(calculateReadingProgress(0, 400, 100, 800)).toBe(0);
    expect(calculateReadingProgress(10, 400, 100, 800)).toBe(100);
  });

  it("每个动画帧每个标题最多测量一次位置，并保留当前标题与目录滚动行为", () => {
    const view = mountReadingProgress();
    expect(view.state.active.value).toBe("b");

    for (const spy of view.rectSpies) spy.mockClear();
    view.tops.a = -120;
    view.tops.b = -60;
    view.tops.c = -10;
    view.setScrollY(600);
    window.dispatchEvent(new Event("scroll"));
    view.frames.flush();

    expect(view.state.active.value).toBe("c");
    expect(view.rectSpies.reduce((sum, spy) => sum + spy.mock.calls.length, 0)).toBe(3);
    expect(view.tocElement.scrollTop).toBe(200);

    for (const spy of view.rectSpies) spy.mockClear();
    view.tops.a = 20;
    view.tops.b = 40;
    view.tops.c = 120;
    view.tocElement.scrollTop = 200;
    view.setScrollY(550);
    window.dispatchEvent(new Event("scroll"));
    view.frames.flush();

    expect(view.state.active.value).toBe("b");
    expect(view.tocElement.scrollTop).toBe(40);
    expect(view.rectSpies.reduce((sum, spy) => sum + spy.mock.calls.length, 0)).toBe(3);
    view.wrapper.unmount();
  });

  it("标题更新排队的动画帧在组件卸载时会被取消", async () => {
    const view = mountReadingProgress();
    expect(view.frames.callbacks.size).toBe(0);
    view.headings.value = [...view.headings.value];
    await nextTick();
    expect(view.frames.callbacks.size).toBe(1);

    view.wrapper.unmount();
    expect(view.frames.callbacks.size).toBe(0);
  });
});
