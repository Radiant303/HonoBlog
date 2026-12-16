import type { AppDatabase } from '../database/connection';
import { OverviewRepository } from '../database/overview';
import { invalid, isoDate, objectFields, pagination } from '../utils/validation';
import { assertText } from '../utils/text';
import { siteMidnight, siteOffset as offset, dayMs as day } from '../utils/site-time';

const counts = { week:7, month:30, quarter:13, half:6, year:12 };
function periods(range:string, now:Date) {
  if (!Object.hasOwn(counts,range)) invalid('未知的统计范围。');
  const length=counts[range as keyof typeof counts];
  const local=new Date(+now+offset);
  const year=local.getUTCFullYear(),month=local.getUTCMonth();
  const midnight=siteMidnight(+now);
  const iso=(ms:number)=>new Date(ms).toISOString();
  const monthly=range==='half' || range==='year';
  const stride=range==='quarter'?7:1;
  const start=(i:number)=>monthly ? Date.UTC(year,month+i-length+1,1)-offset : midnight+((i-length)*stride+1)*day;
  const intervals=Array.from({length},(_,i)=>({start:iso(start(i)),end:iso(Math.min(start(i+1),+now+1))}));
  return {intervals,today:iso(midnight),yesterday:iso(midnight-day)};
}

export class OverviewService {
  private readonly repo:OverviewRepository;
  constructor(private readonly db:AppDatabase, private readonly clock=()=>new Date()) {
    this.repo=new OverviewRepository(db);
  }
  record(input:unknown,visitor:string) {
    const {path,eventId}=objectFields(input,['path','eventId']);
    if (typeof eventId!=='string' || !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(eventId)) invalid('浏览事件编号无效。');
    if (typeof path!=='string' || path.length>1024 || !/^\/(?:[^/?#]+(?:\/[^/?#]+)?)?$/.test(path)) invalid('页面路径无效。');
    let decoded:string;
    try { decoded=decodeURIComponent(path); } catch { return invalid('页面路径无效。'); }
    if (decoded.split('/').length!==path.split('/').length || /[?#\\\x00-\x1f]/.test(decoded)) invalid('页面路径无效。');
    this.db.transaction(()=>{
      const key=this.repo.pageKey(decoded);
      if (!key) invalid('该页面不可访问。');
      this.repo.record(eventId.toLowerCase(),visitor,key,this.clock().toISOString());
    });
  }
  read(range='month') {
    const now=this.clock();
    const {intervals,today,yesterday}=periods(range,now);
    const start=intervals[0]!.start,end=intervals.at(-1)!.end;
    return this.db.transaction(()=>{
      const totals=this.repo.totals(start,end,today,yesterday);
      const chat=this.repo.chatTotals(start,end);
      const {comments,replies,likes}=this.repo.interactions(start,end);
      const values=this.repo.buckets(intervals);
      const usage=this.repo.chatBuckets(intervals);
      return { range,timezone:'Asia/Shanghai',updatedAt:now.toISOString(),start,...totals,comments,replies,likes,chat,
        interactions:comments+replies+likes,series:intervals.map((interval,i)=>({...interval,...values[i]!,...usage[i]!})) };
    });
  }
  usage(query: Record<string, string | undefined>) {
    const text = (key: string) => query[key]?.trim() ? assertText(query[key],key,200) : '';
    const status = text('status'), kind = text('kind'), mode = text('mode');
    if (!['','answer','conversation','error','cancelled','running'].includes(status) ||
        !['','guest','account','legacy'].includes(kind) || !['','requests','readers'].includes(mode)) invalid('筛选条件无效。');
    const now = +this.clock();
    const until = query.to ? Date.parse(isoDate(query.to)) : now;
    const since = query.from ? Date.parse(isoDate(query.from)) : siteMidnight(until) - 29 * day;
    if (until < since || until >= 253402300799999 || since < -62135596800000) invalid('时间范围无效。');
    return this.repo.usage({ ...pagination(query), status, kind, grouped: mode === 'readers',
      model: text('model'), reader: text('reader'), requestId: text('requestId'), ip: text('ip'),
      start:new Date(since).toISOString(), end:new Date(until+1).toISOString() });
  }
  chatReaders(query: Record<string, string | undefined>) {
    const { page, pageSize } = pagination(query);
    const { intervals } = periods(query.range ?? 'month', this.clock());
    return this.repo.chatReaders(intervals[0]!.start, intervals.at(-1)!.end, page, pageSize);
  }
}
