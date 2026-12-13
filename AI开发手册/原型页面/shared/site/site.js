;(function () {
  var $ = function (s, c) {
      return (c || document).querySelector(s)
    },
    $$ = function (s, c) {
      return Array.from((c || document).querySelectorAll(s))
    }
  var root = document.documentElement
  function storageGet() {
    try {
      return localStorage.getItem('blog-theme') || 'system'
    } catch (e) {
      return 'system'
    }
  }
  function storageSet(v) {
    try {
      localStorage.setItem('blog-theme', v)
    } catch (e) {}
  }
  function effectiveTheme(v) {
    return v === 'system'
      ? matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light'
      : v
  }
  function updateTheme(v) {
    var effective = effectiveTheme(v)
    root.setAttribute('data-theme', effective)
    root.style.setProperty(
      '--color-accent',
      effective === 'dark'
        ? window.__darkAccent || '252 207 49'
        : window.__lightAccent || '245 85 85',
    )
    root.style.setProperty(
      '--color-bg-root',
      effective === 'dark' ? window.__darkRoot || '0 2 18' : window.__lightRoot || '250 250 250',
    )
    var thumb = $('.theme-thumb')
    if (thumb)
      thumb.style.transform = 'translateX(' + ({ light: 4, system: 36, dark: 68 }[v] || 36) + 'px)'
    $$('.theme-buttons button').forEach(function (b) {
      b.setAttribute('aria-checked', b.dataset.themeValue === v ? 'true' : 'false')
    })
  }
  updateTheme(storageGet())
  $$('.theme-buttons button').forEach(function (b) {
    b.addEventListener('click', function () {
      storageSet(b.dataset.themeValue)
      updateTheme(b.dataset.themeValue)
    })
  })
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () {
    if (storageGet() === 'system') updateTheme('system')
  })
  var started = new Date('2024-04-14T00:00:00Z'),
    running = $('.running-days')
  if (running) {
    var days = Math.floor((Date.now() - started.getTime()) / 86400000)
    running.textContent = days < 0 ? 'Ops! 网站还没有发布' : '已经运行了 ' + days + ' 天'
  }
  function toast(message) {
    var stack = $('.toast-stack')
    if (!stack) return
    var el = document.createElement('div')
    el.className = 'toast'
    var text = document.createElement('span')
    text.textContent = message
    var close = document.createElement('button')
    close.type = 'button'
    close.setAttribute('aria-label', 'Close Toast')
    close.className = 'iconfont icon-close'
    el.append(text, close)
    stack.appendChild(el)
    var timer = setTimeout(remove, 3000)
    function remove() {
      clearTimeout(timer)
      el.remove()
    }
    close.addEventListener('click', remove)
  }
  function copyText(text, message) {
    toast(message)
    var area = document.createElement('textarea')
    area.value = text
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    try {
      document.execCommand('copy')
    } catch (e) {}
    area.remove()
  }
  var modal = $('.modal-root'),
    modalContent = $('.modal-content'),
    lastFocus = null
  function openModal(html) {
    if (!modal) return
    lastFocus = document.activeElement
    modalContent.innerHTML = html
    modal.classList.add('open')
    modal.setAttribute('aria-hidden', 'false')
    document.body.style.overflow = 'hidden'
    var input = $('input', modalContent)
    if (input)
      setTimeout(function () {
        input.focus()
      }, 30)
  }
  function closeModal() {
    if (!modal || !modal.classList.contains('open')) return
    modal.classList.remove('open')
    modal.setAttribute('aria-hidden', 'true')
    modalContent.innerHTML = ''
    document.body.style.overflow = ''
    if (lastFocus) lastFocus.focus()
  }
  if (modal) {
    $('.modal-overlay', modal).addEventListener('click', closeModal)
    modal.addEventListener('click', function (e) {
      if (e.target === modalContent) closeModal()
    })
  }
  const posts = [
    {
      title: '博客使用指南',
      slug: 'guide',
      category: '教程',
      tags: ['Astro', 'Blog'],
      date: '04-01',
      pinned: true,
      text: '从安装依赖到部署上线，介绍如何配置站点、导航、主题颜色和评论。',
      keywords: 'Astro Blog 安装 部署 配置 pnpm Vercel',
    },
    {
      title: '如何在博客中使用图标？',
      slug: 'how-to-use-icons',
      category: '教程',
      tags: ['Icon'],
      date: '05-08',
      text: '介绍如何通过 font-class 引用图标，以及如何在 iconfont 上管理和导出图标。',
      keywords: 'Icon iconfont SVG Remix 图标',
    },
    {
      title: '在文章中嵌入视频和代码',
      slug: 'embed',
      category: '例子',
      tags: ['Video', 'Markdown'],
      date: '04-04',
      text: '介绍如何在文章中嵌入 CodePen、YouTube 和 Bilibili 的内容。',
      keywords: 'Video Markdown Codepen YouTube Bilibili 视频',
    },
    {
      title: 'Markdown 示例',
      slug: 'markdown',
      category: '例子',
      tags: ['Markdown'],
      date: '04-01',
      text: '展示标题、段落、图片、强调、删除线、引用、链接、表格、代码块、KaTeX 公式、列表和 Spoiler。',
      keywords: 'Markdown KaTeX 公式 代码 表格 图片',
    },
  ].map((post) => ({ ...post, url: '../文章详情/文章详情原型.html?post=' + post.slug }))
  var searchData = [
    ...posts,
    {
      title: '自述',
      url: '../关于/关于原型.html',
      text: '关于本站、作者 lxchapu 与致谢。本站的设计理念是简洁，快速，可爱。',
      keywords: '关于 作者 Astro React',
    },
    {
      title: '项目',
      url: '../项目/项目原型.html',
      text: '这些是我创建或参与的项目，如果你感兴趣不妨去给个 Star。',
      keywords: '项目 博客主题 GitHub',
    },
    {
      title: '朋友们',
      url: '../朋友们/朋友们原型.html',
      text: '我的小伙伴们和一些有趣的站点。怎么申请友链？',
      keywords: '友链 朋友 申请',
    },
  ]
  if (typeof initBlogDetail === 'function') initBlogDetail(posts)
  initBlogChat(searchData)
  function searchPanel() {
    return (
      '<div class="search-panel"><input class="search-input" type="text" placeholder="Search..." maxlength="64" aria-label="搜索内容"><div class="search-results"><div class="search-state">' +
      window.__searchEmpty +
      '</div></div><div class="search-brand"><a href="https://pagefind.app/" target="_blank" rel="noopener noreferrer" style="display:flex;align-items:center"><span>Search by</span><span>pagefind</span></a></div></div>'
    )
  }
  function openSearch() {
    if (!modal) return
    openModal(searchPanel())
    var input = $('.search-input'),
      results = $('.search-results'),
      timer = null,
      version = 0
    function renderState(type) {
      results.innerHTML =
        '<div class="search-state ' +
        (type === 'none' ? 'search-state-column' : '') +
        '">' +
        (type === 'loading'
          ? window.__searchLoading
          : type === 'none'
            ? window.__searchNone + '<div>无内容</div>'
            : window.__searchEmpty) +
        '</div>'
    }
    function run() {
      var value = input.value.trim(),
        current = ++version
      if (!value) {
        renderState('empty')
        return
      }
      renderState('loading')
      setTimeout(function () {
        if (current !== version) return
        var query = value.toLowerCase()
        var matches = searchData.filter(function (item) {
          return (item.title + ' ' + item.text + ' ' + item.keywords).toLowerCase().includes(query)
        })
        if (!matches.length) {
          renderState('none')
          return
        }
        results.innerHTML =
          '<div class="search-count">找到以下 ' +
          matches.length +
          ' 条结果</div>' +
          matches
            .map(function (item) {
              var title = item.title.replace(
                new RegExp(value.replace(/[.*+?^()|[\]\\{}$]/g, '\\$&'), 'ig'),
                function (m) {
                  return '<mark>' + m + '</mark>'
                },
              )
              return (
                '<a class="search-result" href="' +
                item.url +
                '"><div class="search-result-title">' +
                title +
                '</div><p>' +
                item.text +
                '</p></a>'
              )
            })
            .join('')
      }, 180)
    }
    input.addEventListener('input', function () {
      clearTimeout(timer)
      timer = setTimeout(run, 350)
    })
  }
  $$('.search-trigger').forEach(function (b) {
    b.addEventListener('click', openSearch)
  })
  var drawer = $('.drawer-root')
  function closeDrawer() {
    if (!drawer) return
    drawer.classList.remove('open')
    drawer.setAttribute('aria-hidden', 'true')
    document.body.style.overflow = ''
  }
  $$('.menu-trigger').forEach(function (b) {
    b.addEventListener('click', function () {
      drawer.classList.add('open')
      drawer.setAttribute('aria-hidden', 'false')
      document.body.style.overflow = 'hidden'
    })
  })
  if (drawer) {
    $('.drawer-overlay', drawer).addEventListener('click', closeDrawer)
    $$('a', drawer).forEach(function (a) {
      a.addEventListener('click', closeDrawer)
    })
  }
  document.addEventListener('keydown', function (e) {
    if (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      openSearch()
    }
    if (e.key === 'Escape') {
      closeModal()
      closeDrawer()
    }
  })
  function openShare() {
    var qr = $('#share-qr')
    openModal(
      '<div class="share-panel"><h2>分享此内容</h2><hr><div class="share-grid"><div>' +
        (qr ? qr.innerHTML : '') +
        '</div><div><div class="share-label">分享到...</div><div class="share-list"><button type="button" data-share-twitter><i class="iconfont icon-x"></i><span>Twitter</span></button><button type="button" data-share-copy><i class="iconfont icon-link"></i><span>复制链接</span></button></div></div></div></div>',
    )
  }
  function openDonate() {
    var image = $('#donate-image')
    openModal(
      '<div class="donate-panel"><h2>感谢您的支持，这将成为我前进的最大动力。</h2>' +
        (image ? image.innerHTML : '') +
        '</div>',
    )
  }
  document.addEventListener('click', function (e) {
    var action = e.target.closest('[data-action]')
    if (action) {
      if (action.dataset.action === 'share') openShare()
      if (action.dataset.action === 'donate') openDonate()
    }
    var copy = e.target.closest('[data-copy-post]')
    if (copy) copyText(copy.dataset.copyPost, '已复制文章链接')
    if (e.target.closest('[data-share-copy]')) {
      copyText(document.body.dataset.postUrl || location.href, '已复制到剪贴板')
    }
    var shareTwitter = e.target.closest('[data-share-twitter]')
    if (shareTwitter) {
      var url = document.body.dataset.postUrl || location.href,
        text =
          '嘿，我发现了一片宝藏文章「' +
          (document.body.dataset.postTitle || document.title) +
          '」哩，快来看看吧！'
      window.open(
        'https://twitter.com/intent/tweet?url=' +
          encodeURIComponent(url) +
          '&text=' +
          encodeURIComponent(text),
      )
    }
  })
  $$('.main-nav').forEach(function (nav) {
    var light = $('.nav-light', nav)
    nav.addEventListener('mousemove', function (e) {
      var rect = nav.getBoundingClientRect(),
        x = e.clientX - rect.left,
        y = e.clientY - rect.top,
        r = Math.sqrt(rect.width * rect.width + rect.height * rect.height) / 2.5
      light.style.background =
        'radial-gradient(' +
        r +
        'px circle at ' +
        x +
        'px ' +
        y +
        'px, rgb(var(--color-accent) / .12) 0%, transparent 65%)'
    })
  })
  var lastY = 0,
    direction = 'down',
    ticking = false
  function updateScroll() {
    var y = window.scrollY || root.scrollTop
    direction = y < lastY ? 'up' : 'down'
    lastY = y
    var meta = $('.header-meta'),
      hasMeta = !!meta,
      metaShow = hasMeta && y >= 60,
      blur = $('.header-blur')
    if (blur)
      blur.style.opacity =
        y >= 120 ? '1' : y <= 60 ? '0' : String(Math.floor(((y - 60) / 60) * 100) / 100)
    var desktopNav = $('.site-header .main-nav')
    if (desktopNav) {
      desktopNav.style.opacity = metaShow ? '0' : '1'
      desktopNav.classList.toggle('pill', y < 60 || !hasMeta)
    }
    if (meta) meta.classList.toggle('show', metaShow)
    var mobile = matchMedia('(max-width: 767px)').matches,
      mobileLogo = $('.mobile-logo')
    if (mobileLogo) mobileLogo.style.display = mobile && !metaShow ? 'block' : 'none'
    var accessible = $('.accessible-nav')
    if (accessible)
      accessible.classList.toggle('show', hasMeta && y >= 400 && direction === 'up' && !mobile)
    var back = $('.back-top')
    if (back) back.classList.toggle('show', y > 100)
    var article = $('#markdown-wrapper')
    if (article) {
      var full = article.offsetHeight + article.offsetTop - window.innerHeight
      var percent = y > full ? 100 : Math.max(0, Math.floor((y / full) * 100))
      var reading = $('.reading-progress span')
      if (reading) reading.textContent = percent
      var headings = $$('h1,h2,h3,h4,h5,h6', article),
        active = ''
      for (var i = 0; i < headings.length; i++) {
        var top = headings[i].getBoundingClientRect().top,
          next = headings[i + 1]
        var nextTop = next ? next.getBoundingClientRect().top : 10000
        if (top <= 80 && nextTop > 80) {
          active = headings[i].id
          break
        }
      }
      $$('.toc li').forEach(function (li) {
        var isActive = li.dataset.target === active
        li.classList.toggle('active', isActive)
        if (isActive) {
          var container = li.parentElement,
            topPos = li.offsetTop - container.scrollTop,
            bottom = topPos + li.clientHeight
          if (topPos < 0 || bottom > container.clientHeight)
            container.scrollTop =
              direction === 'up'
                ? li.offsetTop - container.clientHeight + li.clientHeight
                : li.offsetTop
        }
      })
    }
    ticking = false
  }
  window.addEventListener(
    'scroll',
    function () {
      if (!ticking) {
        ticking = true
        requestAnimationFrame(updateScroll)
      }
    },
    { passive: true },
  )
  window.addEventListener('resize', updateScroll)
  updateScroll()
  var back = $('.back-top')
  if (back)
    back.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    })
  function animateNumber(el, to, decimals) {
    var from = Number(el.dataset.value || 0),
      start = performance.now(),
      duration = 1000
    function frame(now) {
      var p = Math.min(1, (now - start) / duration),
        value = from + (to - from) * p
      el.textContent = value.toFixed(decimals)
      if (p < 1) requestAnimationFrame(frame)
      else el.dataset.value = String(to)
    }
    requestAnimationFrame(frame)
  }
  function updateTimeProgress() {
    var box = $('.time-progress')
    if (!box) return
    var now = new Date(),
      year = now.getFullYear(),
      startYear = new Date(year, 0, 1),
      startDay = new Date(year, now.getMonth(), now.getDate())
    var day = Math.floor((now - startYear) / 86400000),
      days = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 366 : 365
    animateNumber($('[data-year-day]', box), day, 0)
    animateNumber($('[data-year-percent]', box), (day / days) * 100, 5)
    animateNumber($('[data-day-percent]', box), ((now - startDay) / 86400000) * 100, 5)
    var label = $('[data-current-year]', box)
    if (label) label.textContent = year
  }
  updateTimeProgress()
  if ($('.time-progress')) setInterval(updateTimeProgress, 1000)
  var flashlight = $('.flashlight')
  if (flashlight && matchMedia('(hover: hover)').matches) {
    function light(e) {
      flashlight.style.backgroundImage =
        'radial-gradient(circle 16vmax at ' +
        e.clientX +
        'px ' +
        e.clientY +
        'px, rgba(0,0,0,0) 0%, rgba(0,0,0,.5) 80%, rgba(0,0,0,.8) 100%)'
    }
    document.addEventListener('mousemove', light)
    light({ clientX: 0, clientY: 0 })
  }
})()
