import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import BlogChat from "../src/components/site/BlogChat.vue";

describe("AI launcher", () => {
  it("keeps the button accessible while separating its animated SVG details", async () => {
    const wrapper = mount(BlogChat, { props: { turns: [], busy: false } });
    const button = wrapper.get(".bc-launch");
    expect(button.attributes("aria-label")).toBe("打开 AI 对话");
    expect(wrapper.get(".bc-launch-icon").attributes("aria-hidden")).toBe("true");
    expect(wrapper.findAll(".bc-launch-eye")).toHaveLength(2);
    expect(wrapper.get(".bc-launch-trace").attributes("d")).toBe(wrapper.get(".bc-launch-bubble").attributes("d"));
    expect(wrapper.get(".bc-launch-trace").attributes("pathLength")).toBe("1");
    expect(wrapper.find(".bc-launch-spark").exists()).toBe(true);
    expect(wrapper.find(".bc-launch-smile").exists()).toBe(true);

    await button.trigger("click");
    expect(wrapper.find("#bc-panel").exists()).toBe(true);
    expect(wrapper.get(".bc-head").element.firstElementChild?.textContent).toBe("博客助手");
    expect(button.attributes("aria-expanded")).toBe("true");
    wrapper.unmount();
  });
});
