;(function () {
  const { $, $$, toast } = BlogAdmin
  const { read, save, valid, path, render, reduced } = BlogSignature
  const author = $('#author-name')
  const board = $('#signature-board')
  const preview = $('#signature-preview')
  const replay = $('#signature-replay')
  const undo = $('#signature-undo')
  const clear = $('#signature-clear')
  const file = $('#signature-file')
  const choose = $('#signature-choose')
  const modes = $$('[data-signature-mode]')
  const saved = read()
  let mode = saved.mode
  const strokes = mode === 'draw' ? saved.lines : []
  let uploaded = mode === 'upload' ? saved.lines : []
  let reading = false
  let stroke = null
  author.value = saved.name
  board.replaceChildren(...strokes.map(path))
  if (uploaded.length) $('#signature-filename').textContent = '已载入保存的签名'

  function draft() {
    const config = { name: author.value.trim(), mode }
    if (mode !== 'auto') config.lines = mode === 'draw' ? strokes : uploaded
    return config
  }
  function refresh(play = false) {
    const config = draft()
    const ready = valid(config)
    for (const button of modes) {
      button.setAttribute('aria-pressed', String(button.dataset.signatureMode === mode))
    }
    $('#signature-draw').hidden = mode !== 'draw'
    $('#signature-upload').hidden = mode !== 'upload'
    undo.disabled = clear.disabled = !strokes.length
    replay.hidden = reduced.matches
    replay.disabled = !ready
    if (ready) {
      render(preview, config, play ? 1 : 0)
    } else {
      preview.dataset.placeholder = !config.name
        ? '请输入作者名称'
        : mode === 'draw'
          ? '请在上方手写签名'
          : '请选择 SVG 文件'
      preview.replaceChildren()
    }
  }
  modes.forEach((button) =>
    button.addEventListener('click', () => {
      mode = button.dataset.signatureMode
      refresh()
    }),
  )
  author.addEventListener('input', () => refresh())
  replay.addEventListener('click', () => refresh(true))
  reduced.addEventListener('change', () => refresh())
  refresh()

  function point(event) {
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(
      board.getScreenCTM().inverse(),
    )
    return [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10]
  }
  board.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || stroke) return
    if (strokes.length >= 256) return toast('最多可写 256 笔', 'error')
    event.preventDefault()
    if (event.isTrusted) board.setPointerCapture(event.pointerId)
    const [x, y] = point(event)
    const line = { d: `M${x} ${y}l.1 .1`, width: 3 }
    stroke = { id: event.pointerId, x, y, line, el: path(line), start: performance.now() }
    board.append(stroke.el)
  })
  board.addEventListener('pointermove', (event) => {
    if (stroke?.id !== event.pointerId) return
    const [x, y] = point(event)
    if (Math.hypot(x - stroke.x, y - stroke.y) < 1) return
    stroke.line.d += `L${x} ${y}`
    stroke.el.setAttribute('d', stroke.line.d)
    stroke.x = x
    stroke.y = y
  })
  function finish(event) {
    if (stroke?.id !== event.pointerId) return
    stroke.line.time = Math.max(60, performance.now() - stroke.start)
    strokes.push(stroke.line)
    stroke = null
    refresh()
  }
  board.addEventListener('pointerup', finish)
  board.addEventListener('pointercancel', finish)
  board.addEventListener('lostpointercapture', finish)
  undo.addEventListener('click', () => {
    if (stroke || !strokes.length) return
    strokes.pop()
    board.lastElementChild.remove()
    refresh()
  })
  clear.addEventListener('click', () => {
    if (stroke) return
    strokes.length = 0
    board.replaceChildren()
    refresh()
  })

  function parsePaths(source) {
    const error = Error('请使用仅含路径的 SVG，并将变换和样式转换为路径属性')
    if (/<!DOCTYPE|<!ENTITY/i.test(source)) throw error
    const doc = new DOMParser().parseFromString(source, 'image/svg+xml')
    const root = doc.documentElement
    if (root.localName !== 'svg' || doc.querySelector('parsererror')) throw error
    const allowed = ['svg', 'g', 'path', 'title', 'desc']
    for (const node of doc.querySelectorAll('*')) {
      if (
        !allowed.includes(node.localName) ||
        node.hasAttribute('transform') ||
        node.hasAttribute('style') ||
        node.getAttributeNames().some((key) => /^on/i.test(key))
      )
        throw error
    }
    const lines = Array.from(doc.querySelectorAll('path'), (node) => {
      const attr = (key) => node.closest(`[${key}]`)?.getAttribute(key)
      const d = node.getAttribute('d')?.trim() || ''
      const filled = attr('fill') !== 'none'
      const width = (attr('stroke') || 'none') === 'none' ? 0 : Number(attr('stroke-width') ?? 1)
      if (!filled && !width) throw error
      return { d, width, filled }
    })
    if (!valid({ name: 'SVG', mode: 'upload', lines })) throw error
    for (const line of lines) {
      if (
        CSS.supports('d', 'path("M0 0")') &&
        !CSS.supports('d', `path("${line.d.replace(/\s+/g, ' ')}")`)
      )
        throw error
      const length = path(line).getTotalLength()
      if (!Number.isFinite(length) || length <= 0) throw error
    }
    return lines
  }
  choose.addEventListener('click', () => file.click())
  file.addEventListener('change', async () => {
    const selected = file.files[0]
    if (!selected) return
    file.value = ''
    reading = choose.disabled = true
    try {
      if (!/\.svg$/i.test(selected.name) || selected.size > 128 * 1024)
        throw Error('请选择不超过 128 KB 的 SVG 文件')
      uploaded = parsePaths(await selected.text())
      $('#signature-filename').textContent = selected.name
      refresh()
    } catch (error) {
      toast(error.message, 'error')
    } finally {
      reading = choose.disabled = false
    }
  })
  $('#settings-form').addEventListener('submit', (event) => {
    const config = draft()
    try {
      if (!config.name) throw Error('请输入作者名称')
      if (mode === 'draw' && (stroke || !strokes.length)) throw Error('请先完成手写签名')
      if (mode === 'upload' && (reading || !uploaded.length)) throw Error('请先选择有效的 SVG 签名')
      save(config)
      author.value = config.name
    } catch (error) {
      event.preventDefault()
      event.stopPropagation()
      $('[data-target="settings-basic"]').click()
      const target = !config.name ? author : mode === 'upload' ? choose : board
      target.focus()
      target.scrollIntoView({ block: 'center' })
      toast(error.message, 'error')
    }
  })
})()
