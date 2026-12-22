import { Lexer, type Token, type Tokens } from "marked";
import { defineComponent, h, withModifiers, type PropType, type VNodeChild } from "vue";
import type { ChatLink } from "../../common/chat";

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
        return text.split(/(《[^《》\n]+》)/g).map((part) => {
          const href = links.get(part);
          return href ? h("a", { href, onClick }, part) : part;
        });
      }

      function renderProse(text: string): VNodeChild {
        // CommonMark 在 `**《标题》**` 紧邻中文字符时可能无法解析，需要在这里补成粗体。
        if (!text.includes("**")) return renderArticleTitles(text);
        const parts = text.split(/(\*\*(?=\S)[^*\n]+(?<!\s)\*\*)/g);
        const rendered: VNodeChild[] = [];
        for (let index = 0; index < parts.length; index++) {
          const part = parts[index] ?? "";
          if (index % 2 === 1) rendered.push(h("strong", [renderArticleTitles(part.slice(2, -2))]));
          else rendered.push(renderArticleTitles(part));
        }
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
