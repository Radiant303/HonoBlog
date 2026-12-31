import { adminMessages as t } from "../common/i18n/admin";
import type { Stroke } from '../common/types';
import { isAsciiDigit } from '@honoblog/markdown/characters';

const attributes = new Set(['xmlns','version','width','height','viewBox','fill','stroke','stroke-width','stroke-linecap','stroke-linejoin','d','id']);
const sizes: Record<string, number> = {m:2,l:2,h:1,v:1,c:6,s:4,q:4,t:2,a:7,z:0};

function hasPaintReference(value: string): boolean {
  const references = value.toLowerCase().split('url').slice(1);
  return references.some(rest => rest.trimStart().startsWith('('));
}

// 路径可省略相邻坐标间的分隔符。例如，M.5-1 中的负号标记下一个坐标，1e-2 中的负号属于指数。
function pathNumberEnd(path: string, start: number): number {
  let end = start;
  if (path[end] === '+' || path[end] === '-') end++;
  const integerStart = end;
  while (isAsciiDigit(path.charAt(end))) end++;
  const hasInteger = end > integerStart;
  if (path[end] === '.') {
    end++;
    const fractionStart = end;
    while (isAsciiDigit(path.charAt(end))) end++;
    if (!hasInteger && end === fractionStart) return -1;
  } else if (!hasInteger) return -1;

  if (path[end] === 'e' || path[end] === 'E') {
    end++;
    if (path[end] === '+' || path[end] === '-') end++;
    const exponentStart = end;
    while (isAsciiDigit(path.charAt(end))) end++;
    if (end === exponentStart) return -1;
  }
  return end;
}

function pathValid(d: string) {
  if (d[0] !== 'M' && d[0] !== 'm') return false;
  let parameterCount = 0;
  let index = 0;
  while (index < d.length) {
    const size = sizes[d[index]!.toLowerCase()];
    if (size === undefined) return false;
    index++;
    let count = 0;
    while (index < d.length) {
      const character = d[index]!;
      if (sizes[character.toLowerCase()] !== undefined) break;
      if (character === ',' || !character.trim()) {
        index++;
        continue;
      }
      const end = pathNumberEnd(d, index);
      if (end < 0 || Math.abs(Number(d.slice(index, end))) > 1e7) return false;
      count++;
      index = end;
    }
    if (size === 0 && count > 0) return false;
    if (size > 0 && (count === 0 || count % size !== 0)) return false;
    parameterCount += count;
  }
  return parameterCount > 2;
}

function hasExternalDeclarations(xml: string): boolean {
  const lowerXml = xml.toLowerCase();
  return lowerXml.includes('<!doctype') || lowerXml.includes('<!entity');
}

export function signaturePaths(xml: string): Stroke[] {
  if (xml.length > 131072 || hasExternalDeclarations(xml)) {
    throw Error(t.value.svgSize);
  }
  const root = new DOMParser().parseFromString(xml, 'image/svg+xml').documentElement;
  if (root?.localName !== 'svg') throw Error(t.value.invalidSvg);
  const paths: Stroke[] = [];
  function visit(node: Element, fill: string, weight: number) {
    if (!['svg','g','path'].includes(node.localName) || Array.from(node.attributes).some(a=>!attributes.has(a.name) || hasPaintReference(a.value))) {
      throw Error(t.value.svgPaths);
    }
    const color = node.getAttribute('fill') ?? fill;
    const width = Number(node.getAttribute('stroke-width') ?? weight);
    if (node.localName === 'path') {
      const d = node.getAttribute('d')?.trim() || '';
      if (!pathValid(d) || !(width>0 && width<=100)) throw Error(t.value.invalidPath);
      paths.push({ d, width, filled: color !== 'none', duration: Math.min(d.length,600000) });
    }
    for (const child of node.children) visit(child, color, width);
  }
  visit(root, 'black', 2);
  if (!paths.length || paths.length>256 || JSON.stringify(paths).length>131072) throw Error(t.value.pathLimit);
  return paths;
}
