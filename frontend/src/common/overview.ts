export const ranges = {week:'近 7 天',month:'近一月',quarter:'近三月',half:'近半年',year:'近一年'};
export type Range = keyof typeof ranges;
export interface Bucket { start:string; end:string; visitors:number; views:number }
export interface Overview {
  range:Range; start:string; timezone:string; updatedAt:string; series:Bucket[];
  reads:number; postReads:number; views:number; visitors:number; today:number; yesterday:number;
  interactions:number; comments:number; replies:number; likes:number;
}
