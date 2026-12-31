import { expect, test } from "vitest";
import { messagesFor, resolveLocale } from "../src/common/i18n";
import { apiMessage } from "../src/common/i18n/errors";
import { formatPostDate, formatPublishedDate } from "../src/utils/format";

test("缺少语言或语言无效时使用简体中文", () => {
  expect(resolveLocale()).toBe("zh-CN");
  expect(messagesFor("unknown").home).toBe("首页");
  expect(messagesFor("en-US").postCount(1)).toBe("1 post.");
  expect(messagesFor("en-US").postCount(2)).toBe("2 posts.");
});

test("英文日期也按北京时间划分自然日", () => {
  const date = "2025-12-31T16:05:00Z";
  expect(formatPostDate(date, "en-US")).toBe("Thursday, January 1, 2026");
  expect(formatPublishedDate(date, "en-US")).toContain("January 1, 2026");
});

test("英文界面翻译已知接口错误，保留未识别的错误详情", () => {
  const previous = document.documentElement.lang;
  try {
    document.documentElement.lang = "en-US";
    expect(apiMessage("CONFLICT", "记录已变更")).toContain("Refresh");
    expect(apiMessage("INVALID_ARGUMENT", "其他校验失败")).toBe("其他校验失败");
    document.documentElement.lang = "zh-CN";
    expect(apiMessage("CONFLICT", "记录已变更")).toBe("记录已变更");
  } finally {
    document.documentElement.lang = previous;
  }
});
