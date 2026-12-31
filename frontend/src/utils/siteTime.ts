export const millisecondsPerDay = 24 * 60 * 60 * 1000;

// 与后端统计一致，站点的自然日按北京时间（UTC+8）划分。
const beijingOffset = 8 * 60 * 60 * 1000;

export function beijingDateTime(value: string | Date = new Date()): string {
  const timestamp = typeof value === "string" ? Date.parse(value) : value.getTime();
  return new Date(timestamp + beijingOffset).toISOString().slice(0, 19);
}

// datetime-local 不含时区，不能按浏览器所在时区解析。
export function parseBeijingDateTime(value: string): Date {
  return new Date(value + "+08:00");
}

export type DatePreset = "today" | "sevenDays" | "thirtyDays" | "week" | "month";

export function beijingDateRange(preset: DatePreset, now = new Date()) {
  // 在北京日期上用 UTC 日历方法计算，避开浏览器所在时区的夏令时切换。
  const start = new Date(beijingDateTime(now).slice(0, 10));
  const end = new Date(start);
  if (preset === "week") {
    start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7);
    end.setUTCFullYear(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + 6);
  } else if (preset === "month") {
    start.setUTCDate(1);
    end.setUTCMonth(end.getUTCMonth() + 1, 0);
  } else if (preset === "sevenDays" || preset === "thirtyDays") {
    start.setUTCDate(start.getUTCDate() - (preset === "sevenDays" ? 7 : 30) + 1);
  }
  return {
    from: start.toISOString().slice(0, 10) + "T00:00:00",
    to: end.toISOString().slice(0, 10) + "T23:59:59",
  };
}
