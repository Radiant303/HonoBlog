import { isDecimalInteger, isLetterOrNumber, isPostSlug } from "@honoblog/markdown/characters";
import { AppError } from "../common/common";
export { isAsciiDigit, isAsciiAlphanumeric, isAsciiWordChar, isDecimalInteger } from "@honoblog/markdown/characters";

export function isHexadecimal(value: string): boolean {
  for (const char of value) {
    if (!"0123456789abcdefABCDEF".includes(char)) return false;
  }
  return value.length > 0;
}

export function removeSuffix(value: string, suffix: string): string {
  return value.endsWith(suffix) ? value.slice(0, value.length - suffix.length) : value;
}

export function normalizeLineEndings(text: string): string {
  return text.replaceAll("\r\n", "\n").replaceAll("\r", "\n");
}

export function hasLineBreakOrTab(text: string): boolean {
  return text.includes("\r") || text.includes("\n") || text.includes("\t");
}

export function codePointLength(value: string): number {
  return Array.from(value).length;
}

export function sliceCodePoints(value: string, start: number, length: number): string {
  return Array.from(value).slice(start, start + length).join("");
}

export function truncateCodePoints(value: string, maximum: number): string {
  return sliceCodePoints(value, 0, maximum);
}

export function asciiLower(value: string): string {
  // 搜索偏移量以原文为准。对整段文本调用 toLowerCase 可能改变非 ASCII 字符的长度。
  let result = "";
  let start = 0;
  for (let index = 0; index < value.length; index++) {
    const char = value.charAt(index);
    if (char < "A" || char > "Z") continue;
    result += value.slice(start, index) + char.toLowerCase();
    start = index + 1;
  }
  return result + value.slice(start);
}

export function literalOffset(value: string, query: string): number {
  const normalizedValue = asciiLower(value);
  const utf16Offset = normalizedValue.indexOf(asciiLower(query));
  return utf16Offset < 0 ? -1 : Array.from(normalizedValue.slice(0, utf16Offset)).length;
}

export function assertText(
  value: unknown,
  field: string,
  maximum: number,
  minimum = 1,
): string {
  if (typeof value !== "string") {
    throw new AppError("INVALID_ARGUMENT", `${field} 必须是字符串。`, 400);
  }
  const normalized = value.trim();
  const length = codePointLength(normalized);
  if (length < minimum || length > maximum) {
    throw new AppError(
      "INVALID_ARGUMENT",
      `${field} 长度必须在 ${minimum}–${maximum} 字之间。`,
      400,
    );
  }
  return normalized;
}

export function normalizePostSlug(value: unknown): string {
  const slug = assertText(value, "slug", 128).normalize("NFKC").toLowerCase();
  if (!isPostSlug(slug)) {
    throw new AppError(
      "INVALID_ARGUMENT",
      "slug 必须是单个路径段，不能包含路径分隔符、查询串或片段。",
      400,
    );
  }
  return slug;
}

export function slugifyTaxonomy(value: string): string {
  let slug = "";
  let separators = "";
  for (const char of value.normalize("NFKC").trim().toLowerCase()) {
    if (isLetterOrNumber(char)) {
      // 只在两个字母或数字之间保留分隔符，省去首尾的连字符和下划线。
      if (slug) slug += separators;
      slug += char;
      separators = "";
    } else if (char === "_") {
      separators += char;
    } else if ((char === "-" || char.trim() === "") && !separators.endsWith("-")) {
      separators += "-";
    }
  }
  return slug;
}

export function normalizeTaxonomySlug(value: string, kind: "标签" | "分类"): string {
  const slug = slugifyTaxonomy(value);
  if (!slug || codePointLength(slug) > 64) {
    throw new AppError("INVALID_ARGUMENT", `${kind} slug 无效或超过 64 字。`, 400);
  }
  return slug;
}

function isTwoDigits(value: string | undefined): boolean {
  return value?.length === 2 && isDecimalInteger(value);
}

function hasIsoDateFormat(date: string): boolean {
  const [year, month, day, extra] = date.split("-", 4);
  return year?.length === 4 && isDecimalInteger(year) && isTwoDigits(month) && isTwoDigits(day) && extra === undefined;
}

function hasZonedTimeFormat(time: string): boolean {
  // 只接受 Z 或 ±HH:MM，具体日期和时间范围由 Date.parse 校验。
  const zone = time.endsWith("Z") ? "Z" : time.slice(-6);
  if (zone !== "Z") {
    if (zone[0] !== "+" && zone[0] !== "-") return false;
    const [hours, minutes] = zone.slice(1).split(":");
    if (!isTwoDigits(hours) || !isTwoDigits(minutes)) return false;
  }
  const [hour, minute, seconds, extra] = time.slice(0, -zone.length).split(":", 4);
  if (!isTwoDigits(hour) || !isTwoDigits(minute) || extra !== undefined) return false;
  if (seconds === undefined) return true;
  const [whole, fraction, remainder] = seconds.split(".", 3);
  if (!isTwoDigits(whole) || remainder !== undefined) return false;
  return fraction === undefined || (fraction.length <= 3 && isDecimalInteger(fraction));
}

export function normalizeDate(value: unknown, field = "date"): string {
  if (typeof value !== "string") {
    throw new AppError("INVALID_ARGUMENT", `${field} 必须是 ISO 日期字符串。`, 400);
  }
  const input = value.trim();
  const separator = input.indexOf("T");
  const dateOnly = separator === -1;
  const date = dateOnly ? input : input.slice(0, separator);
  if (!hasIsoDateFormat(date) || (!dateOnly && !hasZonedTimeFormat(input.slice(separator + 1)))) {
    throw new AppError(
      "INVALID_ARGUMENT",
      `${field} 必须是日期或带时区的 ISO 8601 时间。`,
      400,
    );
  }

  const timestamp = Date.parse(dateOnly ? `${input}T00:00:00.000Z` : input);
  if (!Number.isFinite(timestamp)) {
    throw new AppError("INVALID_ARGUMENT", `${field} 不是有效日期。`, 400);
  }
  const normalized = new Date(timestamp).toISOString();
  if (dateOnly && normalized.slice(0, 10) !== input) {
    throw new AppError("INVALID_ARGUMENT", `${field} 不是有效日期。`, 400);
  }
  return normalized;
}

export function assertInteger(
  value: unknown,
  field: string,
  minimum: number,
  maximum: number,
): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < minimum ||
    value > maximum
  ) {
    throw new AppError(
      "INVALID_ARGUMENT",
      `${field} 必须是 ${minimum}–${maximum} 之间的整数。`,
      400,
    );
  }
  return value;
}

export function snippetAtOffset(value: string, offset: number): string {
  const start = Math.max(0, offset - 60);
  return sliceCodePoints(value, start, 160);
}
