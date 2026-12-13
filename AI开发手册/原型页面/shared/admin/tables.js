function initAdminTable(setupActions) {
  const { $, $$, toast } = BlogAdmin
  const isComment = document.body.classList.contains('comment-page')
  var timePopoverCloseTimers = new WeakMap()
  function closePopovers() {
    $$('.popover-menu.open').forEach(function (menu) {
      if (
        menu.classList.contains('time-range-menu') &&
        !matchMedia('(prefers-reduced-motion: reduce)').matches
      ) {
        menu.classList.remove('open')
        menu.classList.add('closing')
        var timer = setTimeout(function () {
          menu.classList.remove('closing')
          timePopoverCloseTimers.delete(menu)
        }, 100)
        timePopoverCloseTimers.set(menu, timer)
      } else menu.classList.remove('open', 'closing')
    })
    $$(
      '[data-row-menu],[data-view-options],[data-select-trigger],[data-time-range-trigger]',
    ).forEach(function (button) {
      button.setAttribute('aria-expanded', 'false')
    })
  }
  function openPopover(button, menu) {
    closePopovers()
    var pendingClose = timePopoverCloseTimers.get(menu)
    if (pendingClose) {
      clearTimeout(pendingClose)
      timePopoverCloseTimers.delete(menu)
    }
    menu.classList.remove('closing')
    menu.classList.add('open')
    button.setAttribute('aria-expanded', 'true')
    var rect = button.getBoundingClientRect()
    if (button.hasAttribute('data-select-trigger') && !menu.classList.contains('faceted-menu'))
      menu.style.width = button.closest('.form-group') ? '' : Math.max(rect.width, 144) + 'px'
    else menu.style.width = ''
    var width = menu.offsetWidth,
      height = menu.offsetHeight
    var desired = button.hasAttribute('data-time-range-trigger')
      ? rect.left
      : button.hasAttribute('data-select-trigger')
        ? button.closest('.form-group') || menu.classList.contains('faceted-menu')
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
    top = Math.max(8, Math.min(top, window.innerHeight - height - 8))
    menu.style.left = left + 'px'
    menu.style.top = top + 'px'
    menu.style.setProperty('--popover-shift', below ? '-8px' : '8px')
    menu.style.transformOrigin =
      Math.max(0, Math.min(width, rect.left + rect.width / 2 - left)) +
      'px ' +
      (below ? '0' : '100%')
  }
  function enhanceSelect(select) {
    if (select.style.display === 'none') return
    var faceted = select.hasAttribute('data-status-filter')
    var wrap = document.createElement('div')
    wrap.className = 'admin-select'
    var button = document.createElement('button')
    button.type = 'button'
    button.className = 'form-select admin-select-trigger'
    button.setAttribute('data-select-trigger', '')
    button.setAttribute('aria-haspopup', 'listbox')
    button.setAttribute('aria-expanded', 'false')
    var label = select.getAttribute('aria-label') || '请选择'
    button.setAttribute('aria-label', label)
    if (faceted) {
      button.classList.add('filter-faceted')
      button.insertAdjacentHTML(
        'beforeend',
        '<svg class="select-plus" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 8v8M8 12h8"/></svg>',
      )
    }
    var current = document.createElement('span')
    current.className = 'select-current'
    button.appendChild(current)
    var selectedBadge = null
    if (faceted) {
      var filterSep = document.createElement('span')
      filterSep.className = 'filter-separator'
      button.appendChild(filterSep)
      selectedBadge = document.createElement('span')
      selectedBadge.className = 'filter-selected-badge'
      button.appendChild(selectedBadge)
    }
    if (!faceted)
      button.insertAdjacentHTML(
        'beforeend',
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M7 9l5-5 5 5M7 15l5 5 5-5"/></svg>',
      )
    var menu = document.createElement('div')
    menu.className = 'popover-menu admin-select-menu'
    menu.setAttribute('role', 'listbox')
    menu.setAttribute('aria-label', label)
    var searchInput = null,
      clearFilters = null,
      emptyState = null,
      optionGroup = menu,
      clearGroup = null,
      filterDivider = null
    if (faceted) {
      menu.classList.add('faceted-menu')
      var searchWrap = document.createElement('div')
      searchWrap.className = 'faceted-search'
      searchWrap.innerHTML =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M16 16l4 4"/></svg>'
      searchInput = document.createElement('input')
      searchInput.type = 'text'
      searchInput.placeholder = '状态'
      searchInput.setAttribute('aria-label', '搜索状态')
      searchInput.autocomplete = 'off'
      searchWrap.appendChild(searchInput)
      menu.appendChild(searchWrap)
      var list = document.createElement('div')
      list.className = 'faceted-list'
      menu.appendChild(list)
      emptyState = document.createElement('div')
      emptyState.className = 'faceted-empty'
      emptyState.textContent = '无匹配状态'
      list.appendChild(emptyState)
      optionGroup = document.createElement('div')
      optionGroup.className = 'faceted-group'
      optionGroup.setAttribute('role', 'group')
      list.appendChild(optionGroup)
    }
    function sync() {
      var selected = select.selectedOptions[0],
        active = select.value !== 'all'
      current.textContent = faceted ? '状态' : selected ? selected.textContent : ''
      if (selectedBadge) {
        selectedBadge.textContent = active && selected ? selected.textContent : ''
        selectedBadge.classList.toggle('show', active)
        var filterSep = button.querySelector('.filter-separator')
        if (filterSep) filterSep.classList.toggle('show', active)
      }
      $$('.select-option', menu).forEach(function (item) {
        item.setAttribute('aria-selected', String(item.dataset.value === select.value))
      })
      if (clearGroup) clearGroup.classList.toggle('show', active)
      if (filterDivider) filterDivider.classList.toggle('show', active)
    }
    Array.from(select.options).forEach(function (option) {
      if (faceted && option.value === 'all') return
      var item = document.createElement('button')
      item.type = 'button'
      item.className = 'select-option' + (faceted ? ' faceted-option' : '')
      item.dataset.value = option.value
      item.setAttribute('role', 'option')
      if (faceted)
        item.insertAdjacentHTML(
          'beforeend',
          '<span class="filter-radio" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 12l4 4L19 6"/></svg></span>',
        )
      item.appendChild(document.createTextNode(option.textContent))
      item.insertAdjacentHTML(
        'beforeend',
        '<svg class="select-option-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 12l4 4L19 6"/></svg>',
      )
      item.addEventListener('click', function () {
        select.value = faceted && select.value === option.value ? 'all' : option.value
        select.dispatchEvent(new Event('change', { bubbles: true }))
        if (faceted) searchInput.focus({ preventScroll: true })
        else closePopovers()
      })
      optionGroup.appendChild(item)
    })
    if (faceted) {
      filterDivider = document.createElement('div')
      filterDivider.className = 'faceted-separator'
      filterDivider.setAttribute('aria-hidden', 'true')
      list.appendChild(filterDivider)
      clearGroup = document.createElement('div')
      clearGroup.className = 'faceted-clear-group'
      list.appendChild(clearGroup)
      clearFilters = document.createElement('button')
      clearFilters.type = 'button'
      clearFilters.className = 'faceted-clear'
      clearFilters.textContent = '清除筛选器'
      clearGroup.appendChild(clearFilters)
      function visibleOptions() {
        return $$('.faceted-option', optionGroup).filter(function (item) {
          return item.style.display !== 'none'
        })
      }
      function highlightOption(target, ensureVisible) {
        $$('.faceted-option', optionGroup).forEach(function (item) {
          item.classList.toggle('is-active', item === target)
        })
        if (target && ensureVisible) target.scrollIntoView({ block: 'nearest' })
      }
      function filterOptions() {
        var query = searchInput.value.trim().toLowerCase(),
          visible = 0
        $$('.faceted-option', optionGroup).forEach(function (item) {
          var matches = item.textContent.toLowerCase().includes(query)
          item.style.display = matches ? 'flex' : 'none'
          if (matches) visible++
        })
        optionGroup.style.display = visible ? 'block' : 'none'
        emptyState.classList.toggle('show', visible === 0)
        highlightOption(visibleOptions()[0])
      }
      clearFilters.addEventListener('click', function () {
        select.value = 'all'
        select.dispatchEvent(new Event('change', { bubbles: true }))
        highlightOption(visibleOptions()[0])
        searchInput.focus({ preventScroll: true })
      })
      searchInput.addEventListener('input', filterOptions)
      searchInput.addEventListener('keydown', function (e) {
        var options = visibleOptions(),
          currentIndex = options.indexOf($('.faceted-option.is-active', optionGroup))
        if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && options.length) {
          e.preventDefault()
          var next =
            e.key === 'ArrowDown'
              ? (currentIndex + 1) % options.length
              : (currentIndex - 1 + options.length) % options.length
          highlightOption(options[next], true)
        } else if (e.key === 'Enter' && currentIndex >= 0) {
          e.preventDefault()
          options[currentIndex].click()
        } else if (e.key === 'Escape') {
          e.preventDefault()
          closePopovers()
          button.focus()
        }
      })
      $$('.faceted-option', optionGroup).forEach(function (item) {
        item.addEventListener('mouseenter', function () {
          highlightOption(item)
        })
        item.addEventListener('focus', function () {
          highlightOption(item)
        })
      })
      button.addEventListener('click', function () {
        searchInput.value = ''
        filterOptions()
        setTimeout(function () {
          if (menu.classList.contains('open')) searchInput.focus({ preventScroll: true })
        }, 0)
      })
    }
    select.classList.add('admin-select-native')
    select.parentNode.insertBefore(wrap, select)
    wrap.append(button, menu, select)
    select.addEventListener('change', sync)
    sync()
    button.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        button.click()
        var target = searchInput || $('[aria-selected=true]', menu) || $('.select-option', menu)
        if (target) target.focus()
      }
    })
  }
  $$('select.form-select,[data-page-size]').forEach(enhanceSelect)
  function fallbackClipboardText(text) {
    var textArea = document.createElement('textarea')
    textArea.value = text
    textArea.style.position = 'fixed'
    textArea.style.left = '-999999px'
    textArea.style.top = '-999999px'
    textArea.style.opacity = '0'
    textArea.setAttribute('readonly', '')
    document.body.appendChild(textArea)
    try {
      textArea.focus()
      textArea.select()
      textArea.setSelectionRange(0, text.length)
      var range = document.createRange()
      range.selectNodeContents(textArea)
      var selection = window.getSelection()
      if (selection) {
        selection.removeAllRanges()
        selection.addRange(range)
      }
      var successful = document.execCommand('copy')
      textArea.remove()
      var selectionAfter = window.getSelection()
      if (selectionAfter) selectionAfter.removeAllRanges()
      return successful
    } catch (e) {
      textArea.remove()
      return false
    }
  }
  function writeClipboardText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText)
      return navigator.clipboard
        .writeText(text)
        .then(function () {
          return true
        })
        .catch(function () {
          return fallbackClipboardText(text)
        })
    return Promise.resolve(fallbackClipboardText(text))
  }
  setupActions({ closePopovers, writeClipboardText })
  function setupTimeRange(scope) {
    var trigger = $('[data-time-range-trigger]', scope)
    if (!trigger) return
    var startInput = $('[data-time-start]', scope),
      endInput = $('[data-time-end]', scope),
      error = $('[data-time-error]', scope),
      committed = { start: '', end: '' }
    var desktop = $('[data-time-range-label="desktop"]', trigger),
      mobile = $('[data-time-range-label="mobile"]', trigger)
    function pad(value) {
      return String(value).padStart(2, '0')
    }
    function toInputValue(date) {
      return (
        date.getFullYear() +
        '-' +
        pad(date.getMonth() + 1) +
        '-' +
        pad(date.getDate()) +
        'T' +
        pad(date.getHours()) +
        ':' +
        pad(date.getMinutes()) +
        ':' +
        pad(date.getSeconds())
      )
    }
    function displayValue(value) {
      return value ? value.replace('T', ' ') + (value.length === 16 ? ':00' : '') : '-'
    }
    function sync() {
      var start = displayValue(committed.start),
        end = displayValue(committed.end),
        empty = !committed.start && !committed.end
      var text = empty ? '时间范围' : start + ' ~ ' + end
      var sameDay = committed.start && committed.end && start.slice(0, 10) === end.slice(0, 10)
      desktop.textContent = text
      mobile.textContent = sameDay ? start.slice(5).replace('-', '/') + '–' + end.slice(11) : text
      trigger.classList.toggle('is-empty', empty)
      trigger.setAttribute('aria-label', text)
    }
    function dismiss() {
      closePopovers()
      trigger.focus({ preventScroll: true })
    }
    function apply() {
      var start = startInput.value,
        end = endInput.value
      if (start && end && new Date(start) > new Date(end)) {
        error.textContent = '起始时间不能晚于结束时间'
        return
      }
      committed = { start: start, end: end }
      error.textContent = ''
      sync()
      dismiss()
    }
    trigger.addEventListener('click', function () {
      if (trigger.getAttribute('aria-expanded') === 'true') return
      startInput.value = committed.start
      endInput.value = committed.end
      error.textContent = ''
    })
    trigger.parentElement.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || trigger.getAttribute('aria-expanded') !== 'true') return
      e.preventDefault()
      e.stopPropagation()
      dismiss()
    })
    $('[data-time-apply]', scope).addEventListener('click', apply)
    ;[startInput, endInput].forEach(function (input) {
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault()
          apply()
        }
      })
    })
    $$('[data-time-preset]', scope).forEach(function (button) {
      button.addEventListener('click', function () {
        var kind = button.dataset.timePreset,
          start = new Date(),
          end = new Date()
        start.setHours(0, 0, 0, 0)
        end.setHours(23, 59, 59, 999)
        if (kind === '7d') start.setDate(start.getDate() - 6)
        if (kind === '30d') start.setDate(start.getDate() - 29)
        if (kind === 'week') {
          var day = (start.getDay() + 6) % 7
          start.setDate(start.getDate() - day)
          end.setDate(start.getDate() + 6)
        }
        if (kind === 'month') {
          start.setDate(1)
          end = new Date(start.getFullYear(), start.getMonth() + 1, 0)
          end.setHours(23, 59, 59, 999)
        }
        startInput.value = toInputValue(start)
        endInput.value = toInputValue(end)
        apply()
      })
    })
    scope.getTimeRange = function () {
      return { start: committed.start, end: committed.end }
    }
    scope.resetTimeRange = function () {
      committed = { start: '', end: '' }
      startInput.value = ''
      endInput.value = ''
      error.textContent = ''
      sync()
    }
    sync()
  }
  $$('[data-table-scope]').forEach(setupTimeRange)
  function togglePopoverTrigger(button) {
    var menu = $('.popover-menu', button.parentElement)
    if (!menu) return
    var shouldOpen = !menu.classList.contains('open')
    if (shouldOpen) openPopover(button, menu)
    else closePopovers()
  }
  $$('[data-row-menu],[data-view-options],[data-select-trigger],[data-time-range-trigger]').forEach(
    function (button) {
      button.addEventListener('click', function () {
        togglePopoverTrigger(button)
      })
    },
  )
  document.addEventListener('click', function (e) {
    if (
      !e.target.closest(
        '.popover-menu,[data-row-menu],[data-view-options],[data-select-trigger],[data-time-range-trigger]',
      )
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
  var actionTooltip = null,
    actionTooltipOwner = null
  function hideActionTooltip() {
    if (actionTooltip) {
      actionTooltip.classList.remove('show')
      actionTooltip.setAttribute('aria-hidden', 'true')
    }
    if (actionTooltipOwner) {
      actionTooltipOwner.removeAttribute('aria-describedby')
      actionTooltipOwner = null
    }
  }
  function showActionTooltip(button) {
    if (matchMedia('(hover:none)').matches) return
    hideActionTooltip()
    if (!actionTooltip) {
      actionTooltip = document.createElement('div')
      actionTooltip.id = isComment ? 'comment-action-tooltip' : 'article-action-tooltip'
      actionTooltip.className = 'action-tooltip'
      actionTooltip.setAttribute('role', 'tooltip')
      actionTooltip.setAttribute('aria-hidden', 'true')
      document.body.appendChild(actionTooltip)
    }
    actionTooltipOwner = button
    actionTooltip.textContent = button.dataset.tooltip
    actionTooltip.classList.remove('below')
    actionTooltip.style.left = '0px'
    actionTooltip.style.top = '0px'
    var width = actionTooltip.offsetWidth,
      height = actionTooltip.offsetHeight,
      rect = button.getBoundingClientRect(),
      left = Math.max(8, Math.min(rect.left + rect.width / 2 - width / 2, innerWidth - width - 8)),
      top = rect.top - height - 4,
      below = top < 8
    if (below) top = rect.bottom + 4
    actionTooltip.style.left = left + 'px'
    actionTooltip.style.top = top + 'px'
    actionTooltip.style.setProperty(
      '--arrow-left',
      Math.max(5, Math.min(rect.left + rect.width / 2 - left, width - 5)) + 'px',
    )
    actionTooltip.classList.toggle('below', below)
    actionTooltip.classList.add('show')
    actionTooltip.setAttribute('aria-hidden', 'false')
    button.setAttribute('aria-describedby', actionTooltip.id)
  }
  if (isComment) {
    $$('.comment-page [data-tooltip]').forEach(function (button) {
      button.addEventListener('mouseenter', function () {
        showActionTooltip(button)
      })
      button.addEventListener('focus', function () {
        showActionTooltip(button)
      })
      button.addEventListener('mouseleave', hideActionTooltip)
      button.addEventListener('blur', hideActionTooltip)
      button.addEventListener('click', hideActionTooltip)
    })
  } else {
    document.addEventListener('mouseover', function (e) {
      var button = e.target.closest('.table-actions [data-tooltip]')
      if (button) showActionTooltip(button)
    })
    document.addEventListener('mouseout', function (e) {
      var button = e.target.closest('.table-actions [data-tooltip]')
      if (button && !button.contains(e.relatedTarget)) hideActionTooltip()
    })
    document.addEventListener('focusin', function (e) {
      var button = e.target.closest('.table-actions [data-tooltip]')
      if (button) showActionTooltip(button)
    })
    document.addEventListener('focusout', function (e) {
      if (e.target.closest('.table-actions [data-tooltip]')) hideActionTooltip()
    })
    document.addEventListener('click', function (e) {
      if (e.target.closest('.table-actions [data-tooltip]')) hideActionTooltip()
    })
  }
  window.addEventListener('resize', hideActionTooltip)
  document.addEventListener('scroll', hideActionTooltip, true)
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') hideActionTooltip()
  })
  $$('[data-column-toggle]').forEach(function (input) {
    input.addEventListener('change', function () {
      var scope = input.closest('[data-table-scope]'),
        table = $('.admin-table', scope)
      if (!table) return
      var index = Number(input.dataset.columnToggle)
      $$('tr', table).forEach(function (row) {
        var cell = row.children[index]
        if (cell) cell.style.display = input.checked ? '' : 'none'
      })
    })
  })
  if (isComment) {
    $$('[data-delete]').forEach(function (button) {
      button.addEventListener('click', function () {
        closePopovers()
        var target = button.closest('tr,.content-card')
        var name = button.dataset.delete || '该内容'
        adminConfirm({
          title: '删除“' + name + '”？',
          message: '删除后将无法在前台继续展示。此原型只演示界面状态，不会请求真实后端。',
          onConfirm: function () {
            if (target) target.remove()
            toast('已删除：' + name)
          },
        })
      })
    })
  } else {
    function deleteContent(button) {
      closePopovers()
      var target = button.closest('tr,.content-card'),
        scope = target ? target.closest('[data-table-scope]') : null,
        name = button.dataset.delete || '该内容'
      adminConfirm({
        title: '删除“' + name + '”？',
        message: '删除后将无法在前台继续展示。此原型只演示界面状态，不会请求真实后端。',
        onConfirm: function () {
          if (target) target.remove()
          if (scope) {
            if (scope.applyTableFilters) scope.applyTableFilters(false)
            var table = $('.admin-table', scope)
            if (table) updateTableSelection(scope, table)
          }
          toast('已删除：' + name)
        },
      })
    }
    $$('[data-delete]').forEach(function (button) {
      button.addEventListener('click', function () {
        deleteContent(button)
      })
    })
  }
  $$('[data-reset-filters]').forEach(function (button) {
    button.addEventListener('click', function () {
      var scope = button.closest('[data-table-scope]')
      $$('[data-table-search]', scope).forEach(function (input) {
        input.value = ''
      })
      $$('[data-status-filter],[data-category-filter]', scope).forEach(function (select) {
        select.value = 'all'
        select.dispatchEvent(new Event('change', { bubbles: true }))
      })
      if (scope.resetTimeRange) scope.resetTimeRange()
      closePopovers()
      if (scope.applyTableFilters) scope.applyTableFilters()
      toast('筛选条件已重置')
    })
  })
  function filterTable(scope) {
    var table = $('.admin-table', scope)
    if (!table) return
    var searchInputs = $$('[data-table-search]', scope),
      status = $('[data-status-filter]', scope),
      category = $('[data-category-filter]', scope),
      applied = { queries: [], status: 'all', category: 'all', range: { start: '', end: '' } }
    function capture() {
      applied.queries = searchInputs
        .map(function (input) {
          return { key: input.dataset.searchKey, query: input.value.trim().toLowerCase() }
        })
        .filter(function (item) {
          return item.query
        })
      applied.status = status ? status.value : 'all'
      applied.category = category ? category.value : 'all'
      applied.range = scope.getTimeRange ? scope.getTimeRange() : { start: '', end: '' }
    }
    function render() {
      var visible = 0
      $$('tbody tr', table).forEach(function (row) {
        if (row.classList.contains('empty-row')) return
        var detail = $('[data-comment-detail]', row),
          matches =
            (applied.status === 'all' || row.dataset.status === applied.status) &&
            (applied.category === 'all' || row.dataset.category === applied.category)
        var timeValue = row.dataset.time || (detail ? detail.dataset.time : ''),
          timestamp = timeValue ? new Date(timeValue.replace(' ', 'T')).getTime() : NaN,
          start = applied.range.start ? new Date(applied.range.start).getTime() : NaN,
          end = applied.range.end ? new Date(applied.range.end).getTime() : NaN
        if ((applied.range.start || applied.range.end) && !Number.isFinite(timestamp))
          matches = false
        if (applied.range.start && timestamp < start) matches = false
        if (applied.range.end && timestamp > end) matches = false
        applied.queries.forEach(function (item) {
          var key = item.key,
            text = ''
          if (key === 'content' && detail) text = detail.dataset.comment
          else if (key === 'content') {
            var source = $('script[data-article-content="' + row.dataset.slug + '"]')
            text = source ? source.textContent : ''
          } else if (detail) {
            var values = { author: detail.dataset.author, article: detail.dataset.article }
            text = values[key] || ''
          } else {
            var articleValues = { title: row.dataset.title, tags: row.dataset.tags }
            text = articleValues[key] || ''
          }
          matches = matches && text.toLowerCase().includes(item.query)
        })
        row.style.display = matches ? '' : 'none'
        if (matches) visible++
      })
      var emptyRow = $('.empty-row', table)
      if (emptyRow) emptyRow.style.display = visible ? 'none' : ''
      var count = $('[data-visible-count]', scope)
      if (count) count.textContent = visible
    }
    scope.applyTableFilters = function (useDraft) {
      if (useDraft !== false) capture()
      render()
    }
    var searchButton = $('[data-apply-filters]', scope)
    if (searchButton)
      searchButton.addEventListener('click', function () {
        scope.applyTableFilters()
      })
    searchInputs.forEach(function (input) {
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault()
          scope.applyTableFilters()
        }
      })
    })
    capture()
    render()
  }
  $$('[data-table-scope]').forEach(filterTable)
  $$('[data-filter-tabs]').forEach(function (tabs) {
    var scope = tabs.closest('[data-table-scope]') || document
    $$('.filter-tab', tabs).forEach(function (tab) {
      tab.addEventListener('click', function () {
        $$('.filter-tab', tabs).forEach(function (t) {
          t.classList.remove('active')
        })
        tab.classList.add('active')
        var select = $('[data-status-filter]', scope)
        if (select) {
          select.value = tab.dataset.value
          select.dispatchEvent(new Event('change'))
        }
      })
    })
  })
  function updateTableSelection(scope, table) {
    var all = $('[data-select-all]', table),
      boxes = $$('tbody input[type=checkbox]', table),
      checked = boxes.filter(function (box) {
        return box.checked
      })
    boxes.forEach(function (box) {
      var row = box.closest('tr')
      if (row) row.classList.toggle('selected', box.checked)
    })
    var bar = $('.bulk-bar', scope)
    if (bar) {
      bar.classList.toggle('show', checked.length > 0)
      bar.setAttribute('aria-hidden', String(checked.length === 0))
      var count = $('[data-selected-count]', bar)
      if (count) count.textContent = checked.length
    }
    all.checked = boxes.length > 0 && checked.length === boxes.length
    all.indeterminate = checked.length > 0 && checked.length < boxes.length
  }
  $$('[data-select-all]').forEach(function (all) {
    var table = all.closest('.admin-table'),
      scope = all.closest('[data-table-scope]') || document
    function update() {
      updateTableSelection(scope, table)
    }
    all.addEventListener('change', function () {
      $$('tbody input[type=checkbox]', table).forEach(function (box) {
        box.checked = all.checked
      })
      update()
    })
    $$('tbody input[type=checkbox]', table).forEach(function (box) {
      box.addEventListener('change', update)
    })
    update()
  })
  $$('[data-bulk-clear]').forEach(function (button) {
    button.addEventListener('click', function () {
      var scope = button.closest('[data-table-scope]'),
        all = $('[data-select-all]', scope)
      if (all) {
        all.checked = false
        all.dispatchEvent(new Event('change'))
      }
    })
  })
  $$('[data-bulk-delete]').forEach(function (button) {
    button.addEventListener('click', function () {
      var scope = button.closest('[data-table-scope]'),
        checked = $$('tbody input[type=checkbox]:checked', scope)
      if (!checked.length) return
      var comments = document.body.classList.contains('comment-page'),
        unit = comments ? '条' : '篇',
        noun = comments ? '评论' : '文章'
      adminConfirm({
        title: '批量删除 ' + checked.length + ' ' + unit + noun + '？',
        message: '删除后将无法在前台继续展示。',
        onConfirm: function () {
          checked.forEach(function (box) {
            var row = box.closest('tr')
            if (row) row.remove()
          })
          var all = $('[data-select-all]', scope),
            bar = button.closest('.bulk-bar')
          if (all) {
            all.checked = false
            all.indeterminate = false
          }
          if (bar) {
            bar.classList.remove('show')
            bar.setAttribute('aria-hidden', 'true')
          }
          toast('已删除所选内容')
        },
      })
    })
  })
}
