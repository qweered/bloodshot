'use strict'
const $ = (selector) => document.querySelector(selector)
const all = (selector) => [...document.querySelectorAll(selector)]
const stage = $('.stage')
const panels = all('figure')
const viewer = $('#viewer')
const slider = $('#angle')
const gallery = $('#gallery')
viewer.append(gallery)
const clamp = (lo, hi, v) => Math.min(hi, Math.max(lo, v))
const wrap = (n) => ((n % 12) + 12) % 12
const pressed = (el, active) => el.setAttribute('aria-pressed', String(active))
const focusPoints = {
  full: [1, 0.5, 1],
  face: [4, 0.155, 3.15],
  outfit: [2.15, 0.38, 1.52],
  feet: [3.6, 0.905, 2.7],
}
let view = 'both',
  mode = 'rotate',
  preset = 'full',
  index = 0,
  zoom = 1,
  x = 0.5,
  y = 0.5
let width = 1,
  height = 1,
  playing = false,
  speed = 1,
  timer,
  revision = 0
let noticeTimer
function notify(message) {
  const box = $('#notice')
  clearTimeout(noticeTimer)
  box.textContent = message
  box.hidden = false
  noticeTimer = setTimeout(() => (box.hidden = true), 2400)
}

// Extend just the two edges of the photographed backdrop into the margins.
// The original render remains at its correct aspect ratio, even in a wide window.
function backdrop(panel) {
  const img = panel.querySelector('img')
  if (!img.naturalWidth || panel.hidden) return
  const ctx = panel.querySelector('canvas').getContext('2d')
  const rows = ctx.canvas.height
  const fraction = stage.clientHeight / (height * zoom)
  const top = clamp(0, 1, y - fraction / 2)
  const bottom = clamp(0, 1, y + fraction / 2)
  const destHeight = ((bottom - top) / fraction) * rows
  const margin = (rows - destHeight) / 2
  for (let side of [0, 1]) {
    const sx = side ? img.naturalWidth - 16 : 0
    ctx.drawImage(
      img,
      sx,
      top * img.naturalHeight,
      16,
      (bottom - top) * img.naturalHeight,
      side,
      margin,
      1,
      destHeight,
    )
    if (margin > 0) {
      ctx.drawImage(img, sx, 0, 16, 2, side, 0, 1, margin + 0.5)
      ctx.drawImage(img, sx, img.naturalHeight - 2, 16, 2, side, rows - margin - 0.5, 1, margin + 1)
    }
  }
}
panels.forEach((p) => (p.querySelector('img').onload = () => backdrop(p)))

// Source coordinates stay normalized across model changes and viewport sizes.
function layout() {
  const box = panels.find((p) => !p.hidden).getBoundingClientRect()
  width = Math.min(box.width, box.height / 2)
  height = width * 2
  if (preset) alignFocus(preset)
  stage.style.setProperty('--width', width + 'px')
  stage.style.setProperty('--height', height + 'px')
  transform()
}
function transform() {
  const reach = Math.min(0.35, (1 - 1 / zoom) / 2)
  x = clamp(0.5 - reach, 0.5 + reach, x)
  const edge = Math.min(0.5, stage.clientHeight / (2 * height * zoom))
  y = clamp(edge, 1 - edge, y)
  stage.style.setProperty('--x', (0.5 - x) * width * zoom + 'px')
  stage.style.setProperty('--y', (0.5 - y) * height * zoom + 'px')
  stage.style.setProperty('--z', zoom)
  panels.forEach(backdrop)
  $('#ratio').textContent = Math.round(zoom * 100) + '%'
  $('#minus').disabled = zoom <= 1
  $('#plus').disabled = zoom >= 5
  all('[data-preset]').forEach((b) => pressed(b, b.dataset.preset === preset))
}
function setMode(m) {
  mode = m
  stage.dataset.mode = m
  pressed($('#rotate'), m === 'rotate')
  pressed($('#pan'), m === 'pan')
  $('#hint').textContent =
    m === 'rotate' ? 'Drag to rotate. Scroll or pinch to zoom.' : 'Drag to pan. Use the slider to rotate.'
}
function alignFocus(name) {
  const [preferred, center, limit] = focusPoints[name]
  const avail = panels.find((p) => !p.hidden).clientWidth
  zoom = Math.min(preferred, (limit * avail) / width)
  x = 0.5
  y = center
}
function focusPart(name) {
  preset = name
  alignFocus(name)
  setMode(zoom === 1 ? 'rotate' : 'pan')
  transform()
}
function magnify(z, anchorX = 0, anchorY = 0) {
  const next = clamp(1, 5, z)
  if (next === 1) {
    focusPart('full')
    return
  }
  if (zoom === 1) setMode('pan')
  x += anchorX * (1 / zoom - 1 / next)
  y += anchorY * (1 / zoom - 1 / next)
  zoom = next
  preset = ''
  transform()
}

