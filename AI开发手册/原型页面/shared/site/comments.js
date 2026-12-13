;(function () {
  const root = document.querySelector('.comments[data-comment-path]')
  if (!root) return
  const path = root.dataset.commentPath
  const store = BlogCommentStore
  const $ = (selector) => root.querySelector(selector)
  root.innerHTML = `
    <form class="comment-compose">
      <div class="comment-panel">
        <div class="comment-replying" hidden><span></span><button type="button">取消回复</button></div>
        <textarea aria-label="评论内容" placeholder="发条友善的评论吧（支持 Markdown 语法）…" maxlength="10000"></textarea>
        <div class="comment-preview" id="comment-preview" hidden><strong>预览：</strong><div class="comment-text"></div></div>
        <div class="comment-toolbar">
          <a href="https://docs.github.com/zh/get-started/writing-on-github/getting-started-with-writing-and-formatting-on-github/basic-writing-and-formatting-syntax" target="_blank" rel="noopener noreferrer" class="comment-tool" aria-label="Markdown 语法指南" title="Markdown 语法指南">
            <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path fill-rule="evenodd" d="M6 3h12a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm0 8h2V8l1.5 2L11 8v3h2V5h-2L9.5 7 8 5H6zm8-3 2 3 2.5-3H17V5h-2v3z"/></svg>
          </a>
          <button type="button" class="comment-tool" title="预览" aria-label="预览" aria-controls="comment-preview" aria-pressed="false">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12.5 20.25H7.7A4.1 4.1 0 0 1 3.6 16V7.8a4 4 0 0 1 4.1-4.1h8.6a4 4 0 0 1 4 4.1v4.5"/><circle cx="12" cy="12" r="4.8"/><path d="m15.5 15.5 3.5 3.5"/></svg>
          </button>
          <span class="comment-word-count">0 字</span>
          <button class="comment-button comment-login" type="button" title="使用 GitHub 登录" aria-label="使用 GitHub 登录">登录</button>
          <button class="comment-button comment-submit" type="submit" hidden>提交</button>
        </div>
      </div>
      <p class="comment-notice" role="status"></p>
    </form>
    <div class="comment-heading">
      <h2>评论</h2>
      <button type="button" data-order="asc" aria-pressed="false">按正序</button>
      <button type="button" data-order="desc" aria-pressed="true">按倒序</button>
      <button type="button" data-order="hot" aria-pressed="false">按热度</button>
    </div>
    <div class="comment-list"></div>
    <div class="comment-operation"><button type="button" class="comment-button">刷新</button></div>`
  const form = $('.comment-compose')
  const input = $('textarea')
  const preview = $('.comment-preview')
  const previewButton = $('button.comment-tool')
  const login = $('.comment-login')
  const submit = $('.comment-submit')
  const list = $('.comment-list')
  const refresh = $('.comment-operation button')
  const reply = $('.comment-replying')
  const notice = (message) => {
    $('.comment-notice').textContent = message
  }
  const draftKey = 'blog-comment-draft:' + path
  let data,
    replyTo = null,
    order = 'desc',
    loading = false,
    sending = false
  const pendingLikes = new Set()

  function element(tag, className = '', text = '') {
    const el = document.createElement(tag)
    if (className) el.className = className
    if (text) el.textContent = text
    return el
  }
  function inline(container, text) {
    const re =
      /`([^`\n]+)`|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|~~([^~\n]+)~~|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g
    let i = 0
    for (const m of text.matchAll(re)) {
      container.append(text.slice(i, m.index))
      const kind = m[1] ? 'code' : m[2] ? 'strong' : m[3] ? 'em' : m[4] ? 'del' : 'a'
      const item = element(kind, '', m[1] || m[2] || m[3] || m[4] || m[5])
      if (kind === 'a') {
        item.href = m[6]
        item.target = '_blank'
        item.rel = 'noopener noreferrer nofollow ugc'
      }
      container.append(item)
      i = m.index + m[0].length
    }
    container.append(text.slice(i))
  }
  function renderMarkdown(target, value) {
    const fragment = document.createDocumentFragment()
    let block, group
    for (const line of value.split(/\r?\n/)) {
      if (line.startsWith('```')) {
        group = null
        if (block) block = null
        else {
          block = element('pre')
          fragment.append(block)
        }
        continue
      }
      if (block) {
        block.append(line + '\n')
        continue
      }
      const token = line.match(/^(#{1,6}|>|[-*+]|\d+\.)\s+(.*)$/)
      const mark = token?.[1] || ''
      const type = /^\d/.test(mark) ? 'ol' : /^[-*+]/.test(mark) ? 'ul' : null
      if (!type) group = null
      if (type && group?.localName !== type) {
        group = element(type)
        fragment.append(group)
      }
      const tag = group
        ? 'li'
        : mark === '>'
          ? 'blockquote'
          : mark
            ? 'h' + Math.min(mark.length + 2, 5)
            : 'p'
      const row = element(tag)
      inline(row, token ? token[2] : line)
      ;(group || fragment).append(row)
    }
    target.replaceChildren(fragment)
  }
  function edit() {
    const value = input.value
    const count =
      value.match(/[\p{Script=Han}]|[\p{Script=Latin}\p{Script=Cyrillic}\d_]+(?:[.,][\d]+)*/gu)
        ?.length || 0
    $('.comment-word-count').textContent = `${count} 字`
    if (!preview.hidden) renderMarkdown($('.comment-preview .comment-text'), value)
  }
  input.addEventListener('input', edit)
  previewButton.onclick = () => {
    preview.hidden = !preview.hidden
    previewButton.setAttribute('aria-pressed', String(!preview.hidden))
    edit()
  }
  function setReply(target) {
    replyTo = target?.id ?? null
    reply.hidden = !target
    $('.comment-replying span').textContent = target ? '回复 ' + target.author : ''
    input.placeholder = target ? '@' + target.author : '发条友善的评论吧（支持 Markdown 语法）…'
  }
  $('.comment-replying button').onclick = () => {
    setReply(null)
    input.focus()
  }
  const heart = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M12 18.8S4.4 14 4.4 9.5A4.15 4.15 0 0 1 12 7.1a4.15 4.15 0 0 1 7.6 2.4C19.6 14 12 18.8 12 18.8Z"/></svg>`
  const arrow = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="m10 5-7 6 7 6v-4c4.6 0 8 1.5 11 6-.4-7-4-10.3-11-10.3Z"/></svg>`
  function card(item, parent) {
    const row = element('div', 'comment-row')
    const avatar = element('span', 'comment-avatar', Array.from(item.author)[0] || '访')
    avatar.setAttribute('aria-hidden', 'true')
    if (typeof item.avatar === 'string' && /^https:\/\//i.test(item.avatar)) {
      const img = element('img', 'comment-avatar')
      img.alt = ''
      img.loading = 'lazy'
      img.referrerPolicy = 'no-referrer'
      img.onerror = () => img.replaceWith(avatar)
      img.src = item.avatar
      row.append(img)
    } else row.append(avatar)
    const body = element('div', 'comment-card')
    const meta = element('div', 'comment-byline')
    const date = new Date(item.createdAt)
    const time = element('time')
    if (Number.isFinite(date.getTime())) {
      time.dateTime = date.toISOString()
      time.textContent = date.toLocaleString('zh-CN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
    }
    const actions = element('div', 'comment-actions')
    const like = element('button', 'comment-action comment-like')
    like.type = 'button'
    like.dataset.like = item.id
    like.title = item.liked ? '取消点赞' : '点赞'
    like.setAttribute('aria-label', `${like.title}：${item.author} 的评论，${item.likes} 个赞`)
    like.setAttribute('aria-pressed', String(item.liked))
    like.disabled = pendingLikes.has(item.id)
    like.innerHTML = heart
    like.append(String(item.likes))
    like.onclick = () => toggleLike(item, like)
    const respond = element('button', 'comment-action')
    respond.type = 'button'
    respond.innerHTML = arrow
    respond.title = '回复'
    respond.setAttribute('aria-label', '回复 ' + item.author)
    respond.onclick = () => {
      if (sending) return
      notice('')
      setReply(item)
      input.focus({ preventScroll: true })
      form.scrollIntoView({ block: 'center' })
    }
    actions.append(like, respond)
    meta.append(element('strong', '', item.author), time, actions)
    const text = element('div', 'comment-text')
    renderMarkdown(text, item.content)
    if (parent) text.firstElementChild?.prepend('@' + parent.author + ' ')
    body.append(meta, text)
    row.append(body)
    return row
  }

  function render() {
    if (!data) return
    login.hidden = !!data.viewer
    submit.hidden = !data.viewer && data.requireLogin
    const items = data.items
    const byId = new Map(items.map((item) => [item.id, item]))
    const roots = items.filter((item) => !item.parentId)
    const children = new Map(roots.map((item) => [item.id, []]))
    for (const item of items) {
      if (!item.parentId) continue
      let parent = byId.get(item.parentId)
      const seen = new Set([item.id])
      while (parent?.parentId && !seen.has(parent.id)) {
        seen.add(parent.id)
        parent = byId.get(parent.parentId)
      }
      children.get(parent?.id)?.push(item)
    }
    const time = (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)
    roots.sort((a, b) =>
      order === 'asc' ? time(a, b) : (order === 'hot' && b.likes - a.likes) || time(b, a),
    )
    const fragment = document.createDocumentFragment()
    let total = 0
    for (const item of roots) {
      const row = card(item)
      const replies = element('div', 'comment-replies')
      const nested = children.get(item.id).sort(time)
      for (const child of nested) replies.append(card(child, byId.get(child.parentId)))
      total += 1 + nested.length
      row.lastElementChild.append(replies)
      fragment.append(row)
    }
    list.replaceChildren(fragment)
    $('.comment-heading h2').textContent = total ? total + ' 评论' : '评论'
    if (replyTo && !byId.has(replyTo)) setReply(null)
  }
  async function toggleLike(item, button) {
    if (pendingLikes.has(item.id) || loading || sending) return
    pendingLikes.add(item.id)
    button.disabled = true
    refresh.disabled = true
    notice('')
    try {
      const result = await store.like(item.id, !item.liked, data.local)
      Object.assign(item, result)
    } catch {
      notice('点赞未成功，请稍后重试。')
    } finally {
      pendingLikes.delete(item.id)
      refresh.disabled = pendingLikes.size > 0
      render()
      if (document.activeElement === document.body) {
        Array.from(list.querySelectorAll('[data-like]'))
          .find((el) => el.dataset.like === item.id)
          ?.focus({ preventScroll: true })
      }
    }
  }
  for (const button of root.querySelectorAll('[data-order]')) {
    button.onclick = () => {
      order = button.dataset.order
      for (const option of root.querySelectorAll('[data-order]'))
        option.setAttribute('aria-pressed', String(option === button))
      render()
    }
  }
  async function load() {
    if (loading || sending || pendingLikes.size) return
    loading = refresh.disabled = login.disabled = submit.disabled = true
    refresh.textContent = '刷新中…'
    notice('')
    try {
      const next = await store.list(path)
      if (data && !data.local && next.local) throw Error('站内接口不可用')
      data = next
      render()
    } catch {
      notice('暂时无法加载评论，请点击刷新。')
    } finally {
      loading = refresh.disabled = login.disabled = submit.disabled = false
      refresh.textContent = '刷新'
    }
  }
  refresh.onclick = load
  login.onclick = () => {
    if (!data || data.local) {
      notice('本站尚未连接 GitHub 登录服务。')
      return
    }
    if (input.value || replyTo) {
      try {
        sessionStorage.setItem(
          draftKey,
          JSON.stringify({ value: input.value, replyTo, time: Date.now() }),
        )
      } catch {
        notice('当前浏览器无法暂存草稿，请先复制内容再登录。')
        return
      }
    }
    const back = location.pathname + location.search + '#comments'
    location.assign('/api/auth/github?returnTo=' + encodeURIComponent(back))
  }
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      form.requestSubmit()
    }
  })
  form.onsubmit = async (event) => {
    event.preventDefault()
    if (sending || loading || pendingLikes.size) return
    if (submit.hidden) return login.click()
    const content = input.value.trim()
    if (!content) {
      notice('请输入评论内容。')
      input.focus()
      return
    }
    sending = submit.disabled = input.readOnly = refresh.disabled = login.disabled = true
    $('.comment-replying button').disabled = true
    try {
      const status = await store.submit(path, content, replyTo)
      setReply(null)
      input.value = ''
      if (!preview.hidden) previewButton.click()
      edit()
      sending = false
      if (status === 'approved') await load()
      else notice('评论已提交，等待审核。')
    } catch (error) {
      if (error.status === 401) {
        data.viewer = null
        data.requireLogin = true
        render()
        notice('请先使用 GitHub 登录再提交。')
      } else notice('提交未成功，已保留输入内容。')
    } finally {
      sending = submit.disabled = input.readOnly = refresh.disabled = login.disabled = false
      $('.comment-replying button').disabled = false
    }
  }
  window.addEventListener('storage', (event) => {
    if (!data?.local || (event.key && !event.key.startsWith(store.likePrefix))) return
    for (const item of data.items) {
      item.liked = store.liked(item.id)
      item.likes = Number(item.liked)
    }
    render()
  })
  async function start() {
    await load()
    try {
      const draft = JSON.parse(sessionStorage.getItem(draftKey))
      sessionStorage.removeItem(draftKey)
      if (!draft || Date.now() - draft.time > 900000 || input.value) return
      input.value = draft.value
      setReply(data?.items.find((item) => item.id === draft.replyTo))
      edit()
    } catch {}
  }
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect()
          start()
        }
      },
      { rootMargin: '100px' },
    )
    observer.observe(root)
  } else start()
})()
