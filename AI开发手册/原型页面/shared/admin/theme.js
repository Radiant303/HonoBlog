;(function () {
  var theme = 'system'
  try {
    theme = localStorage.getItem('blog-theme') || 'system'
    if (!['light', 'dark', 'system'].includes(theme)) theme = 'system'
    localStorage.setItem('blog-theme', theme)
  } catch (e) {}
  var resolved =
    theme === 'system'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light'
      : theme
  document.documentElement.setAttribute('data-theme', resolved)
  var now = new Date(),
    day = now.getMonth() + 1 + '-' + now.getDate()
  if (['4-4', '5-12', '7-7', '9-18', '12-13'].includes(day))
    document.documentElement.classList.add('gray')
})()