// Only replace a comparison pair once both images have loaded.
const pool = new Map()
function loadFrame(id, i) {
  const path = id + '/' + wrap(i) * 30 + '.webp'
  if (!pool.has(path)) {
    const img = new Image()
    const ready = new Promise((resolve, reject) => {
      img.onload = () => resolve(img)
      img.onerror = () => {
        pool.delete(path)
        reject(new Error(path))
      }
    })
    pool.set(path, ready)
    img.src = path
  }
  return pool.get(path)
}
async function show(n) {
  index = wrap(n)
  const token = ++revision
  const visible = panels.filter((p) => !p.hidden)
  const degrees = index * 30
  slider.value = index
  slider.setAttribute('aria-valuetext', degrees + ' degrees')
  $('output').value = degrees + '°'
  clearTimeout(timer)
  try {
    const frames = await Promise.all(visible.map((p) => loadFrame(p.id, index)))
    if (token !== revision) return
    visible.forEach((p, i) => {
      const img = p.querySelector('img')
      if (img.src !== frames[i].src) img.src = frames[i].src
      img.alt = p.querySelector('figcaption').textContent + ' at ' + degrees + ' degrees'
      for (const step of [1, -1]) loadFrame(p.id, index + step).catch(() => {})
    })
    if (playing) timer = setTimeout(() => show(index + 1), 540 / speed)
  } catch {
    if (token === revision) {
      play(false)
      notify('This angle could not load. Select it again to retry.')
    }
  }
}
function selectView(next) {
  view = next
  stage.dataset.view = view
  panels.forEach((p) => (p.hidden = view !== 'both' && p.id !== view))
  all('button[data-view]').forEach((b) => pressed(b, b.dataset.view === view))
  layout()
  show(index)
}
function play(on) {
  playing = on
  clearTimeout(timer)
  const label = playing ? 'Pause turntable' : 'Play turntable'
  $('#spin').title = label
  $('#spin').setAttribute('aria-label', label)
  $('#spin path').setAttribute('d', playing ? 'M4 3H8V17H4ZM12 3H16V17H12Z' : 'M5 2L18 10 5 18Z')
  if (playing) show(index + 1)
}
function step(n) {
  play(false)
  show(index + n)
}
function setSpeed(s) {
  speed = s
  $('#speed').textContent = s + '×'
  $('#speed').setAttribute('aria-label', 'Playback speed ' + s + '×. Change speed')
  if (playing) show(index)
}
function reset() {
  play(false)
  setSpeed(1)
  focusPart('full')
  show(0)
}
all('button[data-view]').forEach((b) => (b.onclick = () => selectView(b.dataset.view)))
all('[data-preset]').forEach((b) => (b.onclick = () => focusPart(b.dataset.preset)))
$('#rotate').onclick = () => setMode('rotate')
$('#pan').onclick = () => {
  if (zoom === 1) magnify(2)
  setMode('pan')
}
$('#minus').onclick = () => magnify(zoom - 0.5)
$('#plus').onclick = () => magnify(zoom + 0.5)
$('#ratio').onclick = () => focusPart('full')
$('#reset').onclick = reset
$('#previous').onclick = () => step(-1)
$('#next').onclick = () => step(1)
$('#spin').onclick = () => play(!playing)
$('#speed').onclick = () => setSpeed(speed === 2 ? 0.5 : speed * 2)
slider.oninput = () => {
  play(false)
  show(Number(slider.value))
}
document.onvisibilitychange = () => {
  if (document.hidden) play(false)
}

