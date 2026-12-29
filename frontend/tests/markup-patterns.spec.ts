import { mount } from '@vue/test-utils';
import { expect, test, vi } from 'vitest';
import CommentText from '../src/components/shared/CommentText';
import { renderMermaidBlocks } from '../src/components/shared/mermaid';
import ChatMarkdown from '../src/components/site/ChatMarkdown';
import { codeBlockLanguage, commentSummary, countCommentWords, endsCodeBlock } from '../src/utils/commentMarkdown';

test('评论中的代码、粗体、斜体、删除线和链接只在同一行内生效', () => {
  const text = '`代码` **粗体** *斜体* ~~删除~~ [主页](https://a.cn)';
  expect(commentSummary(text)).toBe('代码 粗体 斜体 删除 主页');
  expect(commentSummary('`**原文**` 和 **强调**')).toBe('**原文** 和 强调');
  expect(commentSummary('[**标题**](http://a.cn)')).toBe('**标题**');
  expect(commentSummary('[**标题**](/about)')).toBe('[标题](/about)');
  const invalid = '[相对](/about) [大写](HTTP://a.cn) [空格](http://a b) [](https://a.cn)';
  expect(commentSummary(invalid)).toBe(invalid);
  expect(commentSummary('[换\n行](https://a.cn)')).toBe('[换 行](https://a.cn)');
  const view = mount(CommentText, { props: { text: text + '\n' + invalid } });
  expect(view.findAll('a')).toHaveLength(1);
  expect(view.get('a').attributes('href')).toBe('https://a.cn');
  expect(view.get('code').text()).toBe('代码');
  expect(view.get('strong').text()).toBe('粗体');
  view.unmount();
});

test('评论标题和列表标记后需要空白，引用续行最多去掉一个空白', () => {
  expect(commentSummary('###### 标题\r\n2. 项\n####### 过长\n2.项')).toBe('标题 项 ####### 过长 2.项');
  const text = '2. 第二项\n+ 加号\n- 减号\n* 星号\n> 开头\n>无空格\n>  缩进\n --- \n***\n_____\n--\n-_*';
  const view = mount(CommentText, { props: { text } });
  expect(view.get('ol').attributes('start')).toBe('2');
  expect(view.findAll('ul li')).toHaveLength(3);
  expect(view.get('blockquote').element.textContent).toBe('开头\n无空格\n 缩进');
  expect(view.findAll('hr')).toHaveLength(3);
  view.unmount();
});

test('代码块语言名允许常见标点，行内网址的双斜线不触发注释高亮', () => {
  expect(codeBlockLanguage('  ``` c++ options')).toBe('c++');
  expect(codeBlockLanguage('```c#')).toBe('c#');
  expect(codeBlockLanguage('```')).toBe('');
  expect(codeBlockLanguage('```中文')).toBe('');
  expect(codeBlockLanguage('x```')).toBeNull();
  expect(endsCodeBlock(' ``` ')).toBe(true);
  expect(endsCodeBlock('```js')).toBe(false);
  const text = '```ts\n// 行首\nhttps://a.cn 功能_2 // 行尾\n/* 跨\n行 */\n𠀀_Ⅲ🙂π\n```';
  const view = mount(CommentText, { props: { text } });
  const tokens = view.findAll('code span').map(node => node.text());
  expect(tokens).toEqual(['// 行首', 'https', 'a', 'cn', '功能_2', '// 行尾', '/* 跨\n行 */', '𠀀_Ⅲ', 'π']);
  view.unmount();
});

test('汉字逐字计数，连续字母、数字和下划线合并为一个词', () => {
  expect(countCommentWords('中文 a_1')).toBe(3);
  expect(countCommentWords('𠀀 café_2Русский 42')).toBe(3);
  expect(countCommentWords('汉𠀀字')).toBe(3);
  expect(countCommentWords('Жa')).toBe(1);
  expect(countCommentWords('α🙂')).toBe(0);
  expect(countCommentWords('aαb')).toBe(2);
  expect(countCommentWords('1_2')).toBe(1);
  expect(countCommentWords('１２')).toBe(0);
  expect(countCommentWords('🙂！')).toBe(0);
  expect(countCommentWords('')).toBe(0);
});

test('问答只链接有匹配标题的书名号内容，粗体首尾不能有空白', () => {
  const links = [{ title: '示例', url: '/posts/sample' }, { title: '其他', url: '/posts/other' }];
  const text = '见**《示例》**一文。《》《未收录》《其\n他》\n\n** 示例**\n\n**示例 **';
  const view = mount(ChatMarkdown, { props: { text, links } });
  expect(view.findAll('strong')).toHaveLength(1);
  expect(view.get('strong a').attributes('href')).toBe('/posts/sample');
  expect(view.findAll('a')).toHaveLength(1);
  view.unmount();
});

vi.mock('mermaid', () => ({ render: async () => ({ svg: '<svg/>', width: 10, height: 10 }) }));

test('图表只使用行首的标题声明，忽略声明的大小写和冒号两侧的空白', async () => {
  const root = document.createElement('section');
  document.body.append(root);
  try {
    const sources = ['graph LR\n  ACCTITLE  :   流程', 'graph LR\nA[accTitle: 提示]', 'graph LR\naccTitle:',
      'graph LR\r\naccTitle\n:\n  标题\nA-->B'];
    for (const source of sources) {
      const block = document.createElement('div');
      block.className = 'code-block';
      block.innerHTML = '<pre><code class="language-mermaid"></code></pre>';
      block.querySelector('code')!.textContent = source;
      root.append(block);
    }
    renderMermaidBlocks(root);
    await vi.waitFor(() => {
      const titles = Array.from(root.children, el => el.shadowRoot?.querySelector('img')?.alt);
      expect(titles).toEqual(['流程', 'Mermaid 图表', 'Mermaid 图表', '标题']);
    });
  } finally {
    root.remove();
  }
});
