export const inlineMarkup = /`([^`\n]+)`|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|~~([^~\n]+)~~|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g;
export const blockPrefix = /^(#{1,6}|>|[-*+]|\d+\.)\s+/;
export const codeFence = /^\s*```\s*([\w+#.-]*)/;
export const endFence = /^\s*```\s*$/;

// 审核摘要只保留纯文本，围栏代码块内部保留字面的 Markdown 标记。
export function commentSummary(text: string): string {
  let insideCodeBlock = false;
  const lines: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    if ((insideCodeBlock ? endFence : codeFence).test(line)) {
      insideCodeBlock = !insideCodeBlock;
    } else if (insideCodeBlock) {
      lines.push(line);
    } else {
      lines.push(line.replace(blockPrefix, '').replace(inlineMarkup, '$1$2$3$4$5'));
    }
  }
  return lines.join(' ').replace(/\s+/g, ' ').trim() || text;
}
