function initAdminForm(scope = document) {
  const { $, $$, toast } = BlogAdmin
  function closePopovers() {
    $$('.popover-menu.open', scope).forEach(function (menu) {
      menu.classList.remove('open')
    })
    $$('[data-row-menu],[data-view-options],[data-select-trigger]').forEach(function (button) {
      button.setAttribute('aria-expanded', 'false')
    })
  }
  function openPopover(button, menu) {
    closePopovers()
    menu.classList.add('open')
    button.setAttribute('aria-expanded', 'true')
    var rect = button.getBoundingClientRect()
    if (button.hasAttribute('data-select-trigger') && !menu.classList.contains('faceted-menu'))
      menu.style.width = button.closest('.form-group') ? '' : Math.max(rect.width, 144) + 'px'
    else menu.style.width = ''
    if (menu.classList.contains('category-select-menu'))
      menu.style.width = Math.max(rect.width, 240) + 'px'
    var width = menu.offsetWidth,
      height = menu.offsetHeight
    var desired = button.hasAttribute('data-select-trigger')
      ? button.closest('.form-group')
        ? rect.left
        : rect.left + (rect.width - width) / 2
      : rect.right - width
    var left = Math.max(8, Math.min(desired, window.innerWidth - width - 8))
    var top = rect.bottom + 4,
      below = true
    if (top + height > window.innerHeight - 8) {
      top = Math.max(8, rect.top - height - 4)
      below = false
    }
    menu.style.left = left + 'px'
    menu.style.top = top + 'px'
    menu.style.setProperty('--popover-shift', below ? '-8px' : '8px')
    menu.style.transformOrigin =
      Math.max(0, Math.min(width, rect.left + rect.width / 2 - left)) +
      'px ' +
      (below ? '0' : '100%')
    if (menu.classList.contains('category-select-menu')) {
      var categorySearch = $('.category-search input', menu)
      if (categorySearch) {
        categorySearch.value = ''
        categorySearch.dispatchEvent(new Event('input'))
        setTimeout(function () {
          categorySearch.focus()
        }, 0)
      }
    }
  }
  function enhanceSelect(select) {
    if (select.style.display === 'none') return
    var searchable = select.hasAttribute('data-searchable'),
      creatable = select.hasAttribute('data-creatable')
    var wrap = document.createElement('div')
    wrap.className = 'admin-select'
    var button = document.createElement('button')
    button.type = 'button'
    button.className = 'form-select admin-select-trigger'
    button.setAttribute('data-select-trigger', '')
    button.setAttribute('aria-haspopup', searchable ? 'dialog' : 'listbox')
    button.setAttribute('aria-expanded', 'false')
    var label = select.getAttribute('aria-label') || '请选择'
    button.setAttribute('aria-label', label)
    if (select.hasAttribute('data-status-filter')) {
      button.classList.add('filter-faceted')
      button.insertAdjacentHTML(
        'beforeend',
        '<svg class="select-plus" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/></svg>',
      )
    }
    var current = document.createElement('span')
    current.className = 'select-current'
    button.appendChild(current)
    button.insertAdjacentHTML(
      'beforeend',
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M7 9l5-5 5 5M7 15l5 5 5-5"/></svg>',
    )
    var menu = document.createElement('div')
    menu.className = 'popover-menu admin-select-menu' + (searchable ? ' category-select-menu' : '')
    menu.setAttribute('role', searchable ? 'dialog' : 'listbox')
    menu.setAttribute('aria-label', label)
    var list = menu,
      search = null,
      addButton = null
    if (searchable) {
      var searchWrap = document.createElement('div')
      searchWrap.className = 'category-search'
      searchWrap.innerHTML =
        '<i class="iconfont icon-search" aria-hidden="true"></i><input class="form-control" type="text" placeholder="搜索或新增分类…" aria-label="搜索分类" autocomplete="off">'
      menu.appendChild(searchWrap)
      list = document.createElement('div')
      list.className = 'select-options'
      list.setAttribute('role', 'listbox')
      list.setAttribute('aria-label', label)
      menu.appendChild(list)
      search = $('input', searchWrap)
      if (creatable) {
        addButton = document.createElement('button')
        addButton.type = 'button'
        addButton.className = 'category-add'
        addButton.hidden = true
        addButton.innerHTML =
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span></span>'
        menu.appendChild(addButton)
      }
    }
    function sync() {
      var selected = select.selectedOptions[0]
      current.textContent = selected ? selected.textContent : ''
      $$('.select-option', list).forEach(function (item) {
        item.setAttribute('aria-selected', String(item.dataset.value === select.value))
      })
    }
    function choose(value) {
      select.value = value
      select.dispatchEvent(new Event('change', { bubbles: true }))
      closePopovers()
      if (searchable) button.focus()
    }
    function createItem(option) {
      var item = document.createElement('button')
      item.type = 'button'
      item.className = 'select-option'
      item.dataset.value = option.value
      item.setAttribute('role', 'option')
      item.textContent = option.textContent
      item.insertAdjacentHTML(
        'beforeend',
        '<svg class="select-option-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 12l4 4L19 6"/></svg>',
      )
      item.addEventListener('click', function () {
        choose(option.value)
      })
      return item
    }
    function render() {
      var query = search ? search.value.trim().toLowerCase() : ''
      $$('.select-option,.category-empty', list).forEach(function (node) {
        node.remove()
      })
      var visible = 0
      Array.from(select.options).forEach(function (option) {
        if (query && option.textContent.toLowerCase().indexOf(query) === -1) return
        list.appendChild(createItem(option))
        visible++
      })
      if (search) {
        if (!visible) {
          var empty = document.createElement('div')
          empty.className = 'category-empty'
          empty.textContent = '没有匹配的分类'
          list.appendChild(empty)
        }
        if (addButton) {
          var name = search.value.trim().replace(/\s+/g, ' ')
          var exists =
            name &&
            Array.from(select.options).some(function (option) {
              return option.textContent.trim().toLowerCase() === name.toLowerCase()
            })
          addButton.hidden = !name || exists
          if (name && !exists) $('span', addButton).textContent = '新增分类「' + name + '」'
        }
      }
      sync()
    }
    function addCategory() {
      var name = search.value.trim().replace(/\s+/g, ' ')
      if (!name) return
      if (name.length > 20) {
        toast('分类名称不能超过 20 个字符', 'error')
        return
      }
      var existing = Array.from(select.options).filter(function (option) {
        return option.textContent.trim().toLowerCase() === name.toLowerCase()
      })[0]
      if (existing) {
        choose(existing.value)
        return
      }
      select.appendChild(new Option(name, name, true, true))
      select.value = name
      select.dispatchEvent(new Event('change', { bubbles: true }))
      closePopovers()
      button.focus()
      toast('已新增分类「' + name + '」')
    }
    if (search) {
      search.addEventListener('input', render)
      search.addEventListener('keydown', function (e) {
        e.stopPropagation()
        var options = $$('.select-option', list)
        if (e.key === 'Escape') {
          e.preventDefault()
          closePopovers()
          button.focus()
          return
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault()
          if (options[0]) options[0].focus()
          return
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault()
          if (options[options.length - 1]) options[options.length - 1].focus()
          return
        }
        if (e.key === 'Enter') {
          e.preventDefault()
          var query = search.value.trim().toLowerCase()
          if (!query) return
          var exact = options.filter(function (item) {
            return item.textContent.trim().toLowerCase() === query
          })[0]
          if (exact) {
            choose(exact.dataset.value)
          } else if (options.length) {
            choose(options[0].dataset.value)
          } else if (addButton && !addButton.hidden) {
            addCategory()
          }
          return
        }
      })
      menu.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          closePopovers()
          button.focus()
          return
        }
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
        var options = $$('.select-option', list)
        if (!options.length) return
        e.preventDefault()
        var index = options.indexOf(document.activeElement),
          delta = e.key === 'ArrowDown' ? 1 : -1
        if (index === -1) index = delta === 1 ? -1 : options.length
        var next = Math.max(0, Math.min(options.length - 1, index + delta))
        options[next].focus()
      })
      if (addButton) addButton.addEventListener('click', addCategory)
    }
    render()
    select.classList.add('admin-select-native')
    select.parentNode.insertBefore(wrap, select)
    wrap.append(button, menu, select)
    select.addEventListener('change', sync)
    sync()
    button.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        button.click()
        if (search) search.focus()
        else {
          var selected = $('[aria-selected=true]', menu)
          if (selected) selected.focus()
        }
      }
    })
  }
  $$('select.form-select,[data-page-size]', scope).forEach(enhanceSelect)
  $$('[data-row-menu],[data-view-options],[data-select-trigger]').forEach(function (button) {
    button.addEventListener('click', function () {
      var menu = $('.popover-menu', button.parentElement)
      if (!menu) return
      var shouldOpen = !menu.classList.contains('open')
      if (shouldOpen) openPopover(button, menu)
      else closePopovers()
    })
  })
  document.addEventListener('click', function (e) {
    if (
      !e.target.closest('.popover-menu,[data-row-menu],[data-view-options],[data-select-trigger]')
    )
      closePopovers()
  })
  window.addEventListener('resize', closePopovers)
  $$('.table-wrap').forEach(function (wrap) {
    wrap.addEventListener('scroll', closePopovers)
  })
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closePopovers()
  })
  return { closePopovers }
}
