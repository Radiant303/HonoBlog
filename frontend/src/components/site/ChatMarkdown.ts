import { Lexer, type Token, type Tokens } from "marked";
import { defineComponent, h, withModifiers, type PropType, type VNodeChild } from "vue";
import type { ChatLink } from "../../common/chat";

function splitArticleTitles(text: string): string[] {
  const parts: string[] = [];
  let offset = 0;
  let start = -1;
  for (let index = 0; index < text.length; index++) {
    if (text[index] === "《") start = index;
    if (text[index] === "\n") start = -1;
    if (text[index] !== "》" || start < 0) continue;
    if (index > start + 1) {
      parts.push(text.slice(offset, start), text.slice(start, index + 1));
      offset = index + 1;
    }
    start = -1;
  }
  parts.push(text.slice(offset));
  return parts;
}

export default defineComponent({
  name: "ChatMarkdown",
  props: {
    text: { type: String, required: true },
    links: Array as PropType<ChatLink[]>,
  },
  emits: ["navigate"],
  setup(props, { emit }) {
    const onClick = withModifiers(() => emit("navigate"), ["exact"]);

    return () => {
      const links = new Map(props.links?.map(({ title, url }) => [`《${title}》`, url]));

      function renderArticleTitles(text: string): VNodeChild {
        if (!links.size || !text.includes("《")) return text;
        return splitArticleTitles(text).map((part) => {
          const href = links.get(part);
          return href ? h("a", { href, onClick }, part) : part;
        });
      }

      function renderProse(text: string): VNodeChild {
        if (!text.includes("**")) return renderArticleTitles(text);
        // CommonMark 可能跳过紧邻中文的粗体。只补齐同一行内、首尾无空白的内容。
        const rendered: VNodeChild[] = [];
        let offset = 0;
        for (let start = 0; start < text.length; start++) {
          if (!text.startsWith("**", start)) continue;
          const end = text.indexOf("*", start + 2);
          if (end <= start + 2 || !text.startsWith("**", end)) continue;
          const body = text.slice(start + 2, end);
          if (body.trim() !== body || body.includes("\n")) continue;
          rendered.push(renderArticleTitles(text.slice(offset, start)), h("strong", [renderArticleTitles(body)]));
          offset = end + 2;
          start = offset - 1;
        }
        rendered.push(renderArticleTitles(text.slice(offset)));
        return rendered;
      }

      function renderTableRow(cells: Tokens.TableCell[]) {
        return h("tr", cells.map((cell) => h(
          cell.header ? "th" : "td",
          { style: { textAlign: cell.align ?? "left" } },
          render(cell.tokens),
        )));
      }

      // 只创建已知元素，模型提供的 HTML 和 URL 永远不会成为 DOM 属性。
      function render(tokens: Token[] = []): VNodeChild[] {
        return tokens.map((token): VNodeChild => {
          switch (token.type) {
            case "space":
            case "def":
              return null;
            case "text":
              return token.tokens ? render(token.tokens) : renderProse(token.text);
            case "escape":
            case "image":
              return token.text;
            case "link":
              return render(token.tokens);
            case "paragraph":
              return h("p", render(token.tokens));
            case "heading":
              return h("h" + Math.min(6, token.depth + 2), render(token.tokens));
            case "strong":
            case "em":
            case "del":
            case "blockquote":
              return h(token.type, render(token.tokens));
            case "hr":
            case "br":
              return h(token.type);
            case "codespan":
              return h("code", token.text);
            case "code":
              return h("pre", [h("code", token.text)]);
            case "checkbox":
              return token.checked ? "☑ " : "☐ ";
            case "list":
              return h(
                token.ordered ? "ol" : "ul",
                { start: token.ordered ? token.start : undefined },
                token.items.map((item: Tokens.ListItem) => h("li", render(item.tokens))),
              );
            case "table":
              return h("div", { class: "bc-table" }, [
                h("table", [h("thead", [renderTableRow(token.header)]), h("tbody", token.rows.map(renderTableRow))]),
              ]);
            default:
              return token.raw;
          }
        });
      }

      return render(Lexer.lex(props.text, { gfm: true, breaks: true }));
    };
  },
});
