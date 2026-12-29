import type { HomeQuote } from "../common/site";

export async function fetchHitokoto(signal?: AbortSignal): Promise<HomeQuote | null> {
  const response = await fetch("https://v1.hitokoto.cn/?c=d&c=i&c=k", { signal });
  if (!response.ok) return null;
  const data = await response.json() as { hitokoto?: string; from?: string };
  if (!data.hitokoto) return null;
  return { text: data.hitokoto, source: data.from ?? "" };
}
