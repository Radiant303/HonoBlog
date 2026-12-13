const BlogSignature = (() => {
  const key = 'blog-signature'
  const defaults = { name: 'Hanbing', mode: 'auto' }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const ns = 'http://www.w3.org/2000/svg'
  const svg = (tag, attributes = {}) => {
    const el = document.createElementNS(ns, tag)
    for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value)
    return el
  }

  function valid(config) {
    if (
      !config ||
      typeof config.name !== 'string' ||
      !config.name.trim() ||
      config.name.length > 40
    )
      return false
    if (config.mode === 'auto') return true
    return (
      ['draw', 'upload'].includes(config.mode) &&
      Array.isArray(config.lines) &&
      config.lines.length > 0 &&
      config.lines.length <= 256 &&
      config.lines.every(
        (line) =>
          typeof line?.d === 'string' &&
          /^[Mm][MmZzLlHhVvCcSsQqTtAaEe0-9.,+\s-]+$/.test(line.d) &&
          Number.isFinite(line.width) &&
          line.width >= 0 &&
          line.width <= 1000 &&
          (line.time === undefined || (Number.isFinite(line.time) && line.time > 0)),
      )
    )
  }
  function read() {
    try {
      const config = JSON.parse(localStorage.getItem(key))
      if (valid(config)) return config
    } catch {}
    return { ...defaults }
  }
  function save(config) {
    if (!valid(config)) throw Error('请检查作者名称和签名内容')
    const data = JSON.stringify(config)
    if (data.length > 160000) throw Error('签名笔画过多，请简化后再试')
    try {
      localStorage.setItem(key, data)
    } catch {
      throw Error('浏览器无法保存签名，请检查本地存储设置')
    }
  }

  const letters = {
    H: [35, 'M-4 15C-15 8 15 -12 12 0L5 33 M-1 23Q8 16 31 13 M34 -3C29 7 19 38 26 33Q31 30 35 22'],
    a: [20, 'M0 22C7 12 17 13 14 20C9 9 -3 32 4 32Q9 33 15 17C10 35 14 36 20 22'],
    b: [19, 'M0 22C17 4 12 -14 6 4Q1 18 0 31C10 7 21 14 11 28Q4 37 2 29Q11 32 19 22'],
    c: [16, 'M0 22C7 11 16 15 10 20C10 9 -5 32 5 32Q11 32 16 22'],
    d: [20, 'M0 22C7 12 16 13 13 20C9 9 -4 33 4 32Q10 32 20 -3C15 12 6 48 20 22'],
    e: [15, 'M0 22C-2 32 16 14 8 15C2 15 -4 35 7 31Q12 29 15 22'],
    f: [13, 'M0 22C17 3 12 -11 6 4C3 13 -6 52 0 46Q6 40 3 25Q8 27 13 22'],
    g: [19, 'M0 22C6 13 15 13 13 20C8 9 -4 33 4 32Q9 32 15 16C9 46 3 57 0 46C-2 39 15 30 19 22'],
    h: [19, 'M0 22C18 1 10 -12 5 6L-1 32C5 18 17 6 12 24Q8 42 19 22'],
    i: [9, 'M0 22L4 16C-2 33 1 38 9 22 M6 9l.4 -1.3'],
    j: [9, 'M0 22L5 16C-1 50 -10 55 -10 43Q-8 38 9 22 M7 9l.4 -1.3'],
    k: [19, 'M0 22C16 0 11 -12 5 6L-1 32C3 22 13 9 14 17Q13 23 5 24Q10 42 19 22'],
    l: [10, 'M0 22C16 3 11 -12 5 4C-2 22 -3 46 10 22'],
    m: [28, 'M0 22L4 16L0 32C10 12 16 8 10 32C19 11 26 11 21 25Q17 41 28 22'],
    n: [20, 'M0 22Q7 8 1 32C10 13 18 9 13 24Q8 42 20 22'],
    o: [18, 'M0 22C11 7 17 20 9 29C-1 40 -4 18 9 16Q10 25 18 22'],
    p: [19, 'M0 22L5 16L-3 46C6 5 22 9 12 28Q6 35 3 29Q12 32 19 22'],
    q: [17, 'M0 22C7 12 14 14 13 19C7 11 -3 34 4 32Q10 30 15 16L7 46Q8 30 17 22'],
    r: [16, 'M0 22C9 13 3 10 3 17Q4 20 10 17C3 34 9 37 16 22'],
    s: [15, 'M0 22L9 14C4 18 17 32 4 32Q-1 32 1 28Q9 31 15 22'],
    t: [12, 'M0 22L9 3C1 24 -3 45 12 22 M-1 14L15 12'],
    u: [20, 'M0 22L4 16C-5 43 8 32 15 16C9 34 14 37 20 22'],
    v: [17, 'M0 22Q5 8 4 24C2 48 19 11 12 15Q9 22 17 22'],
    w: [26, 'M0 22L5 16C-3 42 7 33 13 17C6 45 26 27 21 16Q17 20 26 22'],
    x: [19, 'M0 22C12 3 5 48 19 22 M2 32L17 15'],
    y: [19, 'M0 22L4 16C-6 44 10 29 15 16C7 54 -5 52 0 42Q4 37 19 22'],
    z: [18, 'M0 22C12 8 18 15 5 26C21 19 6 51 1 46Q-5 42 18 22'],
    ' ': [10, ''],
    '-': [14, 'M1 24L11 23'],
    '.': [6, 'M2 31l.3 -1'],
  }

  function automatic(name) {
    const chars = Array.from(name)
    if (chars.some((char) => !letters[char] && !letters[char.toLowerCase()])) {
      const text = svg('text', {
        'font-family': 'KaiTi, STKaiti, Segoe Script, cursive',
        'font-size': 36,
        fill: 'currentColor',
      })
      text.textContent = name
      return [text]
    }
    let x = 0
    return chars
      .map((char) => {
        const capital = !letters[char]
        const [width, d] = letters[char] || letters[char.toLowerCase()]
        const scale = capital ? 1.4 : 1
        const glyph = svg('path', {
          d,
          transform: `translate(${x} ${32 * (1 - scale)}) scale(${scale})`,
          'stroke-width': 2.55 / scale,
        })
        x += width * scale
        return glyph
      })
      .filter((glyph) => glyph.getAttribute('d'))
  }

  function path(line) {
    return svg('path', {
      d: line.d,
      'stroke-width': line.width,
      fill: line.filled ? 'currentColor' : 'none',
    })
  }
  function render(container, config, iterations = Infinity) {
    const drawing = svg('svg', {
      role: 'img',
      'aria-label': config.name + ' 的签名',
      height: 50,
      stroke: 'currentColor',
      fill: 'none',
      'stroke-linejoin': 'round',
      'stroke-linecap': 'round',
    })
    const elements = config.mode === 'auto' ? automatic(config.name) : config.lines.map(path)
    drawing.append(...elements)
    container.replaceChildren(drawing)
    const box = drawing.getBBox()
    const padding = Math.max(3, ...(config.lines || []).map((line) => line.width))
    const w = box.width + 2 * padding,
      h = box.height + 2 * padding
    drawing.setAttribute('viewBox', `${box.x - padding} ${box.y - padding} ${w} ${h}`)
    drawing.setAttribute('width', Math.min(160, Math.max(45, Math.round((50 * w) / h))))
    if (!iterations || reduced.matches || !drawing.animate) return
    const weights = elements.map((el, i) => config.lines?.[i].time || el.getTotalLength?.() || 1)
    const total = weights.reduce((a, b) => a + b, 0)
    let start = 0
    elements.forEach((el, i) => {
      const end = Math.min(1, start + weights[i] / total)
      const filled = el.localName === 'text' || config.lines?.[i].filled
      if (!filled) {
        el.setAttribute('pathLength', '1')
        el.setAttribute('stroke-dasharray', '1')
      }
      const hidden = filled
        ? { clipPath: 'inset(0 100% 0 0)' }
        : { strokeDashoffset: 1, opacity: 0 }
      const shown = filled ? { clipPath: 'inset(0)' } : { strokeDashoffset: 0, opacity: 1 }
      const frames = [
        { ...hidden, offset: 0 },
        { ...hidden, offset: start * 0.35 },
        { ...hidden, opacity: 1, offset: start * 0.35 },
        { ...shown, offset: end * 0.35 },
        { ...shown, offset: 0.75 },
        { ...hidden, offset: 0.9 },
        { ...hidden, offset: 1 },
      ]
      el.animate(frames, { duration: 8000, iterations })
      start = end
    })
  }

  const article = document.querySelector('.signature-box')
  const authors = document.querySelectorAll('[data-blog-author]')
  const meta = document.querySelector('meta[name="author"]')
  if (article || authors.length || meta) {
    const update = () => {
      const config = read()
      if (article) render(article, config)
      if (meta) meta.content = config.name
      authors.forEach((author) => {
        author.textContent = config.name
      })
    }
    update()
    if (article) reduced.addEventListener('change', update)
    window.addEventListener('storage', (event) => {
      if (!event.key || event.key === key) update()
    })
  }
  return { read, save, render, valid, path, reduced }
})()
