import { defineComponent, h, type VNode } from 'vue';

function inline(text: string) {
  const nodes: (string|VNode)[] = [];
  let offset = 0;
  for (const m of text.matchAll(/`([^`\n]+)`|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|~~([^~\n]+)~~|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g)) {
    nodes.push(text.slice(offset,m.index));
    if (m[5]) nodes.push(h('a',{href:m[6],target:'_blank',rel:'noopener noreferrer nofollow ugc'},m[5]));
    else nodes.push(h(m[1]?'code':m[2]?'strong':m[3]?'em':'del',m[1]||m[2]||m[3]||m[4]));
    offset = m.index! + m[0].length;
  }
  return [...nodes,text.slice(offset)];
}
const previewColors = ['#23ac69', '#91c132', '#f19726', '#e8552d', '#1aab8e', '#e1147f', '#2980c1', '#1ba1e6', '#9fa0a0', '#a3338b'];

// Keep the lightweight, local preview independent of the server's Markdown renderer.
function previewCode(source: string) {
  const colors = new Map<string, string>();
  const result: (string | VNode)[] = [];
  let offset = 0;
  for (const match of source.matchAll(/\/\*[\s\S]*?\*\/|(?<!\S)\/\/[^\n]*|[\p{L}\p{N}_]+/gu)) {
    const token = match[0];
    if (match.index > offset) result.push(source.slice(offset, match.index));
    const comment = token.startsWith('/');
    if (!comment && !colors.has(token)) colors.set(token, previewColors[colors.size % previewColors.length]!);
    result.push(h('span', { style: { color: comment ? 'slategray' : colors.get(token) } }, token));
    offset = match.index + token.length;
  }
  result.push(source.slice(offset));
  return result;
}

function blocks(text: string, preview: boolean) {
  const nodes: VNode[] = [];
  const lines = text.split(/\r?\n/);
  let list: VNode[] = [], kind = '';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const prefix = /^(#{1,6}|>|[-*+]|\d+\.)\s+/.exec(line);
    const marker = prefix?.[1] ?? '';
    const group = /^\d/.test(marker) ? 'ol' : /^[-*+]/.test(marker) ? 'ul' : '';
    if (group && group !== kind) {
      list = [];
      nodes.push(h(group, group === 'ol' ? { start: parseInt(marker, 10) } : {}, list));
    }
    kind = group;
    if (!line.trim()) continue;
    const fence = /^\s*```\s*([\w+#.-]*)/.exec(line);
    if (fence) {
      const code: string[] = [];
      while (++i < lines.length && !/^\s*```\s*$/.test(lines[i]!)) code.push(lines[i]!);
      const source = code.join('\n');
      nodes.push(h('pre', [
        !preview && fence[1] ? h('span', { class: 'comment-code-lang' }, fence[1]) : null,
        h('code', { class: fence[1] ? 'language-' + fence[1] : undefined }, preview ? previewCode(source) : source),
      ]));
    } else if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      nodes.push(h('hr'));
    } else if (marker === '>') {
      const quote = [line.slice(prefix![0].length)];
      while (i + 1 < lines.length && /^>\s?/.test(lines[i+1]!)) quote.push(lines[++i]!.replace(/^>\s?/, ''));
      nodes.push(h('blockquote', inline(quote.join('\n'))));
    } else {
      const body = inline(line.slice(prefix?.[0].length ?? 0));
      if (group) list.push(h('li', body));
      else nodes.push(h(marker ? 'h' + Math.min(5, 2 + marker.length) : 'p', body));
    }
  }
  return nodes;
}

export default defineComponent({
  props: { text: { type: String, required: true }, preview: Boolean },
  setup(props) {
    return () => h('div', { class: 'comment-text' }, blocks(props.text, props.preview));
  },
});
