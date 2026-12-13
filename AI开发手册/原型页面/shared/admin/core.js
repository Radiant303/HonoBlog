const BlogAdmin = (function () {
  var $ = function (s, c) {
      return (c || document).querySelector(s)
    },
    $$ = function (s, c) {
      return Array.from((c || document).querySelectorAll(s))
    }
  var root = document.documentElement
  function getTheme() {
    try {
      return localStorage.getItem('blog-theme') || 'system'
    } catch (e) {
      return 'system'
    }
  }
  function applyTheme(value) {
    var dark =
      value === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches : value === 'dark'
    root.setAttribute('data-theme', dark ? 'dark' : 'light')
    root.style.setProperty('--color-accent', dark ? '14 114 188' : '62 164 236')
    root.style.setProperty('--color-bg-root', dark ? '30 30 30' : '255 255 255')
    $$('.theme-thumb').forEach(function (el) {
      el.style.transform = 'translateX(' + ({ light: 4, system: 36, dark: 68 }[value] || 36) + 'px)'
    })
    $$('[data-quick-theme]').forEach(function (button) {
      button.innerHTML = '<i class="iconfont ' + (dark ? 'icon-sun' : 'icon-moon') + '"></i>'
      button.setAttribute('aria-label', dark ? '切换到浅色主题' : '切换到深色主题')
    })
  }
  applyTheme(getTheme())
  $$('[data-theme-value]').forEach(function (button) {
    button.addEventListener('click', function () {
      try {
        localStorage.setItem('blog-theme', button.dataset.themeValue)
      } catch (e) {}
      applyTheme(button.dataset.themeValue)
    })
  })
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () {
    if (getTheme() === 'system') applyTheme('system')
  })
  function toast(message, type) {
    var stack = $('.admin-toasts')
    if (!stack) return
    var item = document.createElement('div')
    item.className = 'admin-toast'
    var icon = document.createElement('i')
    icon.className = 'iconfont ' + (type === 'error' ? 'icon-error' : 'icon-check')
    var text = document.createElement('span')
    text.textContent = message
    var close = document.createElement('button')
    close.className = 'iconfont icon-close'
    close.setAttribute('aria-label', '关闭提示')
    item.append(icon, text, close)
    stack.appendChild(item)
    var timer = setTimeout(remove, 3000)
    function remove() {
      clearTimeout(timer)
      item.remove()
    }
    close.addEventListener('click', remove)
  }
  window.adminToast = toast
  var modal = $('.admin-modal-root'),
    modalContent = $('.admin-modal-content'),
    lastFocus = null
  function openModal(html, wide) {
    if (!modal) return
    lastFocus = document.activeElement
    modalContent.innerHTML = html
    modalContent.classList.toggle('modal-wide', !!wide)
    modal.classList.add('open')
    modal.setAttribute('aria-hidden', 'false')
    document.body.style.overflow = 'hidden'
    var first = $('input,textarea,select', modalContent) || $('button', modalContent)
    if (first)
      setTimeout(function () {
        first.focus()
      }, 30)
  }
  function closeModal() {
    if (!modal) return
    modal.classList.remove('open')
    modal.setAttribute('aria-hidden', 'true')
    modalContent.innerHTML = ''
    document.body.style.overflow = ''
    if (lastFocus) lastFocus.focus()
  }
  window.adminOpenModal = openModal
  window.adminCloseModal = closeModal
  const api = { $, $$, toast, openModal, closeModal, modalContent }
  if ($('#admin-login-form')) return api
  try {
    root.classList.toggle(
      'admin-sidebar-collapsed',
      localStorage.getItem('blog-admin-sidebar') === 'collapsed',
    )
  } catch (e) {}
  $$('[data-quick-theme]').forEach(function (button) {
    button.addEventListener('click', function () {
      var value = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'
      try {
        localStorage.setItem('blog-theme', value)
      } catch (e) {}
      applyTheme(value)
    })
  })
  var sidebar = $('.admin-sidebar'),
    sidebarOverlay = $('.admin-sidebar-overlay'),
    menu = $('.admin-menu-trigger')
  function syncSidebarState() {
    if (!menu) return
    var mobile = matchMedia('(max-width:1023px)').matches
    var open = mobile
      ? sidebar.classList.contains('open')
      : !root.classList.contains('admin-sidebar-collapsed')
    menu.setAttribute('aria-expanded', String(open))
    menu.setAttribute(
      'aria-label',
      mobile ? (open ? '关闭后台导航' : '打开后台导航') : open ? '收起后台导航' : '展开后台导航',
    )
  }
  function closeSidebar() {
    if (sidebar) sidebar.classList.remove('open')
    if (sidebarOverlay) sidebarOverlay.classList.remove('show')
    syncSidebarState()
  }
  if (menu)
    menu.addEventListener('click', function () {
      if (matchMedia('(max-width:1023px)').matches) {
        var open = sidebar.classList.toggle('open')
        sidebarOverlay.classList.toggle('show', open)
      } else {
        var collapsed = root.classList.toggle('admin-sidebar-collapsed')
        try {
          localStorage.setItem('blog-admin-sidebar', collapsed ? 'collapsed' : 'expanded')
        } catch (e) {}
      }
      syncSidebarState()
    })
  if (sidebarOverlay) sidebarOverlay.addEventListener('click', closeSidebar)
  matchMedia('(max-width:1023px)').addEventListener('change', closeSidebar)
  syncSidebarState()
  var tooltip = document.createElement('div')
  tooltip.id = 'admin-nav-tooltip'
  tooltip.className = 'admin-tooltip'
  tooltip.setAttribute('role', 'tooltip')
  tooltip.setAttribute('aria-hidden', 'true')
  document.body.appendChild(tooltip)
  var tooltipOwner = null
  function hideNavTooltip() {
    if (tooltipOwner) tooltipOwner.removeAttribute('aria-describedby')
    tooltipOwner = null
    tooltip.classList.remove('show')
    tooltip.setAttribute('aria-hidden', 'true')
  }
  function showNavTooltip(link) {
    if (
      !root.classList.contains('admin-sidebar-collapsed') ||
      matchMedia('(max-width:1023px)').matches
    )
      return
    var labelNode = $('span', link),
      label = labelNode
        ? labelNode.textContent.trim()
        : link.getAttribute('aria-label') || link.textContent.trim()
    if (!label) return
    tooltip.replaceChildren()
    var text = document.createElement('span')
    text.textContent = label
    tooltip.append(text)
    var count = $('.nav-count', link)
    if (count) {
      var badge = document.createElement('span')
      badge.className = 'tooltip-count'
      badge.textContent = count.textContent.trim()
      tooltip.appendChild(badge)
    }
    var rect = link.getBoundingClientRect()
    tooltip.style.left = rect.right + 10 + 'px'
    tooltip.style.top = rect.top + rect.height / 2 + 'px'
    tooltipOwner = link
    link.setAttribute('aria-describedby', tooltip.id)
    tooltip.setAttribute('aria-hidden', 'false')
    tooltip.classList.add('show')
  }
  $$('.admin-nav a').forEach(function (a) {
    var label = $('span', a) ? $('span', a).textContent.trim() : a.textContent.trim(),
      count = $('.nav-count', a)
    a.setAttribute('aria-label', label + (count ? '，' + count.textContent.trim() + ' 条' : ''))
    a.removeAttribute('title')
  })
  $$('.admin-nav a,.back-blog').forEach(function (link) {
    var label = $('span', link)
    if (label && !link.getAttribute('aria-label'))
      link.setAttribute('aria-label', label.textContent.trim())
    link.removeAttribute('title')
    link.addEventListener('mouseenter', function () {
      showNavTooltip(link)
    })
    link.addEventListener('mouseleave', hideNavTooltip)
    link.addEventListener('focus', function () {
      showNavTooltip(link)
    })
    link.addEventListener('blur', hideNavTooltip)
    link.addEventListener('click', hideNavTooltip)
  })
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') hideNavTooltip()
  })
  window.addEventListener('resize', hideNavTooltip)
  document.addEventListener('scroll', hideNavTooltip, true)
  if (menu) menu.addEventListener('click', hideNavTooltip)
  var currentPath = decodeURIComponent(location.pathname)
  $$('.admin-topnav a').forEach(function (a) {
    var href = a.getAttribute('href')
    if (href.indexOf('http') === 0) return
    var path = decodeURIComponent(new URL(href, location.href).pathname)
    if (path === currentPath || (currentPath.includes('文章编辑') && path.includes('文章管理')))
      a.classList.add('active')
  })
  if (modal) {
    $('.admin-modal-overlay').addEventListener('click', closeModal)
    $$('.admin-modal-close').forEach(function (b) {
      b.addEventListener('click', closeModal)
    })
  }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      closeModal()
      closeSidebar()
    }
    if (e.key.toLowerCase() === 'b' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      if (menu) menu.click()
    }
    if (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      openQuickSearch()
    }
  })
  function openQuickSearch() {
    openModal(
      '<div class="admin-modal-head"><h2>快速前往</h2><button class="icon-button" data-close><i class="iconfont icon-close"></i></button></div><div class="admin-modal-body"><input class="form-control" id="admin-quick-input" placeholder="搜索页面或功能…" autocomplete="off"><div class="quick-search-results" style="margin-top:12px;display:grid;gap:6px">' +
        $$('.admin-nav a')
          .map(function (a) {
            return (
              '<a class="quick-action" href="' +
              a.getAttribute('href') +
              '" data-search="' +
              a.textContent.toLowerCase() +
              '"><i class="iconfont icon-arrow-right"></i><span>' +
              a.textContent.trim() +
              '</span></a>'
            )
          })
          .join('') +
        '</div></div>',
    )
    var input = $('#admin-quick-input')
    input.addEventListener('input', function () {
      var q = input.value.toLowerCase()
      $$('.quick-search-results a').forEach(function (a) {
        a.style.display = a.dataset.search.includes(q) ? 'flex' : 'none'
      })
    })
    $('[data-close]').addEventListener('click', closeModal)
  }
  $$('.admin-search-trigger').forEach(function (b) {
    b.addEventListener('click', openQuickSearch)
  })
  window.adminConfirm = function (options) {
    openModal(
      '<div class="admin-modal-body"><div class="confirm-icon"><i class="iconfont icon-alert"></i></div><h2 style="font-size:16px;font-weight:500;margin-bottom:8px">' +
        options.title +
        '</h2><p class="confirm-text">' +
        options.message +
        '</p></div><div class="admin-modal-footer"><button class="btn" data-cancel>取消</button><button class="btn btn-danger" data-confirm>' +
        (options.confirmText || '确认删除') +
        '</button></div>',
    )
    $('[data-cancel]').addEventListener('click', closeModal)
    $('[data-confirm]').addEventListener('click', function () {
      closeModal()
      if (options.onConfirm) options.onConfirm()
    })
  }
  document.addEventListener('submit', function (e) {
    var form = e.target.closest('[data-demo-submit]')
    if (!form) return
    e.preventDefault()
    var message = form.dataset.demoSubmit || '已保存（原型演示）'
    if (form.closest('.admin-modal-content')) closeModal()
    toast(message)
  })
  return api
})()
