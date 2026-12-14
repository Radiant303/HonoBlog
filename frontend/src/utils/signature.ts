import type { Stroke } from '../common/types';

const attributes = new Set(['xmlns','version','width','height','viewBox','fill','stroke','stroke-width','stroke-linecap','stroke-linejoin','d','id']);
const sizes: Record<string, number> = {m:2,l:2,h:1,v:1,c:6,s:4,q:4,t:2,a:7,z:0};
function pathValid(d: string) {
  if (!/^[Mm]/.test(d) || /[^MmZzLlHhVvCcSsQqTtAa0-9Ee.,+\s-]/.test(d)) return false;
  let points = 0;
  for (const [,command,values] of d.matchAll(/([MmZzLlHhVvCcSsQqTtAa])([^MmZzLlHhVvCcSsQqTtAa]*)/g)) {
    const size = sizes[command!.toLowerCase()]!;
    const numbers = values!.match(/[+-]?(?:\d*\.\d+|\d+\.?)(?:[eE][+-]?\d+)?/g) ?? [];
    if ((size ? !numbers.length || numbers.length % size : numbers.length) || numbers.some(n=>!(Math.abs(Number(n))<=1e7))) return false;
    if (values!.replace(/[+-]?(?:\d*\.\d+|\d+\.?)(?:[eE][+-]?\d+)?/g,'').replace(/[\s,]/g,'')) return false;
    points += numbers.length;
  }
  return points > 2;
}
export function signaturePaths(xml: string): Stroke[] {
  if (xml.length > 131072 || /<!DOCTYPE|<!ENTITY/i.test(xml)) throw Error('请使用不含外部声明、最多 128 KB 的 SVG。');
  const root = new DOMParser().parseFromString(xml, 'image/svg+xml').documentElement;
  if (root?.localName !== 'svg') throw Error('SVG 格式无效。');
  const paths: Stroke[] = [];
  function visit(node: Element, fill: string, weight: number) {
    if (!['svg','g','path'].includes(node.localName) || Array.from(node.attributes).some(a=>!attributes.has(a.name) || /url\s*\(/i.test(a.value))) {
      throw Error('仅支持纯路径 SVG，请移除样式、变换、脚本和外部引用。');
    }
    const color = node.getAttribute('fill') ?? fill;
    const width = Number(node.getAttribute('stroke-width') ?? weight);
    if (node.localName === 'path') {
      const d = node.getAttribute('d')?.trim() || '';
      if (!pathValid(d) || !(width>0 && width<=100)) throw Error('签名路径或线宽无效。');
      paths.push({ d, width, filled: color !== 'none', duration: Math.min(d.length,600000) });
    }
    for (const child of node.children) visit(child, color, width);
  }
  visit(root, 'black', 2);
  if (!paths.length || paths.length>256 || JSON.stringify(paths).length>131072) throw Error('签名需包含 1–256 条路径，数据最多 128 KB。');
  return paths;
}
