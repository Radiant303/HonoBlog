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
      function articleTitles(text: string): VNodeChild {
        if (!links.size || !text.includes("《")) return text;
        return text.split(/(《[^《》\n]+》)/g).map(part => {
          const href = links.get(part);
          return href ? h("a", { href, onClick }, part) : part;
        });
      }

      function prose(text: string): VNodeChild {
        // CommonMark can leave **《标题》** unparsed when it touches Chinese characters.
        if (!text.includes("**")) return articleTitles(text);
        return text.split(/(\*\*(?=\S)[^*\n]+(?<!\s)\*\*)/g).map((part, i) =>
          i % 2 ? h("strong", [articleTitles(part.slice(2, -2))]) : articleTitles(part));
      }

      function row(cells: Tokens.TableCell[]) {
        return h("tr", cells.map(cell => h(cell.header ? "th" : "td",
          { style: { textAlign: cell.align ?? "left" } }, render(cell.tokens))));
      }

      // Build only known elements. Model-supplied HTML and URLs never become DOM attributes.
      function render(tokens: Token[] = []): VNodeChild[] {
        return tokens.map((token): VNodeChild => {
          switch (token.type) {
            case "space": case "def": return null;
            case "text": return token.tokens ? render(token.tokens) : prose(token.text);
            case "escape": case "image": return token.text;
            case "link": return render(token.tokens);
            case "paragraph": return h("p", render(token.tokens));
            case "heading": return h("h" + Math.min(6, token.depth + 2), render(token.tokens));
            case "strong": case "em": case "del": case "blockquote":
              return h(token.type, render(token.tokens));
            case "hr": case "br": return h(token.type);
            case "codespan": return h("code", token.text);
            case "code": return h("pre", [h("code", token.text)]);
            case "checkbox": return token.checked ? "☑ " : "☐ ";
            case "list": return h(token.ordered ? "ol" : "ul", { start: token.ordered ? token.start : undefined },
              token.items.map((item: Tokens.ListItem) => h("li", render(item.tokens))));
            case "table": return h("div", { class: "bc-table" }, [
              h("table", [h("thead", [row(token.header)]), h("tbody", token.rows.map(row))]),
            ]);
            default: return token.raw;
          }
        });
      }

      return render(Lexer.lex(props.text, { gfm: true, breaks: true }));
    };
  },
});
