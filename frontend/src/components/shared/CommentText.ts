import { defineComponent, h, type VNode } from 'vue';
import { isLetterOrNumber } from '@honoblog/markdown/characters';
import { codeBlockLanguage, commentBlock, commentInlineParts, commentLines, endsCodeBlock } from '../../utils/commentMarkdown';

function renderInline(text: string) {
  return commentInlineParts(text).map(part => {
    if (part.tag === 'text') return part.text;
    if (part.tag === 'a') {
      return h('a', { href: part.href, target: '_blank', rel: 'noopener noreferrer nofollow ugc' }, part.text);
    }
    return h(part.tag, part.text);
  });
}

const codeColors = ['#23ac69', '#91c132', '#f19726', '#e8552d', '#1aab8e', '#e1147f', '#2980c1', '#1ba1e6', '#9fa0a0', '#a3338b'];
const fallbackCodeColor = codeColors[0] ?? '#23ac69';

function codeTokenEnd(source: string, start: number): number {
  if (source.startsWith('/*', start)) {
    const end = source.indexOf('*/', start + 2);
    if (end !== -1) return end + 2;
  }
  // 行注释只在行首或空白后生效，避免将网址中的双斜线当成注释。
  if (source.startsWith('//', start) && (start === 0 || !source[start - 1]!.trim())) {
    const end = source.indexOf('\n', start + 2);
    return end === -1 ? source.length : end;
  }
  let end = start;
  while (end < source.length) {
    const character = String.fromCodePoint(source.codePointAt(end)!);
    if (character !== '_' && !isLetterOrNumber(character)) break;
    end += character.length;
  }
  return end;
}

function isHorizontalRule(line: string): boolean {
  const rule = line.trim();
  const marker = rule.charAt(0);
  return rule.length >= 3 && ['-', '*', '_'].includes(marker) && rule === marker.repeat(rule.length);
}

function resolveTokenColor(colors: Map<string, string>, token: string): string {
  const existing = colors.get(token);
  if (existing !== undefined) return existing;
  const color = codeColors[colors.size % codeColors.length] ?? fallbackCodeColor;
  colors.set(token, color);
  return color;
}

// 每个代码块独立分配颜色，使同一条评论每次渲染的配色保持一致。
function highlightCode(source: string) {
  const colors = new Map<string, string>();
  const result: (string | VNode)[] = [];
  let offset = 0;
  for (let start = 0; start < source.length; start++) {
    const end = codeTokenEnd(source, start);
    if (end === start) continue;
    if (start > offset) result.push(source.slice(offset, start));
    const token = source.slice(start, end);
    const color = token.startsWith('/') ? 'slategray' : resolveTokenColor(colors, token);
    result.push(h('span', { style: { color } }, token));
    offset = end;
    start = end - 1;
  }
  result.push(source.slice(offset));
  return result;
}

function resolveListTag(marker: string): 'ol' | 'ul' | null {
  if (marker.endsWith('.')) return 'ol';
  if (['-', '*', '+'].includes(marker)) return 'ul';
  return null;
}

function resolveTextTag(marker: string): string {
  if (marker === '') return 'p';
  return 'h' + Math.min(5, 2 + marker.length);
}

function renderBlocks(text: string) {
  const nodes: VNode[] = [];
  const lines = commentLines(text);
  let listItems: VNode[] = [];
  let currentGroup: 'ol' | 'ul' | null = null;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const line = lines[lineIndex] ?? '';
    const { marker, body } = commentBlock(line);
    const group = resolveListTag(marker);
    if (group !== null && group !== currentGroup) {
      listItems = [];
      nodes.push(h(group, group === 'ol' ? { start: parseInt(marker, 10) } : {}, listItems));
    }
    currentGroup = group;
    if (line.trim() === '') continue;

    const language = codeBlockLanguage(line);
    if (language !== null) {
      const code: string[] = [];
      while (++lineIndex < lines.length) {
        const codeLine = lines[lineIndex] ?? '';
        if (endsCodeBlock(codeLine)) break;
        code.push(codeLine);
      }
      nodes.push(h('pre', [
        h('code', { class: language ? 'language-' + language : undefined }, highlightCode(code.join('\n'))),
      ]));
    } else if (isHorizontalRule(line)) {
      nodes.push(h('hr'));
    } else if (marker === '>') {
      const quoteLines = [body];
      while (lineIndex + 1 < lines.length) {
        const nextLine = lines[lineIndex + 1] ?? '';
        if (!nextLine.startsWith('>')) break;
        lineIndex++;
        const hasSpace = nextLine.charAt(1).trim() === '';
        quoteLines.push(nextLine.slice(hasSpace ? 2 : 1));
      }
      nodes.push(h('blockquote', renderInline(quoteLines.join('\n'))));
    } else {
      const content = renderInline(body);
      if (group !== null) listItems.push(h('li', content));
      else nodes.push(h(resolveTextTag(marker), content));
    }
  }
  return nodes;
}

export default defineComponent({
  props: { text: { type: String, required: true } },
  setup(props) {
    return () => h('div', { class: 'comment-text' }, renderBlocks(props.text));
  },
});
