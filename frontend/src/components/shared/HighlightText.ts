import { defineComponent, h } from "vue";
export default defineComponent({ props: { text: { type: String, required: true }, query: { type: String, required: true } },
  setup(props) { return () => {
    const nodes = []; const term = props.query.trim(); if (!term) return h("span", props.text);
    const source = props.text.toLowerCase(), needle = term.toLowerCase();
    let start = 0, offset = source.indexOf(needle);
    while (offset >= 0) { nodes.push(props.text.slice(start, offset)); nodes.push(h("mark", props.text.slice(offset, offset + term.length))); start = offset + term.length; offset = source.indexOf(needle, start); }
    nodes.push(props.text.slice(start)); return h("span", nodes);
  }; } });
