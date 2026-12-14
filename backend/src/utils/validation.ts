import { AppError } from '../common/common';
import { assertInteger } from './text';

export function invalid(message: string): never { throw new AppError('INVALID_ARGUMENT',message,400); }
export function objectFields(input: unknown, allowed: string[]): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => !allowed.includes(key))) invalid('提交的字段无效。');
  return input as Record<string, unknown>;
}
export function booleanField(value: unknown, field: string) {
  return typeof value === 'boolean' ? value : invalid(`${field}必须为布尔值。`);
}
export function positive(value: unknown) { return assertInteger(value, '编号或版本', 1, Number.MAX_SAFE_INTEGER); }
export function pagination(query: Record<string,string | undefined>) {
  return { page: assertInteger(Number(query.page ?? 1),'页码',1,10000), pageSize: assertInteger(Number(query.pageSize ?? 10),'每页数量',1,100) };
}
export function isoDate(value: unknown) {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value) invalid('请提供有效时间。');
  return value;
}
export function conflict(): never { throw new AppError('CONFLICT','记录已变更，请刷新后重试。',409); }