// Track each pointer in viewport pixels. Rebase when switching between
// dragging and a two-finger pinch so releasing one finger never jumps.
const pointers = new Map()
let drag
function relative(px, py, rect) {
  return [(px - rect.left - rect.width / 2) / width, (py - rect.top - rect.height / 2) / height]
}
function gesture() {
  const [a, b] = [...pointers.values()]
  if (!b) return { ...a, span: 1 }
  return {
    px: (a.px + b.px) / 2,
    py: (a.py + b.py) / 2,
    span: Math.max(1, Math.hypot(a.px - b.px, a.py - b.py)),
  }
}
function rebase() {
  if (!pointers.size) {
    drag = null
    return
  }
  const point = gesture()
  const rect =
    panels
      .find((p) => {
        const r = p.getBoundingClientRect()
        return !p.hidden && r.left <= point.px && point.px <= r.right
      })
      ?.getBoundingClientRect() ?? stage.getBoundingClientRect()
  drag = { ...point, index, zoom, x, y, rect, anchor: relative(point.px, point.py, rect) }
}
stage.onpointerdown = (e) => {
  if (e.button !== 0 || pointers.size >= 2) return
  play(false)
  stage.setPointerCapture(e.pointerId)
  pointers.set(e.pointerId, { px: e.clientX, py: e.clientY })
  rebase()
}
stage.onpointermove = (e) => {
  if (!pointers.has(e.pointerId)) return
  pointers.set(e.pointerId, { px: e.clientX, py: e.clientY })
  const g = gesture()
  if (pointers.size === 2) {
    const now = relative(g.px, g.py, drag.rect)
    zoom = clamp(1, 5, (drag.zoom * g.span) / drag.span)
    x = drag.x + drag.anchor[0] / drag.zoom - now[0] / zoom
    y = drag.y + drag.anchor[1] / drag.zoom - now[1] / zoom
    setMode(zoom === 1 ? 'rotate' : 'pan')
  } else if (mode === 'rotate' || e.shiftKey) {
    const n = wrap(drag.index + Math.round((g.px - drag.px) / clamp(18, 44, width * 0.12)))
    if (n !== index) show(n)
    return
  } else {
    x = drag.x - (g.px - drag.px) / (zoom * width)
    y = drag.y - (g.py - drag.py) / (zoom * height)
  }
  preset = zoom === 1 ? 'full' : ''
  transform()
}
stage.onpointerup =
  stage.onpointercancel =
  stage.onlostpointercapture =
    (e) => {
      if (pointers.delete(e.pointerId)) rebase()
    }
function anchorAt(e) {
  const rect = panels
    .find((p) => !p.hidden && p.getBoundingClientRect().right >= e.clientX)
    ?.getBoundingClientRect()
  return relative(e.clientX, e.clientY, rect || stage.getBoundingClientRect())
}
stage.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault()
    const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? height : 1)
    magnify(zoom * Math.exp(-clamp(-300, 300, delta) * 0.0025), ...anchorAt(e))
  },
  { passive: false },
)
stage.ondblclick = (e) => magnify(zoom > 1 ? 1 : 2.5, ...anchorAt(e))
new ResizeObserver(layout).observe(stage)

