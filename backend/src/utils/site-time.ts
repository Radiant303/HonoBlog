export const siteOffset = 8 * 60 * 60 * 1000;
export const dayMs = 24 * 60 * 60 * 1000;

export function formatBeijingDateTime(value: string): string {
  const local = new Date(Date.parse(value) + siteOffset);
  return local.toISOString().replace("Z", "+08:00");
}

// 访问统计与问答额度统一按北京时间划分自然日。
export function siteMidnight(timestamp: number) {
  return Math.floor((timestamp + siteOffset) / dayMs) * dayMs - siteOffset;
}
