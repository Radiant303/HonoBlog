import { mount } from '@vue/test-utils';
import { reactive } from 'vue';
import { expect, test, vi } from 'vitest';
import { SITE_STATE_KEY } from '../src/common/types';
import MarkdownPreview from '../src/components/admin/MarkdownPreview.vue';
import AboutView from '../src/views/site/AboutView.vue';

function diagram(block: Element) {
  return block.shadowRoot?.querySelector('img');
}

function codeBlock(language: string, content: string) {
  return `<div class="code-block"><span class="lang-tag">${language}</span><pre><code class="language-${language}">${content}</code></pre></div>`;
}

function flow(label: string) {
  return codeBlock('mermaid', `graph LR\nA[${label}] --&gt; B`);
}

test('公开正文从高亮代码中读取 Mermaid，单个语法错误不影响其他图表和普通代码', async () => {
  const contentHtml = [
    codeBlock('mermaid', 'flowchart LR\n  A[未完成'),
    codeBlock('mermaid', '<span class="line"><span>flowchart</span> LR</span>\n  accTitle: 发布流程\n  A[写作] --&gt; B[发布]'),
    codeBlock('Mermaid', 'sequenceDiagram\n  作者-&gt;&gt;编辑器: 预览'),
    codeBlock('ts', 'const message = "mermaid"'),
  ].join('\n');
  const page = reactive({ kind: 'about', title: '关于', description: '', headings: [], page: { contentHtml } });
  const wrapper = mount(AboutView, {
    attachTo: document.body,
    global: { provide: { [SITE_STATE_KEY]: { page } }, stubs: { ReadingAside: true } },
  });
  try {
    const blocks = wrapper.findAll('.code-block').map(block => block.element);
    expect(blocks).toHaveLength(4);
    await vi.waitFor(() => {
      expect(diagram(blocks[1]!)?.alt).toBe('发布流程');
      expect(diagram(blocks[2]!)?.src.startsWith('data:image/svg+xml')).toBe(true);
    }, { timeout: 3000 });
    expect(decodeURIComponent(diagram(blocks[1]!)!.src)).toContain('写作');
    expect(blocks[0]!.shadowRoot).toBeNull();
    expect(blocks[0]!.textContent).toContain('未完成');
    expect(blocks[3]!.shadowRoot).toBeNull();

    page.page.contentHtml = flow('修改');
    await vi.waitFor(() => {
      const image = diagram(wrapper.get('.code-block').element);
      expect(decodeURIComponent(image?.src ?? '')).toContain('修改');
    });
  } finally { wrapper.unmount(); }
});

test('实时预览保留未修改的图表和图片，连续编辑只显示最新图表', async () => {
  const initial = flow('初稿') + '<figure><img alt="封面"></figure>';
  const wrapper = mount(MarkdownPreview, {
    attachTo: document.body,
    props: { html: initial, loading: false, error: '' },
  });
  try {
    const block = wrapper.get('.code-block').element;
    const cover = wrapper.get('figure img').element;
    await vi.waitFor(() => expect(diagram(block)).toBeTruthy());
    const image = diagram(block);
    await wrapper.setProps({ html: initial + '<p>补充段落</p>' });
    expect(diagram(wrapper.get('.code-block').element)).toBe(image);
    expect(wrapper.get('figure img').element).toBe(cover);

    await wrapper.setProps({ html: flow('修改中') });
    await wrapper.setProps({ html: flow('终稿') });
    await vi.waitFor(() => {
      const current = diagram(wrapper.get('.code-block').element);
      expect(decodeURIComponent(current?.src ?? '')).toContain('终稿');
    });
    await wrapper.setProps({ html: '' });
    expect(wrapper.find('.code-block').exists()).toBe(false);
  } finally { wrapper.unmount(); }
});
