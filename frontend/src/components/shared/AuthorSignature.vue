<script setup lang="ts">
import { useMessages } from "../../common/i18n";
import { onBeforeUnmount, onMounted, ref } from "vue";

import type { Signature } from '../../common/types';

const t = useMessages();
const props = defineProps<{ name: string; signature?: Signature; preview?: boolean; play?: boolean }>();
const container = ref<HTMLElement | null>(null);
const animations: Animation[] = [];
const letters: Record<string, [number, string]> = {
  H: [35, "M-4 15C-15 8 15 -12 12 0L5 33 M-1 23Q8 16 31 13 M34 -3C29 7 19 38 26 33Q31 30 35 22"], a: [20, "M0 22C7 12 17 13 14 20C9 9 -3 32 4 32Q9 33 15 17C10 35 14 36 20 22"], b: [19, "M0 22C17 4 12 -14 6 4Q1 18 0 31C10 7 21 14 11 28Q4 37 2 29Q11 32 19 22"], c: [16, "M0 22C7 11 16 15 10 20C10 9 -5 32 5 32Q11 32 16 22"], d: [20, "M0 22C7 12 16 13 13 20C9 9 -4 33 4 32Q10 32 20 -3C15 12 6 48 20 22"], e: [15, "M0 22C-2 32 16 14 8 15C2 15 -4 35 7 31Q12 29 15 22"], f: [13, "M0 22C17 3 12 -11 6 4C3 13 -6 52 0 46Q6 40 3 25Q8 27 13 22"], g: [19, "M0 22C6 13 15 13 13 20C8 9 -4 33 4 32Q9 32 15 16C9 46 3 57 0 46C-2 39 15 30 19 22"], h: [19, "M0 22C18 1 10 -12 5 6L-1 32C5 18 17 6 12 24Q8 42 19 22"], i: [9, "M0 22L4 16C-2 33 1 38 9 22 M6 9l.4 -1.3"], j: [9, "M0 22L5 16C-1 50 -10 55 -10 43Q-8 38 9 22 M7 9l.4 -1.3"], k: [19, "M0 22C16 0 11 -12 5 6L-1 32C3 22 13 9 14 17Q13 23 5 24Q10 42 19 22"], l: [10, "M0 22C16 3 11 -12 5 4C-2 22 -3 46 10 22"], m: [28, "M0 22L4 16L0 32C10 12 16 8 10 32C19 11 26 11 21 25Q17 41 28 22"], n: [20, "M0 22Q7 8 1 32C10 13 18 9 13 24Q8 42 20 22"], o: [18, "M0 22C11 7 17 20 9 29C-1 40 -4 18 9 16Q10 25 18 22"], p: [19, "M0 22L5 16L-3 46C6 5 22 9 12 28Q6 35 3 29Q12 32 19 22"], q: [17, "M0 22C7 12 14 14 13 19C7 11 -3 34 4 32Q10 30 15 16L7 46Q8 30 17 22"], r: [16, "M0 22C9 13 3 10 3 17Q4 20 10 17C3 34 9 37 16 22"], s: [15, "M0 22L9 14C4 18 17 32 4 32Q-1 32 1 28Q9 31 15 22"], t: [12, "M0 22L9 3C1 24 -3 45 12 22 M-1 14L15 12"], u: [20, "M0 22L4 16C-5 43 8 32 15 16C9 34 14 37 20 22"], v: [17, "M0 22Q5 8 4 24C2 48 19 11 12 15Q9 22 17 22"], w: [26, "M0 22L5 16C-3 42 7 33 13 17C6 45 26 27 21 16Q17 20 26 22"], x: [19, "M0 22C12 3 5 48 19 22 M2 32L17 15"], y: [19, "M0 22L4 16C-6 44 10 29 15 16C7 54 -5 52 0 42Q4 37 19 22"], z: [18, "M0 22C12 8 18 15 5 26C21 19 6 51 1 46Q-5 42 18 22"], " ": [10, ""], "-": [14, "M1 24L11 23"], ".": [6, "M2 31l.3 -1"],
};
function svgElement(tag: string, attributes: Record<string, string | number> = {}) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
  return element;
}
onMounted(() => {
  if (!container.value) return;
  const name = props.name.trim() || "HonoBlog", chars = Array.from(name);
  const drawing = svgElement("svg", { role: "img", "aria-label": t.value.signature(name), height: 50, stroke: "currentColor", fill: "none", "stroke-linejoin": "round", "stroke-linecap": "round" });
  let elements: SVGElement[] = [];
  const paths = props.signature?.paths ?? [];
  if (paths.length) {
    elements = paths.map(item => svgElement('path', { d:item.d, 'stroke-width':item.width,
      fill:item.filled?'currentColor':'none', stroke:item.filled?'none':'currentColor' }));
  } else if (chars.some((char) => !letters[char] && !letters[char.toLowerCase()])) {
    const text = svgElement("text", { "font-family": "KaiTi, STKaiti, Segoe Script, cursive", "font-size": 36, fill: "currentColor" });
    text.textContent = name;
    elements = [text];
  } else {
    let x = 0;
    elements = chars.map((char) => {
      const capital = !letters[char], [width, d] = letters[char] ?? letters[char.toLowerCase()]!;
      const scale = capital ? 1.4 : 1;
      const path = svgElement("path", { d, transform: `translate(${x} ${32 * (1 - scale)}) scale(${scale})`, "stroke-width": 2.55 / scale });
      x += width * scale;
      return path;
    }).filter((path) => path.getAttribute("d"));
  }
  drawing.append(...elements);
  container.value.replaceChildren(drawing);
  try {
    const box = (drawing as SVGSVGElement).getBBox(), padding = Math.max(3, ...paths.map(p => p.width / 2 + 1));
    const width = box.width + padding * 2, height = box.height + padding * 2;
    if (box.width || box.height || paths.length) {
      drawing.setAttribute("viewBox", `${box.x - padding} ${box.y - padding} ${width} ${height}`);
      drawing.setAttribute("width", String(Math.min(160, Math.max(45, Math.round(50 * width / height)))));
    }
  } catch { drawing.setAttribute("width", "160"); }
  if ((props.preview && !props.play) || document.documentElement.dataset.reduceMotion === 'true' || window.matchMedia('(prefers-reduced-motion: reduce)').matches || !drawing.animate) return;
  const weights = elements.map((element,index) => paths[index]?.duration ?? (typeof SVGPathElement !== 'undefined' && element instanceof SVGPathElement && element.getTotalLength ? element.getTotalLength() || 1 : 1)), total = weights.reduce((sum, weight) => sum + weight, 0);
  let start = 0;
  elements.forEach((element, index) => {
    const end = Math.min(1, start + weights[index]! / total), text = element.localName === "text" || !!paths[index]?.filled;
    if (!text) { element.setAttribute("pathLength", "1"); element.setAttribute("stroke-dasharray", "1"); }
    const hidden = text ? { clipPath: "inset(0 100% 0 0)" } : { strokeDashoffset: 1, opacity: 0 }, shown = text ? { clipPath: "inset(0)" } : { strokeDashoffset: 0, opacity: 1 };
    try {
      animations.push(element.animate([{ ...hidden, offset: 0 }, { ...hidden, offset: start * .35 }, { ...hidden, opacity: 1, offset: start * .35 }, { ...shown, offset: end * .35 }, { ...shown, offset: .75 }, { ...hidden, offset: .9 }, { ...hidden, offset: 1 }], { duration: 8000, iterations: props.preview ? 1 : Infinity }));
    } catch { element.removeAttribute("stroke-dasharray"); element.removeAttribute("stroke-dashoffset"); }
    start = end;
  });
});
onBeforeUnmount(() => animations.forEach((animation) => animation.cancel()));
</script>

<template><div ref="container" class="signature-box">{{ name }}</div></template>
