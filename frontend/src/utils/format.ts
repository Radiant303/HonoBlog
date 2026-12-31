import type { Locale } from "../common/i18n";
import type { Heading } from "../common/types";
import { renderedHeadings, replaceHtmlTags } from "@honoblog/markdown/rendered-html";
import { siteBaseUrl, withoutTrailingSlashes } from "./sitePath";
import { beijingDateTime, millisecondsPerDay, parseBeijingDateTime } from "./siteTime";

export function formatDate(value: string): string {
  return beijingDateTime(value).slice(0, 10).replaceAll("-", "/");
}

export function formatAdminDate(value: string): string {
  return beijingDateTime(value).slice(0, 16).replace("T", " ");
}

export function formatCommentDate(value: string, locale: Locale = "zh-CN"): string {
  return new Date(value).toLocaleString(locale, { timeZone: "Asia/Shanghai" });
}

export function formatPostDate(value: string, locale: Locale = "zh-CN"): string {
  const date = new Date(value);
  if (locale === "en-US") {
    return date.toLocaleDateString(locale, { timeZone: "Asia/Shanghai", dateStyle: "full" });
  }
  const parts = new Intl.DateTimeFormat(locale, {
    year: "2-digit", month: "numeric", day: "numeric", weekday: "long", timeZone: "Asia/Shanghai",
  }).formatToParts(date);
  const findPartValue = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  return `${findPartValue("year")} 年 ${findPartValue("month")} 月 ${findPartValue("day")} 日 ${findPartValue("weekday")}`;
}

export function formatPublishedDate(value: string, locale: Locale = "zh-CN"): string {
  if (locale === "en-US") {
    return new Date(value).toLocaleString(locale, { timeZone: "Asia/Shanghai", dateStyle: "long", timeStyle: "medium" });
  }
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
  const normalized = path === "/page/1" ? "/" : withoutTrailingSlashes(path) || "/";
  const encodedPath = normalized.split("/").map((segment) => encodeURIComponent(segment)).join("/");
  return `${siteBaseUrl(origin)}${encodedPath}`;
}

export function isOutdated(date: string, lastMod: string | null, now: Date): boolean {
  return now.getTime() - Date.parse(lastMod ?? date) > 30 * millisecondsPerDay;
}

export function dateProgress(now: Date, locale: Locale = "zh-CN") {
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
    today: now.toLocaleDateString(locale, { timeZone: "Asia/Shanghai" }),
    dayProgress: (now.getTime() - midnight.getTime()) / millisecondsPerDay * 100,
    yearProgress: `${(elapsedDays / days * 100).toFixed(5)}%`,
  };
}

export function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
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

export function collapseWhitespace(text: string): string {
  let result = "";
  let pendingSpace = false;
  for (const character of text) {
    if (character.trim() === "") {
      pendingSpace = result.length > 0;
      continue;
    }
    if (pendingSpace) result += " ";
    result += character;
    pendingSpace = false;
  }
  return result;
}

export function extractTextDescription(html: string): string {
  return collapseWhitespace(replaceHtmlTags(html, " ", { keepEmptyTags: true })).slice(0, 150);
}

export function headingsFromHtml(html: string): Heading[] {
  const result: Heading[] = [];
  const holder = typeof document === "undefined" ? null : document.createElement("div");
  for (const { depth, id, content } of renderedHeadings(html)) {
    let text: string;
    if (holder) {
      holder.innerHTML = content;
      text = holder.textContent ?? "";
    } else {
      text = decodeBasicEntities(replaceHtmlTags(content, "", { keepEmptyTags: true }));
    }
    result.push({ depth, id, text });
  }
  return result;
}
