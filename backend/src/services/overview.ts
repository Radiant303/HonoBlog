import type { AppDatabase } from '../database/connection';
import { OverviewRepository } from '../database/overview';
import { invalid, isoDate, objectFields, pagination } from '../utils/validation';
import { assertText, isHexadecimal } from '../utils/text';
import { siteMidnight, siteOffset, dayMs } from '../utils/site-time';

const intervalCounts = { week: 7, month: 30, quarter: 13, half: 6, year: 12 };
const defaultUsageDays = 30;
const minUsageTimeMs = Date.parse('0001-01-01T00:00:00.000Z');
const maxUsageTimeMs = Date.parse('9999-12-31T23:59:59.999Z');

function isViewEventId(value: unknown): value is string {
  if (typeof value !== 'string' || value.length !== 36) return false;
  const groups = value.split('-');
  const lengths = [8, 4, 4, 4, 12];
  if (groups.length !== lengths.length) return false;
  if (!groups.every((group, index) => group.length === lengths[index] && isHexadecimal(group))) return false;
  // 浏览事件只接受 UUID v4，第三组标记版本，第四组标记变体。
  return groups[2]!.startsWith('4') && '89abAB'.includes(groups[3]!.charAt(0));
}

function decodeViewPath(path: unknown): string {
  if (typeof path !== 'string' || path.length > 1024 || !path.startsWith('/')) invalid('页面路径无效。');
  if (path === '/') return path;
  const segments = path.slice(1).split('/');
  if (segments.length > 2 || segments.includes('')) invalid('页面路径无效。');

  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return invalid('页面路径无效。');
  }
  // 编码后的斜杠不能改变上报页面的路径层级。
  const hasEncodedSlash = decoded.slice(1).split('/').length !== segments.length;
  const hasForbiddenChar = Array.from(decoded).some(char => '?#\\'.includes(char) || char.charCodeAt(0) < 32);
  if (hasEncodedSlash || hasForbiddenChar) invalid('页面路径无效。');
  return decoded;
}

function periods(range: string, now: Date) {
  if (!Object.hasOwn(intervalCounts, range)) invalid('未知的统计范围。');
  const count = intervalCounts[range as keyof typeof intervalCounts];
  const nowMs = now.getTime();
  const midnight = siteMidnight(nowMs);
  const local = new Date(nowMs + siteOffset);
  const daysPerInterval = range === 'quarter' ? 7 : 1;

  function intervalStart(index: number) {
    const remaining = count - index;
    if (range === 'half' || range === 'year') {
      const month = local.getUTCMonth() + 1 - remaining;
      return Date.UTC(local.getUTCFullYear(), month, 1) - siteOffset;
    }
    const tomorrow = midnight + dayMs;
    return tomorrow - remaining * daysPerInterval * dayMs;
  }

  const intervals = Array.from({ length: count }, (_, index) => ({
    start: new Date(intervalStart(index)).toISOString(),
    end: new Date(Math.min(intervalStart(index + 1), nowMs + 1)).toISOString(),
  }));
  return {
    intervals,
    today: new Date(midnight).toISOString(),
    yesterday: new Date(midnight - dayMs).toISOString(),
  };
}

export class OverviewService {
  private readonly repo: OverviewRepository;

  constructor(private readonly db: AppDatabase, private readonly clock = () => new Date()) {
    this.repo = new OverviewRepository(db);
  }

  record(input: unknown, visitor: string) {
    const { path, eventId } = objectFields(input, ['path', 'eventId']);
    if (!isViewEventId(eventId)) {
      invalid('浏览事件编号无效。');
    }
    const decoded = decodeViewPath(path);

    this.db.transaction(() => {
      const key = this.repo.pageKey(decoded);
      if (!key) invalid('该页面不可访问。');
      this.repo.record(eventId.toLowerCase(), visitor, key, this.clock().toISOString());
    });
  }

  read(range = 'month') {
    const now = this.clock();
    const { intervals, today, yesterday } = periods(range, now);
    const start = intervals[0]!.start;
    const end = intervals.at(-1)!.end;
    return this.db.transaction(() => {
      const totals = this.repo.totals(start, end, today, yesterday);
      const chat = this.repo.chatTotals(start, end);
      const { comments, replies, likes } = this.repo.interactions(start, end);
      const visits = this.repo.buckets(intervals);
      const usage = this.repo.chatBuckets(intervals);
      return {
        range,
        timezone: 'Asia/Shanghai',
        updatedAt: now.toISOString(),
        start,
        ...totals,
        comments,
        replies,
        likes,
        chat,
        interactions: comments + replies + likes,
        series: intervals.map((interval, index) => ({ ...interval, ...visits[index]!, ...usage[index]! })),
      };
    });
  }

  usage(query: Record<string, string | undefined>) {
    const text = (key: string) => query[key]?.trim() ? assertText(query[key], key, 200) : '';
    const status = text('status');
    const kind = text('kind');
    const mode = text('mode');
    if (
      !['', 'answer', 'conversation', 'error', 'cancelled', 'running'].includes(status) ||
      !['', 'guest', 'account', 'legacy'].includes(kind) ||
      !['', 'requests', 'readers'].includes(mode)
    ) {
      invalid('筛选条件无效。');
    }

    const now = this.clock().getTime();
    const until = query.to ? Date.parse(isoDate(query.to)) : now;
    const since = query.from ? Date.parse(isoDate(query.from)) : siteMidnight(until) - (defaultUsageDays - 1) * dayMs;
    // 查询不含结束时刻。将截止时间后移 1 毫秒，才能计入最后一毫秒的记录。
    const endExclusive = until + 1;
    if (until < since || endExclusive > maxUsageTimeMs || since < minUsageTimeMs) invalid('时间范围无效。');
    return this.repo.usage({
      ...pagination(query),
      status,
      kind,
      grouped: mode === 'readers',
      model: text('model'),
      reader: text('reader'),
      requestId: text('requestId'),
      ip: text('ip'),
      start: new Date(since).toISOString(),
      end: new Date(endExclusive).toISOString(),
    });
  }

  chatReaders(query: Record<string, string | undefined>) {
    const { page, pageSize } = pagination(query);
    const { intervals } = periods(query.range ?? 'month', this.clock());
    return this.repo.chatReaders(intervals[0]!.start, intervals.at(-1)!.end, page, pageSize);
  }
}
