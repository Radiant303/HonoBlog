import { browserMessages } from "../../common/i18n";
import type { ObjectDirective } from "vue";

function diagramTitle(source: string): string {
  const lines = source.replaceAll("\r", "\n").replaceAll("\u2028", "\n").replaceAll("\u2029", "\n")
    .split("\n").map(line => line.trimStart()).filter(Boolean);
  const keyword = "accTitle";
  for (const [index, line] of lines.entries()) {
    if (line.slice(0, keyword.length).toLowerCase() !== keyword.toLowerCase()) continue;
    // 声明中的冒号和标题均可在后续行，沿用原来的跨行空白处理。
    const suffix = line.slice(keyword.length).trimStart();
    const colonLine = suffix ? index : index + 1;
    const declaration = suffix || lines[colonLine];
    if (!declaration?.startsWith(":")) continue;
    const title = declaration.slice(1).trimStart() || lines[colonLine + 1];
    if (title) return title;
  }
  return browserMessages().diagram;
}

async function renderDiagram(block: HTMLElement, source: string) {
  try {
    const { render } = await import("mermaid");
    if (!block.isConnected) return;
    const { svg, width, height } = await render("diagram", source, {
      config: {
        securityLevel: "strict",
        theme: "auto",
        // 默认调色板的浅色填充不会跟随深色主题切换。
        themeVariables: { bkgColorArray: [] },
        flowchart: { minNodeWidth: 32, rankSpacing: 36 },
        sequence: { width: 100, diagramMarginX: 8 },
      },
    });

    // SVG 作为独立图片显示，图内的样式和链接不会进入正文。
    const image = new Image(width, height);
    image.alt = diagramTitle(source);
    image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    await image.decode();
    if (!block.isConnected) return;

    // 保留代码块的原始节点，后台预览用 isEqualNode 复用未改动的段落。
    const frame = document.createElement("div");
    frame.setAttribute("part", "mermaid");
    frame.setAttribute("role", "region");
    frame.setAttribute("aria-label", image.alt);
    frame.tabIndex = 0;
    image.setAttribute("part", "diagram");
    frame.append(image);
    block.attachShadow({ mode: "open" }).append(frame);
  } catch {
    // 语法尚未写完或图表加载失败时，继续显示原代码块。
  }
}

export function renderMermaidBlocks(content: ParentNode) {
  if (import.meta.env.SSR) return;
  for (const code of content.querySelectorAll('.code-block > pre > code[class~="language-mermaid" i]')) {
    const block = code.closest<HTMLElement>(".code-block")!;
    const source = code.textContent.trim();
    if (source) void renderDiagram(block, source);
  }
}

export const vMermaid: ObjectDirective<HTMLElement> = {
  mounted: renderMermaidBlocks,
  updated(element, _, current, previous) {
    if (current.props?.innerHTML !== previous?.props?.innerHTML) renderMermaidBlocks(element);
  },
};
