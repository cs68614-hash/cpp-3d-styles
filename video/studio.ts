import { project } from './director.ts'
import { board } from './board.ts'
import { Diagnostic, locate, type Film } from './compiler.ts'
import { Projector } from './renderer.ts'

declare global {
  interface Window {
    renderBoard: () => Promise<string>
    renderFrame: (n: number) => Promise<void>
  }
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const canvas = $<HTMLCanvasElement>('picture')
const editor = $<HTMLTextAreaElement>('editor')
const source = fetch('/source').then((r) => r.text())
let film: Film, projector: Projector
async function open() {
  const code = await source
  film = project(code).film
  projector = new Projector(canvas, film)
  return code
}
const ready = open()
window.renderBoard = async () => {
  await ready
  return board(film, projector)
}
window.renderFrame = async (n) => {
  await ready
  await projector.draw(n)
}

let dirty = false,
  applied = ''
let animation = 0
let pending: Film | undefined
let frame = 0,
  playing = false,
  busy = false,
  queued = false,
  start = 0
const pad = (n: number) => String(n).padStart(2, '0')
function clock(n: number) {
  const s = Math.floor(n / film.fps)
  return pad(Math.floor(s / 60)) + ':' + pad(s % 60) + ':' + pad(n % film.fps)
}
function pause() {
  cancelAnimationFrame(animation)
  playing = false
  $('play').textContent = '▶'
  $('play').setAttribute('aria-label', 'Play')
}
function message(text: string, error = false) {
  $('status').textContent = text
  $('status').classList.toggle('error', error)
}
function error(e: unknown) {
  pause()
  message(
    (e instanceof Diagnostic ? 'Line ' + e.line + ' · ' : '') +
      (e instanceof Error ? e.message : String(e)),
    true,
  )
}
async function seek(n: number) {
  frame = Math.max(0, Math.min(film.frames - 1, n))
  if (busy) {
    queued = true
    return
  }
  busy = true
  try {
    do {
      queued = false
      const f = frame
      const { shot } = locate(film, f)
      $('time').textContent = clock(f)
      $('current').textContent = shot.id
      $('beat').textContent = shot.beat ?? ''
      $('beat').title = shot.beat ?? ''
      $('head').style.left = (100 * f) / film.frames + '%'
      $<HTMLInputElement>('scrub').value = String(f)
      for (const el of $('cuts').children)
        el.classList.toggle('active', el.getAttribute('data-shot') === shot.id)
      await projector.draw(f)
    } while (queued)
  } catch (e) {
    error(e)
  } finally {
    busy = false
    if (pending) {
      film = pending
      pending = undefined
      projector.load(film)
      load()
    }
  }
}
function tick() {
  if (!playing) return
  const next = Math.floor(((performance.now() - start) * film.fps) / 1000)
  if (next !== frame) void seek(next)
  if (next >= film.frames - 1) pause()
  else animation = requestAnimationFrame(tick)
}
function toggle() {
  if (playing) return pause()
  start = performance.now() - (frame === film.frames - 1 ? 0 : (frame * 1000) / film.fps)
  playing = true
  $('play').textContent = 'Ⅱ'
  $('play').setAttribute('aria-label', 'Pause')
  tick()
}
function load() {
  $('film').textContent = film.title
  $('format').textContent = film.width + ' × ' + film.height + '    /    ' + film.fps + ' FPS'
  $('length').textContent = '  /  ' + clock(film.frames)
  $('count').textContent = pad(film.shots.length) + ' SHOTS'
  $<HTMLInputElement>('scrub').max = String(film.frames - 1)
  $('cuts').replaceChildren(
    ...film.shots.map((s, i) => {
      const el = document.createElement('button')
      el.dataset.shot = s.id
      el.style.flex = String(s.frames) + ' 1 0%'
      el.title = s.beat ?? s.id + ' · ' + s.frames + ' frames'
      const name = document.createElement('strong')
      name.textContent = pad(i + 1) + '    ' + s.id
      const detail = document.createElement('small')
      detail.textContent = s.scene + '   /   ' + (s.frames / film.fps).toFixed(1) + 's'
      el.append(name, detail)
      el.onclick = () => {
        pause()
        void seek(s.start)
      }
      return el
    }),
  )
  message('Compiled  ·  ' + film.frames + ' frames')
  void seek(frame)
}
function apply() {
  pause()
  pending = undefined
  try {
    const next = project(editor.value).film
    applied = editor.value
    if (busy) {
      pending = next
      return
    }
    projector.load(next)
    film = next
    load()
  } catch (e) {
    error(e)
  }
}
function download(data: string, name: string) {
  const a = document.createElement('a')
  a.href = data
  a.download = name
  a.click()
}
function sync() {
  $('code').scrollTop = editor.scrollTop
  $('code').scrollLeft = editor.scrollLeft
}
function highlight() {
  const director = /^director\b/.test(
    editor.value
      .split('\n')
      .map((s) => s.trim())
      .find((s) => s && !s.startsWith('//')) ?? '',
  )
  $('lower').hidden = !director
  $('save').textContent = director ? '↓ .director' : '↓ .film'
  $('sourceLabel').textContent = director ? 'DIRECTOR' : 'SOURCE'
  const lines = editor.value.split('\n')
  const block = document.createDocumentFragment()
  for (const line of lines) {
    const row = document.createElement('div')
    const re =
      /"(?:\\.|[^"\\])*"|\/\/.*|#[\da-fA-F]{6}|\b(?:director|cast|take|mood|frame|orbit|push|pull|move|resize|turn|flap|beat|horizon|film|scene|group|mesh|model|key|scatter|shot|mat|sun|ambient|point|sky|camera|title|plate|stars|fade|fog)\b|-?\d+(?:\.\d+)?(?:s|fps|f)?/g
    let index = 0
    for (const m of line.matchAll(re)) {
      row.append(line.slice(index, m.index))
      const t = document.createElement('span')
      t.className = m[0].startsWith('//')
        ? 'comment'
        : /^[#"]/.test(m[0])
          ? 'str'
          : /^[-0-9]/.test(m[0])
            ? 'num'
            : 'kw'
      t.textContent = m[0]
      row.append(t)
      index = m.index + m[0].length
    }
    row.append(line.slice(index) || ' ')
    block.append(row)
  }
  $('code').replaceChildren(block)
  sync()
}
async function studio() {
  editor.value = applied = await ready
  highlight()
  load()
  editor.onscroll = sync
  editor.oninput = () => {
    dirty = true
    highlight()
    message('Changed  ·  Apply to preview')
  }
  $('apply').onclick = apply
  $('play').onclick = toggle
  $('prev').onclick = () => {
    pause()
    void seek(frame - 1)
  }
  $('next').onclick = () => {
    pause()
    void seek(frame + 1)
  }
  $('scrub').oninput = () => {
    pause()
    void seek(Number($<HTMLInputElement>('scrub').value))
  }
  function save(text: string, name: string) {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
    download(url, name)
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  }
  $('save').onclick = () => save(editor.value, $('lower').hidden ? 'scene.film' : 'story.director')
  $('lower').onclick = () => {
    try {
      save(project(editor.value).script, 'story.film')
    } catch (e) {
      error(e)
    }
  }
  const file = $<HTMLInputElement>('file')
  $('open').onclick = () => file.click()
  file.onchange = async () => {
    const entry = file.files?.[0]
    if (!entry) return
    file.value = ''
    if (dirty && !confirm('Replace unsaved source with ' + entry.name + '?')) return
    try {
      const text = await entry.text()
      project(text)
      editor.value = text
      editor.scrollTop = editor.scrollLeft = frame = 0
      dirty = false
      highlight()
      apply()
    } catch (e) {
      error(e)
    }
  }
  const movie = $('movie')
  let controller: AbortController | undefined
  movie.onclick = async () => {
    if (controller) {
      controller.abort()
      return
    }
    pause()
    try {
      const code = editor.value
      const result = project(code)
      if (code !== applied) apply()
      controller = new AbortController()
      movie.textContent = 'Cancel'
      message('Rendering ' + result.film.frames + ' frames · silent MP4')
      const response = await fetch('/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-videodsl' },
        body: code,
        signal: controller.signal,
      })
      if (!response.ok) throw Error((await response.text()) || 'Export failed')
      const url = URL.createObjectURL(await response.blob())
      download(url, 'render.mp4')
      setTimeout(() => URL.revokeObjectURL(url), 30000)
      message(
        editor.value === code
          ? 'Exported MP4 · ' + result.film.frames + ' frames'
          : 'Exported earlier revision · Apply to preview current edits',
      )
    } catch (e) {
      if (controller?.signal.aborted) message('Export cancelled')
      else error(e)
    } finally {
      movie.textContent = 'Export MP4'
      controller = undefined
    }
  }
  $('board').onclick = async () => {
    pause()
    document.querySelector('main')!.inert = true
    document.querySelector('header')!.inert = true
    try {
      while (busy) await new Promise(requestAnimationFrame)
      if (editor.value !== applied) throw Error('Apply changes before exporting the board')
      message('Drawing storyboard…')
      download(await window.renderBoard(), 'board.png')
      message('Saved storyboard · ' + film.shots.length + ' shots')
    } catch (e) {
      error(e)
    } finally {
      await seek(frame)
      document.querySelector('main')!.inert = false
      document.querySelector('header')!.inert = false
    }
  }
  $('still').onclick = async () => {
    pause()
    while (busy) await new Promise(requestAnimationFrame)
    download(canvas.toDataURL(), 'frame-' + frame + '.png')
  }
  document.onkeydown = (e) => {
    if (document.querySelector('main')!.inert) return
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault()
      apply()
    }
    if (
      e.target === editor ||
      e.target instanceof HTMLButtonElement ||
      e.target instanceof HTMLInputElement
    )
      return
    if (e.key === ' ') {
      e.preventDefault()
      toggle()
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      pause()
      void seek(frame + (e.key === 'ArrowRight' ? 1 : -1))
    }
  }
}
if (location.hash !== '#export') studio().catch(error)
