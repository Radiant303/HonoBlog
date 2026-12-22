import { beforeEach, describe, expect, it } from "vitest";
import { applyHead } from "../src/utils/seo";
import type { HeadMeta } from "../src/common/types";

const baseMeta: HeadMeta = {
  title: "示例文章",
  description: "文章摘要",
  author: "作者",
  canonical: "https://blog.example/posts/one",
  noindex: false,
};

beforeEach(() => {
  document.head.innerHTML = [
    '<meta name="description" content="">',
    '<meta name="author" content="">',
    '<meta property="og:title" content="">',
    '<meta property="og:description" content="">',
    '<meta property="og:url" content="">',
    '<meta property="twitter:title" content="">',
    '<meta property="twitter:description" content="">',
    '<meta name="robots" content="">',
    '<link rel="canonical" href="">',
  ].join("");
});

describe("applyHead", () => {
  it("从无封面页面进入有封面文章时创建图片元数据，且不重复添加", () => {
    applyHead({ ...baseMeta, image: "https://blog.example/cover-a.png" });
    expect(document.head.querySelectorAll('meta[property="og:image"]')).toHaveLength(1);
    expect(document.head.querySelector('meta[property="og:image"]')?.getAttribute("content")).toBe("https://blog.example/cover-a.png");
    expect(document.head.querySelector('meta[property="twitter:image"]')?.getAttribute("content")).toBe("https://blog.example/cover-a.png");

    applyHead({ ...baseMeta, image: "https://blog.example/cover-b.png" });
    expect(document.head.querySelectorAll('meta[property="og:image"]')).toHaveLength(1);
    expect(document.head.querySelector('meta[property="og:image"]')?.getAttribute("content")).toBe("https://blog.example/cover-b.png");
  });

  it("封面移除后再次设置封面仍能恢复图片元数据", () => {
    applyHead({ ...baseMeta, image: "https://blog.example/first.png" });
    applyHead(baseMeta);
    expect(document.head.querySelector('meta[property="og:image"]')).toBeNull();
    expect(document.head.querySelector('meta[property="twitter:image"]')).toBeNull();

    applyHead({ ...baseMeta, image: "https://blog.example/restored.png", noindex: true });
    expect(document.head.querySelectorAll('meta[property="og:image"]')).toHaveLength(1);
    expect(document.head.querySelector('meta[property="og:image"]')?.getAttribute("content")).toBe("https://blog.example/restored.png");
    expect(document.head.querySelector('meta[property="twitter:image"]')?.getAttribute("content")).toBe("https://blog.example/restored.png");
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe("noindex");
  });
});
