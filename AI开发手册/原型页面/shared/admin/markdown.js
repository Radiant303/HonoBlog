;(function () {
  const { $$ } = BlogAdmin
  function escapeHtml(value) {
    return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  }
  function markdown(value) {
    var text = escapeHtml(value)
    var lines = text.split(/\r?\n/),
      html = '',
      inList = false,
      inCode = false,
      codeLines = [],
      codeLang = ''
    lines.forEach(function (line) {
      if (line.startsWith('\`\`\`')) {
        if (inCode) {
          html +=
            '<div class="code-block"><span class="lang-tag">' +
            (codeLang || 'text') +
            '</span><pre><code>' +
            codeLines.join('\n') +
            '</code></pre></div>'
          inCode = false
          codeLines = []
          codeLang = ''
        } else {
          if (inList) {
            html += '</ul>'
            inList = false
          }
          inCode = true
          codeLang = line.slice(3).trim()
        }
        return
      }
      if (inCode) {
        codeLines.push(line)
        return
      }
      if (/^[-*] /.test(line)) {
        if (!inList) {
          html += '<ul>'
          inList = true
        }
        html += '<li>' + inline(line.slice(2)) + '</li>'
        return
      }
      if (inList) {
        html += '</ul>'
        inList = false
      }
      if (/^### /.test(line)) html += '<h3>' + inline(line.slice(4)) + '</h3>'
      else if (/^## /.test(line)) html += '<h2>' + inline(line.slice(3)) + '</h2>'
      else if (/^# /.test(line)) html += '<h1>' + inline(line.slice(2)) + '</h1>'
      else if (/^&gt; /.test(line))
        html += '<blockquote><p>' + inline(line.slice(5)) + '</p></blockquote>'
      else if (!line.trim()) html += ''
      else html += '<p>' + inline(line) + '</p>'
    })
    if (inCode)
      html +=
        '<div class="code-block"><span class="lang-tag">' +
        (codeLang || 'text') +
        '</span><pre><code>' +
        codeLines.join('\n') +
        '</code></pre></div>'
    if (inList) html += '</ul>'
    return html
  }
  function inline(value) {
    return value
      .replace(/!\[([^\]]*)\]\((https?:[^)]+)\)/g, '<img src="$2" alt="$1">')
      .replace(/\`([^\`]+)\`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>')
      .replace(
        /\[([^\]]+)\]\((https?:[^)]+)\)/g,
        '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>',
      )
      .replace(/\|\|([^|]+)\|\|/g, '<span class="spoiler" title="你知道的太多了">$1</span>')
  }
  $$('[data-markdown-input]').forEach(function (input) {
    var target = document.querySelector(input.dataset.markdownInput),
      count = document.querySelector(input.dataset.countTarget)
    function render() {
      if (target)
        target.innerHTML = '<article class="markdown">' + markdown(input.value) + '</article>'
      if (count) count.textContent = input.value.length + ' 字符'
    }
    input.addEventListener('input', render)
    render()
  })
  $$('[data-insert]').forEach(function (button) {
    button.addEventListener('click', function () {
      var input = document.querySelector(button.dataset.insert),
        parts = button.dataset.value.split('|'),
        before = parts[0] || '',
        after = parts[1] || '',
        start = input.selectionStart,
        end = input.selectionEnd,
        selected = input.value.slice(start, end) || '文本'
      input.focus()
      input.setRangeText(before + selected + after, start, end, 'select')
      input.dispatchEvent(new Event('input'))
    })
  })
})()
