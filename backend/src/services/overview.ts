import type { AppDatabase } from '../database/connection';
import { OverviewRepository } from '../database/overview';
import { invalid, objectFields } from '../utils/validation';

const offset = 8 * 3600000, day = 24 * 3600000;
const counts = { week:7, month:30, quarter:13, half:6, year:12 };
function periods(range:string, now:Date) {
  if (!Object.hasOwn(counts,range)) invalid('未知的统计范围。');
  const length=counts[range as keyof typeof counts];
  const local=new Date(+now+offset);
  const year=local.getUTCFullYear(),month=local.getUTCMonth();
  const midnight=Date.UTC(year,month,local.getUTCDate())-offset;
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
      const {comments,replies,likes}=this.repo.interactions(start,end);
      const values=this.repo.buckets(intervals);
      return { range,timezone:'Asia/Shanghai',updatedAt:now.toISOString(),start,...totals,comments,replies,likes,
        interactions:comments+replies+likes,series:intervals.map((interval,i)=>({...interval,...values[i]!})) };
    });
  }
}