function syncScreen() {
  const active = !!document.fullscreenElement || viewer.classList.contains('enlarged')
  pressed($('#expand'), active)
  $('#expand').title = active ? 'Exit full screen (F)' : 'Full screen (F)'
  $('#expand').setAttribute('aria-label', $('#expand').title)
}
async function expand() {
  if (document.fullscreenElement) await document.exitFullscreen()
  else if (viewer.classList.contains('enlarged')) viewer.classList.remove('enlarged')
  else {
    try {
      await viewer.requestFullscreen()
    } catch {
      viewer.classList.add('enlarged')
      notify('Expanded view. Press F or Escape to exit.')
    }
  }
  syncScreen()
}
document.addEventListener('fullscreenchange', syncScreen)
$('#expand').onclick = expand
$('#stills').onclick = () => {
  play(false)
  const posters = $('.posters')
  posters.replaceChildren()
  for (const p of panels.filter((p) => !p.hidden)) {
    const group = document.createElement('div')
    const dir = p.id === 'original' ? '' : 'skating/'
    const label = p.querySelector('figcaption').textContent
    const pic = new Image()
    pic.src = dir + 'portrait.png'
    pic.alt = label + ' portrait'
    group.append(pic)
    for (const [path, name] of [
      ['portrait.png', 'portrait'],
      ['front.png', 'full figure'],
      [p.id + '/' + index * 30 + '.webp', index * 30 + '° still'],
    ]) {
      const a = document.createElement('a')
      a.href = path.includes('/') ? path : dir + path
      a.target = '_blank'
      a.rel = 'noopener'
      a.textContent = label + ' · ' + name
      group.append(a)
    }
    posters.append(group)
  }
  gallery.showModal()
}
$('#close').onclick = () => gallery.close()
gallery.onclick = (e) => {
  if (e.target === gallery) gallery.close()
}
document.onkeydown = (e) => {
  if (gallery.open || e.altKey || e.ctrlKey || e.metaKey || e.target === $('#manual')) return
  if (
    e.target === slider &&
    ['ArrowRight', 'ArrowLeft', 'Home', 'End', 'ArrowUp', 'ArrowDown'].includes(e.key)
  )
    return
  if (e.shiftKey && zoom > 1 && e.key.startsWith('Arrow')) {
    e.preventDefault()
    if (e.key === 'ArrowRight') x += 0.08 / zoom
    if (e.key === 'ArrowLeft') x -= 0.08 / zoom
    if (e.key === 'ArrowDown') y += 0.08 / zoom
    if (e.key === 'ArrowUp') y -= 0.08 / zoom
    preset = ''
    transform()
    return
  }
  switch (e.key.toLowerCase()) {
    case 'arrowright':
      step(1)
      break
    case 'arrowleft':
      step(-1)
      break
    case ' ':
      if (e.target.tagName === 'BUTTON') return
      play(!playing)
      break
    case '+':
    case '=':
      magnify(zoom + 0.5)
      break
    case '-':
      magnify(zoom - 0.5)
      break
    case '0':
      reset()
      break
    case 'r':
      setMode('rotate')
      break
    case 'p':
      $('#pan').click()
      break
    case 'f':
      expand()
      break
    case 'escape':
      viewer.classList.remove('enlarged')
      syncScreen()
      break
    default:
      return
  }
  e.preventDefault()
}

// A link captures the current model, angle, zoom and pan without starting autoplay.
function viewLink() {
  const url = new URL(location.href)
  url.search = ''
  url.hash = new URLSearchParams({
    view,
    angle: index * 30,
    z: zoom.toFixed(3),
    x: x.toFixed(4),
    y: y.toFixed(4),
  })
  return url.href
}
$('#share').onclick = async () => {
  const link = viewLink()
  try {
    await navigator.clipboard.writeText(link)
    notify('View link copied')
  } catch {
    const field = $('#manual')
    field.hidden = false
    field.value = link
    field.focus()
    field.select()
    field.onblur = () => (field.hidden = true)
  }
}
function restore(hash = location.hash) {
  const state = new URLSearchParams(hash.slice(1))
  const num = (key, fallback) =>
    state.has(key) && Number.isFinite(+state.get(key)) ? +state.get(key) : fallback
  play(false)
  index = wrap(Math.round(num('angle', 0) / 30))
  zoom = clamp(1, 5, num('z', 1))
  x = num('x', 0.5)
  y = num('y', 0.5)
  preset = zoom === 1 ? 'full' : ''
  setMode(zoom === 1 ? 'rotate' : 'pan')
  selectView(['original', 'skating'].includes(state.get('view')) ? state.get('view') : 'both')
}
window.onhashchange = () => restore()
restore()
