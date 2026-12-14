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
export default defineComponent({ props: { text:{type:String,required:true} }, setup(props) {
  return () => {
    const nodes: VNode[] = [];
    let code: string[] | null = null, list: VNode[] = [], kind = '';
    for (const line of props.text.split(/\r?\n/)) {
      if (line.startsWith('```')) {
        if (code) { nodes.push(h('pre',code.join('\n'))); code = null; } else code = [];
        kind = ''; continue;
      }
      if (code) { code.push(line); continue; }
      const prefix = /^(#{1,6}|>|[-*+]|\d+\.)\s+/.exec(line);
      const marker = prefix?.[1] ?? '', body = inline(line.slice(prefix?.[0].length ?? 0));
      const group = /^\d/.test(marker) ? 'ol' : /^[-*+]/.test(marker) ? 'ul' : '';
      if (group && group !== kind) { list = []; nodes.push(h(group,list)); }
      kind = group;
      if (group) list.push(h('li',body));
      else nodes.push(h(marker === '>' ? 'blockquote' : marker ? `h${Math.min(5,2+marker.length)}` : 'p',body));
    }
    if (code) nodes.push(h('pre',code.join('\n')));
    return h('div',{class:'comment-text'},nodes);
  };
} });
