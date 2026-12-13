;(async function () {
  var codeBlocks = Array.from(document.querySelectorAll('.code-block'))
  if (codeBlocks.length) {
    try {
      var shiki = await import('https://esm.sh/shiki@1.3.0')
      for (var i = 0; i < codeBlocks.length; i++) {
        var block = codeBlocks[i],
          old = block.querySelector('pre'),
          code = old.querySelector('code'),
          tag = block.querySelector('.lang-tag'),
          lang = tag.textContent.trim() || 'text'
        var html = await shiki.codeToHtml(code.textContent, {
          lang: lang === 'yml' ? 'yaml' : lang,
          themes: { light: 'github-light', dark: 'github-dark' },
          defaultColor: false,
        })
        var holder = document.createElement('div')
        holder.innerHTML = html
        var fresh = holder.firstElementChild
        if (fresh) old.replaceWith(fresh)
      }
    } catch (error) {
      console.warn('Shiki 在线高亮暂不可用，已保留可读的代码文本。', error)
    }
  }
  var math = Array.from(document.querySelectorAll('.math-tex'))
  if (math.length) {
    try {
      var module = await import('https://esm.sh/katex@0.16.10')
      var katex = module.default
      math.forEach(function (el) {
        var value = el.textContent.trim(),
          display = value.startsWith('$$')
        value = value.replace(/^\\\(|\\\)$/g, '').replace(/^\$\$|\$\$$/g, '')
        katex.render(value, el, { displayMode: display, throwOnError: false })
        el.classList.add(display ? 'math-block' : 'math-inline')
      })
    } catch (error) {
      console.warn('KaTeX 在线渲染暂不可用，已保留公式源码。', error)
    }
  }
})()
