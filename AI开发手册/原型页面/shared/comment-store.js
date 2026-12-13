const BlogCommentStore = (() => {
  const likePrefix = 'blog-comment-like:'
  const memory = new Map()
  function liked(id) {
    if (memory.has(id)) return memory.get(id)
    try {
      return localStorage.getItem(likePrefix + id) === '1'
    } catch {
      return false
    }
  }
  function localLike(id, value) {
    try {
      if (value) localStorage.setItem(likePrefix + id, '1')
      else localStorage.removeItem(likePrefix + id)
      memory.delete(id)
    } catch {
      memory.set(id, value)
    }
    return { liked: value, likes: Number(value) }
  }
  function localList(path) {
    const items = []
    if (path === '/posts/guide') {
      const id = 'guide-4'
      items.push({
        id,
        author: '柃夏chapu',
        createdAt: '2026-12-08T12:30:00+08:00',
        content: '欢迎体验这款博客主题，有问题也可以在 GitHub 提 Issue。',
        liked: liked(id),
        likes: Number(liked(id)),
      })
    }
    return { items, viewer: null, requireLogin: true, local: true }
  }
  const endpoint = '/api/comments'
  async function request(url, method, body) {
    const response = await fetch(url, {
      method,
      mode: 'same-origin',
      credentials: 'same-origin',
      redirect: 'error',
      cache: 'no-store',
      headers: body
        ? { 'Content-Type': 'application/json', Accept: 'application/json' }
        : { Accept: 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(12000),
    })
    const isHtml = response.headers.get('content-type')?.includes('text/html')
    if (method === 'GET' && ([404, 405, 501].includes(response.status) || (response.ok && isHtml)))
      return null
    if (!response.ok) {
      const error = Error('评论服务暂时不可用')
      error.status = response.status
      throw error
    }
    return response.json()
  }
  async function list(path) {
    if (location.protocol === 'file:') return localList(path)
    const data = await request(endpoint + '?path=' + encodeURIComponent(path), 'GET')
    if (data === null) return localList(path)
    if (!Array.isArray(data.items)) throw Error('无效的评论列表')
    const items = data.items
      .filter(
        (item) =>
          item &&
          (item.status === undefined || item.status === 'approved') &&
          (item.path === undefined || item.path === path) &&
          item.id != null &&
          typeof item.content === 'string' &&
          typeof item.author === 'string',
      )
      .map((item) => ({
        ...item,
        id: String(item.id),
        parentId: item.parentId == null ? null : String(item.parentId),
        liked: item.liked === true,
        likes: Number.isSafeInteger(item.likes) && item.likes >= 0 ? item.likes : 0,
      }))
    return { items, viewer: data.viewer, requireLogin: data.requireLogin !== false, local: false }
  }
  async function like(id, value, local) {
    if (local) return localLike(id, value)
    const result = await request(endpoint + '/' + encodeURIComponent(id) + '/like', 'PUT', {
      liked: value,
    })
    if (
      !Number.isSafeInteger(result.likes) ||
      result.likes < 0 ||
      typeof result.liked !== 'boolean'
    )
      throw Error('点赞未确认')
    return { likes: result.likes, liked: result.liked }
  }
  async function submit(path, content, parentId) {
    const result = await request(endpoint, 'POST', { path, content, parentId })
    if (!['approved', 'pending'].includes(result?.status)) throw Error('提交未确认')
    return result.status
  }
  return { list, like, submit, liked, likePrefix }
})()
