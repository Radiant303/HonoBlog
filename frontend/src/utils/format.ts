import type { Heading } from "../common/types";

export function formatDate(value: string): string {
  return new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "UTC" }).format(new Date(value));
}

const adminDate = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
});

export function formatAdminDate(value: string): string {
  return adminDate.format(new Date(value)).replaceAll("/", "-");
}

export function formatPostDate(value: string): string {
  const date = new Date(value);
  const parts = new Intl.DateTimeFormat("zh-CN", {
    year: "2-digit", month: "numeric", day: "numeric", weekday: "long", timeZone: "UTC",
  }).formatToParts(date);
  const findPartValue = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  return `${findPartValue("year")} 年 ${findPartValue("month")} 月 ${findPartValue("day")} 日 ${findPartValue("weekday")}`;
}

export function formatModifiedDate(value: string): string {
  const date = new Date(value);
  const pad = (number: number) => String(number).padStart(2, "0");
  return `${date.getUTCFullYear()} 年 ${pad(date.getUTCMonth() + 1)} 月 ${pad(date.getUTCDate())} 日 ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
}

export function shortDate(value: string): string {
  return value.slice(5, 10);
}

export function pagePath(page: number): string {
  return page <= 1 ? "/" : `/page/${page}`;
}

export function canonicalUrl(origin: string, path: string): string {
  const normalized = path === "/page/1" ? "/" : path.replace(/\/+$/, "") || "/";
  const encodedPath = normalized.split("/").map((segment) => encodeURIComponent(segment)).join("/");
  return `${origin.replace(/\/$/, "")}${encodedPath}`;
}

export function isOutdated(date: string, lastMod: string | null, now: Date): boolean {
  return now.getTime() - Date.parse(lastMod ?? date) > 30 * 24 * 60 * 60 * 1000;
}

export function dateProgress(now: Date): { dayOfYear: number; days: number; year: number; today: string; yearProgress: string } {
  const start = new Date(now.getFullYear(), 0, 1).getTime();
  const end = new Date(now.getFullYear() + 1, 0, 1).getTime();
  const elapsedDays = Math.floor((now.getTime() - start) / 86400000);
  const days = Math.round((end - start) / 86400000);
  return {
    dayOfYear: elapsedDays,
    days,
    year: now.getFullYear(),
    today: now.toLocaleDateString("zh-CN"),
    yearProgress: `${(elapsedDays / days * 100).toFixed(5)}%`,
  };
}

export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

const basicEntities: Array<[string, string]> = [
  ["&amp;", "&"],
  ["&lt;", "<"],
  ["&gt;", ">"],
  ["&quot;", '"'],
  ["&#39;", "'"],
];

function decodeBasicEntities(value: string): string {
  let text = value;
  for (const [entity, character] of basicEntities) {
    text = text.replaceAll(entity, character);
  }
  return text;
}

export function headingsFromHtml(html: string): Heading[] {
  const result: Heading[] = [];
  const holder = typeof document === "undefined" ? null : document.createElement("div");
  for (const match of html.matchAll(/<h([1-6])\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/h\1>/g)) {
    const [, level, id, rawContent] = match;
    if (!level || !id || rawContent === undefined) continue;
    let text = rawContent.replace(/<[^>]+>/g, "");
    if (holder) {
      holder.innerHTML = rawContent;
      text = holder.textContent ?? "";
    } else {
      text = decodeBasicEntities(text);
    }
    result.push({ depth: Number(level), id, text });
  }
  return result;
}

export function isGrayDay(now: Date): boolean {
  const monthDay = `${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return ["04-04", "05-12", "07-07", "09-18", "12-13"].includes(monthDay);
}
