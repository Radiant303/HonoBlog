function initBlogDetail(posts) {
  const params = new URLSearchParams(location.search)
  const $ = (selector) => document.querySelector(selector)
  const timeline = $('.timeline-list')
  const archive = document.body.dataset.archive
  if (archive && timeline) {
    const key = params.get(archive)
    if (!key) return
    const category = archive === 'category'
    const matches = posts.filter((post) =>
      category ? post.category === key : post.tags.some((tag) => tag.toLowerCase() === key),
    )
    if (!matches.length) return
    const name = category ? key : matches[0].tags.find((tag) => tag.toLowerCase() === key)
    document.title = `${category ? '分类' : '标签'} · ${name} - 个人博客`
    $('.page-header .highlight').lastChild.textContent = name
    $('.page-header p').textContent = `共有 ${matches.length} 篇文章。`
    const sample = timeline.querySelector('li')
    timeline.replaceChildren()
    matches
      .sort((a, b) => b.date.localeCompare(a.date))
      .forEach((post) => {
        const row = sample.cloneNode(true)
        row.querySelector('.timeline-date').textContent = post.date
        const link = row.querySelector('a')
        link.href = post.url
        link.textContent = post.title
        row.querySelector('.icon-pushpin')?.remove()
        if (post.pinned) {
          const pin = document.createElement('i')
          pin.className = 'iconfont icon-pushpin'
          row.append(pin)
        }
        timeline.append(row)
      })
    return
  }

  const post = posts.find((item) => item.slug === params.get('post'))
  if (!post || post.slug === 'markdown') return
  const template = document.getElementById('post-' + post.slug)
  if (!template) return
  const { date, modified, words, minutes, url } = template.dataset
  const content = template.content
  document.title = post.title + ' - 个人博客'
  document.body.dataset.postTitle = post.title
  document.body.dataset.postUrl = url
  $('.meta-title').textContent = $('.article-header h1').textContent = post.title
  $('.meta-description').textContent = [post.category, ...post.tags].join(' / ')
  $('.meta-slug').textContent = '/posts/' + post.slug
  const comments = $('.comments[data-comment-path]')
  if (comments) comments.dataset.commentPath = '/posts/' + post.slug
  const values = [date, words + ' 字', minutes + ' 分钟']
  document.querySelectorAll('.post-meta span').forEach((el, i) => (el.textContent = values[i]))
  $('.outdate span').textContent =
    `这篇文章最后修改于 ${modified.split('日')[0]}日，部分内容可能已经不适用，如有疑问可联系作者。`
  $('.archive-info').replaceChildren(...content.querySelector('.archive-info').children)
  $('#markdown-wrapper').replaceChildren(...content.querySelector('article').childNodes)
  $('.toc').replaceChildren(...content.querySelector('.toc').childNodes)
  $('#share-qr').content.replaceChildren(content.querySelector('svg'))
  const copyright = document.querySelectorAll('.copyright > p')
  copyright[0].textContent = '文章标题：' + post.title
  copyright[2].firstElementChild.textContent = '文章链接：' + url
  $('.copyright-url').dataset.copyPost = url
  copyright[3].textContent = '最后修改时间：' + modified

  const ordered = [...posts].sort((a, b) => b.date.localeCompare(a.date))
  const index = ordered.indexOf(post)
  document.querySelectorAll('.post-nav > div').forEach((slot, i) => {
    slot.replaceChildren()
    const neighbor = ordered[index + (i ? 1 : -1)]
    if (!neighbor) return
    const link = document.createElement('a')
    link.href = neighbor.url
    const title = document.createElement('span')
    title.textContent = neighbor.title
    const arrow = document.createElement('i')
    arrow.className = 'iconfont icon-arrow-' + (i ? 'right' : 'left')
    link.append(...(i ? [title, arrow] : [arrow, title]))
    slot.append(link)
  })
}
