export const inlineMarkup = /`([^`\n]+)`|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|~~([^~\n]+)~~|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g;
export const blockPrefix = /^(#{1,6}|>|[-*+]|\d+\.)\s+/;
export const codeFence = /^\s*```\s*([\w+#.-]*)/;
export const endFence = /^\s*```\s*$/;

// Keep review snippets plain text, including literal Markdown inside fenced code.
export function commentSummary(text: string) {
  let inCode = false;
  const lines: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    if ((inCode ? endFence : codeFence).test(line)) {
      inCode = !inCode;
    } else {
      lines.push(inCode ? line : line.replace(blockPrefix, '').replace(inlineMarkup, '$1$2$3$4$5'));
    }
  }
  return lines.join(' ').replace(/\s+/g, ' ').trim() || text;
}
