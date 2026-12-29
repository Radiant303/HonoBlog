import { isAsciiDigit, isDecimalInteger } from '@honoblog/markdown/characters';
import { collapseWhitespace } from './format';

type InlinePart =
  | { tag: 'text' | 'code' | 'strong' | 'em' | 'del'; text: string }
  | { tag: 'a'; text: string; href: string };

const inlineMarkers = [['`', 'code'], ['**', 'strong'], ['*', 'em'], ['~~', 'del']] as const;

function commentLink(text: string, start: number) {
  const labelEnd = text.indexOf(']', start + 1);
  if (labelEnd <= start + 1 || text[labelEnd + 1] !== '(') return;
  const label = text.slice(start + 1, labelEnd);
  if (label.includes('\n')) return;
  const urlStart = labelEnd + 2;
  const end = text.indexOf(')', urlStart);
  if (end < 0) return;
  const href = text.slice(urlStart, end);
  const protocol = href.startsWith('https://') ? 'https://' : 'http://';
  if (!href.startsWith(protocol) || href.length === protocol.length) return;
  if ([...href].some(character => !character.trim())) return;
  return { tag: 'a' as const, text: label, href, end: end + 1 };
}

// 评论只解析一层标记，代码里的星号和链接里的文字都要原样保留。
// 粗体优先于斜体。遇到未闭合的标记，继续查找后续可识别的内容。
function inlinePartAt(text: string, start: number) {
  if (text[start] === '[') return commentLink(text, start);
  for (const [marker, tag] of inlineMarkers) {
    if (!text.startsWith(marker, start)) continue;
    const bodyStart = start + marker.length;
    const end = text.indexOf(marker[0]!, bodyStart);
    if (end <= bodyStart || !text.startsWith(marker, end)) continue;
    const body = text.slice(bodyStart, end);
    if (!body.includes('\n')) return { tag, text: body, end: end + marker.length };
  }
}

export function commentInlineParts(text: string): InlinePart[] {
  const parts: InlinePart[] = [];
  let offset = 0;
  for (let start = 0; start < text.length; start++) {
    const part = inlinePartAt(text, start);
    if (!part) continue;
    parts.push({ tag: 'text', text: text.slice(offset, start) }, part);
    offset = part.end;
    start = offset - 1;
  }
  parts.push({ tag: 'text', text: text.slice(offset) });
  return parts;
}

export function commentBlock(line: string) {
  const plain = { marker: '', body: line };
  let end = 0;
  while (end < line.length && line[end]!.trim()) end++;
  if (end === 0 || end === line.length) return plain;
  const marker = line.slice(0, end);
  const heading = end <= 6 && marker === '#'.repeat(end);
  const ordered = marker.endsWith('.') && isDecimalInteger(marker.slice(0, -1));
  if (heading || ordered || ['>', '-', '*', '+'].includes(marker)) {
    return { marker, body: line.slice(end).trimStart() };
  }
  return plain;
}

const languageCharacters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_+#.-';
const codeFence = '```';

// 开始标记后可省略语言，空字符串表示无语言，null 表示普通文本。
export function codeBlockLanguage(line: string): string | null {
  const content = line.trimStart();
  if (!content.startsWith(codeFence)) return null;
  const info = content.slice(codeFence.length).trimStart();
  let end = 0;
  while (end < info.length && languageCharacters.includes(info[end]!)) end++;
  return info.slice(0, end);
}

export function endsCodeBlock(line: string): boolean {
  return line.trim() === codeFence;
}

export function commentLines(text: string): string[] {
  return text.replaceAll('\r\n', '\n').split('\n');
}

// 评论按 Unicode 文字系统区分汉字、拉丁字母和西里尔字母。
// JavaScript 字符串方法无法查询文字系统。按常用汉字区间判断会漏掉“𠀀”，按字母判断又会误计“α”。
// 例如，“中文 a_1”计 3 个词，“Жa”计 1 个词，“α🙂”计 0 个词。
const hanCharacter = /\p{Script=Han}/u;
const latinOrCyrillic = /[\p{Script=Latin}\p{Script=Cyrillic}]/u;

export function countCommentWords(text: string): number {
  let count = 0;
  let inWord = false;
  for (const character of text) {
    const wordCharacter = latinOrCyrillic.test(character) || isAsciiDigit(character) || character === '_';
    if (hanCharacter.test(character) || (wordCharacter && !inWord)) count++;
    inWord = wordCharacter;
  }
  return count;
}

// 审核摘要只保留纯文本，围栏代码块内部保留字面的 Markdown 标记。
export function commentSummary(text: string): string {
  let insideCodeBlock = false;
  const lines: string[] = [];
  for (const line of commentLines(text)) {
    if (insideCodeBlock ? endsCodeBlock(line) : codeBlockLanguage(line) !== null) {
      insideCodeBlock = !insideCodeBlock;
    } else if (insideCodeBlock) {
      lines.push(line);
    } else {
      const { body } = commentBlock(line);
      lines.push(commentInlineParts(body).map(part => part.text).join(''));
    }
  }
  return collapseWhitespace(lines.join(' ')) || text;
}
