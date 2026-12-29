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
  var accents = [
    ['#F55555', '#FCCF31'],
    ['#0396FF', '#ABDCFF'],
    ['#fb7287', '#99D8CF'],
    ['#F072B6', '#FFF886'],
    ['#9F44D3', '#E2B0FF'],
    ['#FF6666', '#A1CCD1'],
    ['#F6416C', '#838BC6'],
    ['#32CCBC', '#90F7EC'],
    ['#33A6B8', '#79F1A4'],
    ['#F55555', '#FCCF31'],
  ]
  function rgb(color) {
    if (color.indexOf('rgb(') === 0) return color.slice(4, -1).split(',').map(Number)
    var n = parseInt(color.slice(1), 16)
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  }
  function mix(a, b, amount) {
    var x = rgb(a),
      y = rgb(b)
    return x
      .map(function (v, i) {
        return Math.round(v + (y[i] - v) * amount)
      })
      .join(' ')
  }
  var random = accents[(Math.random() * accents.length) | 0]
  var grayDates = ['4-4', '5-12', '7-7', '9-18', '12-13']
  function applyAppearance() {
    var root = document.documentElement, dark = root.dataset.theme === 'dark'
    var pair = accents.find(function (item) { return item[0].toUpperCase() === root.dataset.accent }) || random
    window.__lightAccent = rgb(pair[0]).join(' ')
    window.__lightRoot = mix('rgb(250,250,250)', pair[0], 0.05)
    window.__darkAccent = rgb(pair[1]).join(' ')
    window.__darkRoot = mix('rgb(0,2,18)', pair[1], 0.12)
    root.style.setProperty('--color-accent', dark ? window.__darkAccent : window.__lightAccent)
    root.style.setProperty('--color-bg-root', dark ? window.__darkRoot : window.__lightRoot)
    var now = new Date(), day = now.getMonth() + 1 + '-' + now.getDate()
    root.classList.toggle('gray', root.dataset.grayDays !== 'false' && grayDates.includes(day))
  }
  applyAppearance()
  window.addEventListener('site-appearance', applyAppearance)
})()
