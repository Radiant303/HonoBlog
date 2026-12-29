import type { Heading } from "../common/types";
import { beijingDateTime, millisecondsPerDay, parseBeijingDateTime } from "./siteTime";

export function formatDate(value: string): string {
  return beijingDateTime(value).slice(0, 10).replaceAll("-", "/");
}

export function formatAdminDate(value: string): string {
  return beijingDateTime(value).slice(0, 16).replace("T", " ");
}

export function formatCommentDate(value: string): string {
  return new Date(value).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" });
}

export function formatPostDate(value: string): string {
  const date = new Date(value);
  const parts = new Intl.DateTimeFormat("zh-CN", {
    year: "2-digit", month: "numeric", day: "numeric", weekday: "long", timeZone: "Asia/Shanghai",
  }).formatToParts(date);
  const findPartValue = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  return `${findPartValue("year")} 年 ${findPartValue("month")} 月 ${findPartValue("day")} 日 ${findPartValue("weekday")}`;
}

export function formatPublishedDate(value: string): string {
  const date = beijingDateTime(value);
  return `${date.slice(0, 4)} 年 ${date.slice(5, 7)} 月 ${date.slice(8, 10)} 日 ${date.slice(11)}`;
}

export function shortDate(value: string): string {
  return beijingDateTime(value).slice(5, 10);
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
  return now.getTime() - Date.parse(lastMod ?? date) > 30 * millisecondsPerDay;
}

export function dateProgress(now: Date) {
  const today = beijingDateTime(now).slice(0, 10);
  const year = Number(today.slice(0, 4));
  const start = Date.UTC(year, 0, 1);
  const elapsedDays = (Date.parse(today) - start) / millisecondsPerDay;
  const days = (Date.UTC(year + 1, 0, 1) - start) / millisecondsPerDay;
  const midnight = parseBeijingDateTime(today + "T00:00:00");
  return {
    dayOfYear: elapsedDays,
    days,
    year,
    today: now.toLocaleDateString("zh-CN", { timeZone: "Asia/Shanghai" }),
    dayProgress: (now.getTime() - midnight.getTime()) / millisecondsPerDay * 100,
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
