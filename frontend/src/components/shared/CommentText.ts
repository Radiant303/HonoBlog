import { defineComponent, h, type VNode } from 'vue';
import { blockPrefix, codeFence, endFence, inlineMarkup } from '../../utils/commentMarkdown';

function renderInline(text: string) {
  const nodes: (string | VNode)[] = [];
  let offset = 0;
  for (const match of text.matchAll(inlineMarkup)) {
    const [rawMatch, code, strong, emphasis, strike, linkLabel, linkUrl] = match;
    const matchIndex = match.index ?? 0;
    nodes.push(text.slice(offset, matchIndex));

    if (linkLabel) {
      nodes.push(h('a', { href: linkUrl, target: '_blank', rel: 'noopener noreferrer nofollow ugc' }, linkLabel));
    } else {
      let tagName: 'code' | 'strong' | 'em' | 'del' = 'del';
      let content = strike ?? '';
      if (code) {
        tagName = 'code';
        content = code;
      } else if (strong) {
        tagName = 'strong';
        content = strong;
      } else if (emphasis) {
        tagName = 'em';
        content = emphasis;
      }
      nodes.push(h(tagName, content));
    }
    offset = matchIndex + rawMatch.length;
  }
  return [...nodes, text.slice(offset)];
}

const codeColors = ['#23ac69', '#91c132', '#f19726', '#e8552d', '#1aab8e', '#e1147f', '#2980c1', '#1ba1e6', '#9fa0a0', '#a3338b'];
const fallbackCodeColor = codeColors[0] ?? '#23ac69';
const codeTokenPattern = /\/\*[\s\S]*?\*\/|(?<!\S)\/\/[^\n]*|[\p{L}\p{N}_]+/gu;
const horizontalRulePattern = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;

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
  for (const match of source.matchAll(codeTokenPattern)) {
    const token = match[0];
    const matchIndex = match.index ?? 0;
    if (matchIndex > offset) result.push(source.slice(offset, matchIndex));
    const isComment = token.startsWith('/');
    const color = isComment ? 'slategray' : resolveTokenColor(colors, token);
    result.push(h('span', { style: { color } }, token));
    offset = matchIndex + token.length;
  }
  result.push(source.slice(offset));
  return result;
}

function resolveListTag(marker: string): 'ol' | 'ul' | null {
  if (/^\d/.test(marker)) return 'ol';
  if (/^[-*+]/.test(marker)) return 'ul';
  return null;
}

function resolveTextTag(marker: string): string {
  if (marker === '') return 'p';
  return 'h' + Math.min(5, 2 + marker.length);
}

function renderBlocks(text: string) {
  const nodes: VNode[] = [];
  const lines = text.split(/\r?\n/);
  let listItems: VNode[] = [];
  let currentGroup: 'ol' | 'ul' | null = null;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const line = lines[lineIndex] ?? '';
    const prefix = blockPrefix.exec(line);
    const marker = prefix?.[1] ?? '';
    const group = resolveListTag(marker);
    if (group !== null && group !== currentGroup) {
      listItems = [];
      nodes.push(h(group, group === 'ol' ? { start: parseInt(marker, 10) } : {}, listItems));
    }
    currentGroup = group;
    if (line.trim() === '') continue;

    const fence = codeFence.exec(line);
    if (fence) {
      const code: string[] = [];
      while (++lineIndex < lines.length) {
        const codeLine = lines[lineIndex] ?? '';
        if (endFence.test(codeLine)) break;
        code.push(codeLine);
      }
      nodes.push(h('pre', [
        h('code', { class: fence[1] ? 'language-' + fence[1] : undefined }, highlightCode(code.join('\n'))),
      ]));
    } else if (horizontalRulePattern.test(line)) {
      nodes.push(h('hr'));
    } else if (marker === '>') {
      const prefixLength = prefix?.[0].length ?? 0;
      const quoteLines = [line.slice(prefixLength)];
      while (lineIndex + 1 < lines.length) {
        const nextLine = lines[lineIndex + 1] ?? '';
        if (!/^>\s?/.test(nextLine)) break;
        lineIndex++;
        quoteLines.push(nextLine.replace(/^>\s?/, ''));
      }
      nodes.push(h('blockquote', renderInline(quoteLines.join('\n'))));
    } else {
      const prefixLength = prefix?.[0].length ?? 0;
      const body = renderInline(line.slice(prefixLength));
      if (group !== null) listItems.push(h('li', body));
      else nodes.push(h(resolveTextTag(marker), body));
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
