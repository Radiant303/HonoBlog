export const ranges = {week:'近七日',month:'近一月',quarter:'近三月',half:'近半年',year:'近一年'};
export type Range = keyof typeof ranges;
export interface Bucket { start:string; end:string; visitors:number; views:number; requests:number; tokens:number | null }
interface ChatUsage {
  requests: number;
  inputTokens: number | null;
  outputTokens: number | null;
  incomplete: number;
}
export interface UsageRow extends ChatUsage {
  guest: string | null; account: string | null; createdAt: string; requestId: string | null;
  ip: string | null; protocol: 'openai' | 'openai-responses' | 'gemini' | 'anthropic' | null;
  model: string | null; status: string | null; errorCode: string | null; elapsedMs: number;
  modelCalls: number; toolCalls: number; cacheRead: number | null; cacheWrite: number | null;
}
export interface LogRetention { viewsDays: number; auditDays: number; chatDays: number }
export interface ChatSummary extends ChatUsage { guests: number; accounts: number; unattributed: number }
export interface Overview {
  range:Range; start:string; timezone:string; updatedAt:string; series:Bucket[];
  reads:number; postReads:number; views:number; visitors:number; today:number; yesterday:number;
  interactions:number; comments:number; replies:number; likes:number;
  chat: ChatSummary;
}
