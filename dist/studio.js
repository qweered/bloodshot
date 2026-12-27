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
const wrap = (n) => ((n % 360) + 360) % 360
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
  angle = 0,
  tilt = 0,
  clay = false,
  zoom = 1,
  x = 0.5,
  y = 0.5
let width = 1,
  height = 1,
  playing = false,
  speed = 1,
  frame = 0,
  lastTime = 0,
  render = null
let noticeTimer
function notify(message) {
  const box = $('#notice')
  clearTimeout(noticeTimer)
  box.textContent = message
  box.hidden = false
  noticeTimer = setTimeout(() => (box.hidden = true), 2400)
}

// Source coordinates stay normalized across model changes and viewport sizes.
function layout() {
  const box = panels.find((p) => !p.hidden).getBoundingClientRect()
  width = Math.min(box.width, box.height / 2)
  height = width * 2
  if (preset) alignFocus(preset)
  transform()
}
function transform() {
  const reach = Math.min(0.35, (1 - 1 / zoom) / 2)
  x = clamp(0.5 - reach, 0.5 + reach, x)
  const edge = Math.min(0.5, stage.clientHeight / (2 * height * zoom))
  y = clamp(edge, 1 - edge, y)
  invalidate()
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
    m === 'rotate'
      ? 'Drag to orbit and tilt. Scroll or pinch to zoom.'
      : 'Drag to pan. Select Rotate or hold Shift to orbit.'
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
  tilt = 0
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

// Coalesce pointer events and only draw while the view is moving.
function invalidate() {
  if (!frame && render) frame = requestAnimationFrame(draw)
}
function draw(time) {
  frame = 0
  if (playing) {
    if (lastTime) angle = wrap(angle + Math.min(200, time - lastTime) * 0.032 * speed)
    lastTime = time
    invalidate()
  }
  slider.value = angle
  slider.setAttribute('aria-valuetext', Math.round(angle) + ' degrees')
  $('output').value = Math.round(angle) + '°'
  render({ angle, tilt, zoom, x, y, height, clay, moving: playing || pointers.size > 0 })
  stage.dataset.ready = 'true'
  $('#loading').hidden = true
}
function show(next, elevation = tilt) {
  angle = wrap(next)
  tilt = clamp(-65, 65, elevation)
  invalidate()
}
function setClay(on) {
  clay = on
  pressed($('#clay'), on)
  invalidate()
}
$('#clay').onclick = () => setClay(!clay)
function selectView(next) {
  view = next
  stage.dataset.view = view
  panels.forEach((p) => (p.hidden = view !== 'both' && p.id !== view))
  all('button[data-view]').forEach((b) => pressed(b, b.dataset.view === view))
  layout()
  invalidate()
}
function play(on) {
  playing = on
  lastTime = 0
  const label = playing ? 'Pause rotation' : 'Start rotation'
  $('#spin').title = label
  $('#spin').setAttribute('aria-label', label)
  $('#spin path').setAttribute('d', playing ? 'M4 3H8V17H4ZM12 3H16V17H12Z' : 'M5 2L18 10 5 18Z')
  invalidate()
}
function step(n) {
  play(false)
  show(angle + n * 10)
}
function setSpeed(s) {
  speed = s
  $('#speed').textContent = s + '×'
  $('#speed').setAttribute('aria-label', 'Playback speed ' + s + '×. Change speed')
  invalidate()
}
function reset() {
  play(false)
  setSpeed(1)
  focusPart('full')
  setClay(false)
  show(0, 0)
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
  drag = { ...point, angle, tilt, zoom, x, y, rect, anchor: relative(point.px, point.py, rect) }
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
    const sensitivity = 180 / (clamp(210, 480, width) * Math.sqrt(zoom))
    show(drag.angle + (g.px - drag.px) * sensitivity, drag.tilt + (g.py - drag.py) * sensitivity * 0.67)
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
      if (pointers.delete(e.pointerId)) {
        rebase()
        invalidate()
      }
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
const stillPath = (path) => globalThis.embeddedStills?.[path] ?? path
$('#stills').onclick = () => {
  play(false)
  const posters = $('.posters')
  posters.replaceChildren()
  for (const p of panels.filter((p) => !p.hidden)) {
    const group = document.createElement('div')
    const dir = p.id === 'original' ? '' : 'skating/'
    const label = p.querySelector('figcaption').textContent
    const pic = new Image()
    pic.src = stillPath(dir + 'portrait.png')
    pic.alt = label + ' portrait'
    group.append(pic)
    for (const [path, name] of [
      ['portrait.png', 'portrait'],
      ['front.png', 'full figure'],
    ]) {
      const a = document.createElement('a')
      a.href = stillPath(dir + path)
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
    case 'arrowup':
      play(false)
      show(angle, tilt - 5)
      break
    case 'arrowdown':
      play(false)
      show(angle, tilt + 5)
      break
    case 'c':
      setClay(!clay)
      break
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
  const url = new URL(
    location.protocol === 'file:' ? 'https://aurora-bloodshot-studio.grubian2.chatgpt.site/' : location.href,
  )
  url.search = ''
  url.hash = new URLSearchParams({
    view,
    angle: angle.toFixed(2),
    tilt: tilt.toFixed(2),
    finish: clay ? 'clay' : 'color',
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
  show(num('angle', 0), num('tilt', 0))
  setClay(state.get('finish') === 'clay')
  zoom = clamp(1, 5, num('z', 1))
  x = num('x', 0.5)
  y = num('y', 0.5)
  preset = zoom === 1 ? 'full' : ''
  setMode(zoom === 1 ? 'rotate' : 'pan')
  selectView(['original', 'skating'].includes(state.get('view')) ? state.get('view') : 'both')
}
window.onhashchange = () => restore()
restore()

AuroraRenderer(panels, invalidate)
  .then((drawScene) => {
    render = drawScene
    layout()
  })
  .catch((error) => {
    console.error(error)
    $('#loading').textContent = '3D model unavailable. Reload the page or open the Bloodshot stills.'
  })
