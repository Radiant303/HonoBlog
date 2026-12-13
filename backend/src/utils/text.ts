import { AppError } from "../common/common";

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
  return value.replace(/[A-Z]/g, (letter) => letter.toLowerCase());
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
  if (!/^[\p{L}\p{N}][\p{L}\p{N}._~-]*$/u.test(slug)) {
    throw new AppError(
      "INVALID_ARGUMENT",
      "slug 必须是单个路径段，不能包含路径分隔符、查询串或片段。",
      400,
    );
  }
  return slug;
}

export function slugifyTaxonomy(value: string): string {
  return value
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/\s+/gu, "-")
    .replace(/[^\p{L}\p{N}_-]/gu, "")
    .replace(/-+/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "");
}

export function normalizeTaxonomySlug(value: string, kind: "标签" | "分类"): string {
  const slug = slugifyTaxonomy(value);
  if (!slug || codePointLength(slug) > 64) {
    throw new AppError("INVALID_ARGUMENT", `${kind} slug 无效或超过 64 字。`, 400);
  }
  return slug;
}

export function normalizeDate(value: unknown, field = "date"): string {
  if (typeof value !== "string") {
    throw new AppError("INVALID_ARGUMENT", `${field} 必须是 ISO 日期字符串。`, 400);
  }
  const input = value.trim();
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(input);
  const withTimezone = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(
    input,
  );

  if (!dateOnly && !withTimezone) {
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

export function literalSnippet(value: string, query: string): { snippet: string; offset: number } {
  const offset = literalOffset(value, query);
  const start = Math.max(0, offset - 60);
  return {
    snippet: offset < 0 ? truncateCodePoints(value, 160) : sliceCodePoints(value, start, 160),
    offset,
  };
}
