import { renderMarkdown } from "@honoblog/markdown";

export type PreviewResult = { html: string; wordCount: number } | null;

self.onmessage = async ({ data }: MessageEvent<string>) => {
  try {
    const { html, wordCount } = await renderMarkdown(data);
    self.postMessage({ html, wordCount });
  } catch {
    self.postMessage(null);
  }
};
