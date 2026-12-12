import { materials, materialLines, swapMaterial, models, propLine, propTargets } from './library.ts'
import { framingCheck } from './framing.ts'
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

const track = document.documentElement.dataset.voices === 'track'
const trackName = track ? '音轨' : '配音'
const voice = new Audio()
let voiceCode = '',
  voiceUrl = '',
  preparing = false
function resetDub() {
  voice.pause()
  voice.removeAttribute('src')
  if (voiceUrl) URL.revokeObjectURL(voiceUrl)
  voiceUrl = voiceCode = ''
  $('dub').setAttribute('aria-pressed', 'false')
  $('dub').textContent = trackName
}
async function toggleDub() {
  pause()
  if (preparing) return
  if (voiceCode) {
    resetDub()
    message('已关闭' + trackName)
    return
  }
  const code = editor.value
  try {
    if (applied !== code) {
      project(code)
      apply()
    }
    preparing = true
    $('dub').textContent = '生成中'
    message(track ? '正在载入音轨…' : '正在本机合成普通话对白…')
    const r = await fetch('/speech', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-videodsl' },
      body: code,
    })
    if (!r.ok) throw Error(await r.text())
    const blob = await r.blob()
    if (applied !== code || editor.value !== code) {
      resetDub()
      message('脚本已修改，请重新启用' + trackName)
      return
    }
    pause()
    voiceUrl = URL.createObjectURL(blob)
    voice.src = voiceUrl
    voiceCode = code
    $('dub').setAttribute('aria-pressed', 'true')
    $('dub').textContent = trackName + ' ✓'
    message((track ? '外部音轨' : '普通话配音') + '已开启 · 预览与导出')
  } catch (e) {
    resetDub()
    error(e)
  } finally {
    preparing = false
  }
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
  voice.pause()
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
      for (const el of $('cueList').children)
        el.classList.toggle('active', el.getAttribute('data-shot') === shot.id)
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
  const next = voiceCode
    ? voice.ended
      ? film.frames - 1
      : Math.floor(voice.currentTime * film.fps)
    : Math.floor(((performance.now() - start) * film.fps) / 1000)
  if (next !== frame) void seek(next)
  if (next >= film.frames - 1 && (!voiceCode || voice.ended)) pause()
  else animation = requestAnimationFrame(tick)
}
function toggle() {
  if (playing) return pause()
  start = performance.now() - (frame === film.frames - 1 ? 0 : (frame * 1000) / film.fps)
  if (voiceCode) {
    voice.currentTime = frame === film.frames - 1 ? 0 : frame / film.fps
    void voice.play().catch((e) => {
      if (e.name !== 'AbortError') error(e)
    })
  }
  playing = true
  $('play').textContent = 'Ⅱ'
  $('play').setAttribute('aria-label', 'Pause')
  tick()
}
function load() {
  if (voiceCode && voiceCode !== applied) resetDub()
  if (track) {
    $('dub').title = '启动时指定的音轨 · 预览与导出'
    if (!voiceCode && !preparing) $('dub').textContent = trackName
  }
  $('dub').hidden =
    !track &&
    (document.documentElement.dataset.voices !== 'yes' || !film.shots.some((s) => s.lines?.length))
  $('cueSheet').hidden = !film.shots.some((s) => s.lines?.length)
  $('shotInfo').textContent = film.shots.length + ' / ' + (film.frames / film.fps).toFixed(2) + 's'
  $('cueList').replaceChildren(
    ...film.shots.map((s, i) => {
      const btn = document.createElement('button')
      btn.dataset.shot = s.id
      const time = document.createElement('span')
      time.textContent = pad(i + 1)
      const text = document.createElement('strong')
      text.textContent = s.beat ?? s.lines?.[0]?.text ?? s.id
      const detail = document.createElement('em')
      detail.textContent = (s.frames / film.fps).toFixed(2) + 's'
      btn.append(time, text, detail)
      btn.onclick = () => {
        pause()
        void seek(s.start + Math.floor(s.frames / 2))
      }
      btn.title = text.textContent
      return btn
    }),
  )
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
  const check = framingCheck(film)
  const warning = check.warnings[0]
  if (warning)
    message(
      warning.shot + ' · ' + warning.subject + ' ' + warning.issue + ' at frame ' + warning.frame,
      true,
    )
  else
    message(
      'Compiled  ·  ' +
        film.frames +
        ' frames' +
        (check.samples ? '  ·  ' + check.samples + ' framing checks' : ''),
    )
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
  const kind =
    editor.value
      .split('\n')
      .map((s) => s.trim())
      .find((s) => s && !s.startsWith('//')) ?? ''
  const story = /^story\b/.test(kind)
  $('plan').hidden = !story
  $('library').hidden = story
  const director = story || /^director\b/.test(kind)
  $('lower').hidden = !director
  $('save').textContent = story ? '↓ .story' : director ? '↓ .director' : '↓ .film'
  $('sourceLabel').textContent = story ? 'STORY' : director ? 'DIRECTOR' : 'SOURCE'
  const lines = editor.value.split('\n')
  const block = document.createDocumentFragment()
  for (const line of lines) {
    const row = document.createElement('div')
    const re =
      /"(?:\\.|[^"\\])*"|\/\/.*|#[\da-fA-F]{6}|\b(?:story|cut|cradle|checker|optics|pyramid|swing|spline|shadow|pbr|visible|occlusion|environment|intensity|finish|coat|coatRough|tile|albedo|normal|orm|post|exposure|bloom|vignette|grain|snow|mist|ocean|swell|clouds|rain|float|beam|flash|focus|shutter|grade|act|say|look|play|speech|director|cast|take|mood|frame|orbit|push|pull|move|resize|turn|flap|beat|horizon|film|scene|group|mesh|model|prop|key|scatter|shot|mat|sun|ambient|point|sky|camera|title|plate|stars|fade|fog)\b|-?\d+(?:\.\d+)?(?:s|fps|f)?/g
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
function showLibrary(props = false) {
  pause()
  const dialog = $<HTMLDialogElement>('palette')
  const code = editor.value
  const mats = materialLines(code)
  const slots = propTargets(code)
  const lines = props ? slots : mats
  const select = $<HTMLSelectElement>('materialTarget')
  const tint = $<HTMLInputElement>('tint')
  const tile = $<HTMLInputElement>('tile')
  const position = $<HTMLInputElement>('propPosition')
  const use = $<HTMLButtonElement>('useMat')
  const copy = $<HTMLButtonElement>('copyMat')
  const current = code.slice(0, editor.selectionStart).split('\n').length - 1
  $('modelTab').setAttribute('aria-pressed', String(props))
  $('matTab').setAttribute('aria-pressed', String(!props))
  $('modelTab').onclick = () => showLibrary(true)
  $('matTab').onclick = () => showLibrary(false)
  $('matOptions').hidden = props
  $('targetLabel').textContent = props ? '场景 / 道具' : '替换材质'
  select.replaceChildren(...lines.map((l) => new Option(l.scene + ' / ' + (l.id ?? '＋ 添加道具'))))
  if (!lines.length) select.add(new Option('无可编辑目标，可复制下方指令'))
  const { shot } = locate(film, frame)
  const subject = film.scenes
    .find((s) => s.id === shot.scene)
    ?.actors.find((a) => a.id === shot.camera.follow)
  const target =
    lines.find((l) => l.id && l.index === current) ??
    lines.find(
      (l) => l.scene === shot.scene && l.id && l.id === (props ? subject?.id : subject?.material),
    ) ??
    lines.find((l) => l.scene === shot.scene && (props ? !l.id : l.text.includes(' pbr '))) ??
    lines.find((l) => l.scene === shot.scene)
  select.selectedIndex = target ? lines.findIndex((l) => l === target) : 0
  const items = props ? models : materials
  let selected = items[0].id
  const refresh = () => {
    const index = select.selectedIndex
    const inserting = props && !slots[index]?.id
    $('posOptions').hidden = !inserting
    use.textContent = inserting ? '添加并预览' : props ? '替换模型并预览' : '替换整行并预览'
    for (const el of $('samples').children)
      el.setAttribute('aria-pressed', String(el.id === 'swatch-' + selected))
    const item = items.find((m) => m.id === selected)!
    $('assetInfo').textContent =
      item.provider +
      ' · ' +
      ('meters' in item
        ? item.meters.join(' × ') + ' m  (X / Y / Z) · ' + item.triangles.toLocaleString() + ' 三角面'
        : item.resolution + ' · CC0 · 底色 / OpenGL 法线 / ORM')
    copy.textContent = '复制指令'
    try {
      $('replacement').textContent = props
        ? propLine(code, slots[index] ?? { text: '', scene: '', index: 0 }, selected, position.value)
        : swapMaterial(
            mats[index] ?? { text: '', id: 'surface', color: '#ffffff', indent: '', scene: '', index: 0 },
            selected,
            tint.checked,
            tile.valueAsNumber,
          )
      use.disabled = !lines[index]
      copy.disabled = false
    } catch (e) {
      $('replacement').textContent = (e as Error).message
      use.disabled = copy.disabled = true
    }
  }
  function choose() {
    const i = select.selectedIndex
    const source = lines[i]?.text.split('//')[0] ?? ''
    const active = props ? slots[i]?.asset : source.match(/\bpbr\s+([\w-]+)/)?.[1]
    if (active && items.some((m) => m.id === active)) selected = active
    tile.value = source.match(/\btile\s+([\d.]+)/)?.[1] ?? '1'
    tint.checked = !!active && mats[i]?.color !== '#ffffff'
    refresh()
  }
  $('samples').replaceChildren(
    ...items.map((m) => {
      const button = document.createElement('button'),
        label = document.createElement('strong'),
        name = document.createElement('small')
      const img = new Image()
      img.alt = ''
      img.src = '/previews/' + m.id + '.jpg'
      button.id = 'swatch-' + m.id
      button.title = m.source
      label.textContent = m.name + ('resolution' in m && m.resolution === '2K' ? ' · 2K' : '')
      name.textContent = m.id
      button.append(img, label, name)
      button.onclick = () => {
        selected = m.id
        refresh()
      }
      return button
    }),
  )
  $('dismiss').onclick = () => dialog.close()
  select.onchange = choose
  position.oninput = tile.oninput = tint.onchange = refresh
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText($('replacement').textContent!)
      copy.textContent = '已复制'
    } catch {
      copy.textContent = '请选中上方指令复制'
    }
  }
  use.onclick = () => {
    const line = lines[select.selectedIndex]
    const start = code
      .split('\n')
      .slice(0, line.index)
      .reduce((a, s) => a + s.length + 1, 0)
    const end = start + line.text.length
    const edit = $('replacement').textContent! + (props && !line.id ? '\n' : '')
    try {
      project(code.slice(0, start) + edit + code.slice(end))
    } catch (e) {
      $('replacement').textContent = (e as Error).message
      use.disabled = true
      copy.disabled = true
      return
    }
    dialog.close()
    editor.focus()
    editor.setSelectionRange(start, end)
    if (!document.execCommand('insertText', false, edit)) {
      editor.setRangeText(edit, start, end, 'end')
      editor.dispatchEvent(new Event('input'))
    }
    apply()
  }
  choose()
  if (!dialog.open) dialog.showModal()
}
async function studio() {
  editor.value = applied = await ready
  const bookmark = /^#frame=(\d+)$/.exec(location.hash)
  if (bookmark) frame = Math.min(film.frames - 1, Number(bookmark[1]))
  highlight()
  load()
  editor.onscroll = sync
  editor.oninput = () => {
    if (voiceCode) {
      pause()
      resetDub()
    }
    dirty = true
    highlight()
    message('Changed  ·  Apply to preview')
  }
  $('apply').onclick = apply
  $('library').onclick = () => showLibrary(!!editor.value.match(/^\s*prop\s/m))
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
  $('dub').onclick = toggleDub
  if (track) void toggleDub()
  $('plan').onclick = () => {
    try {
      const { plan } = project(editor.value)
      if (plan) save(plan, 'draft.director')
    } catch (e) {
      error(e)
    }
  }
  $('save').onclick = () =>
    save(
      editor.value,
      !$('plan').hidden ? 'dialogue.story' : $('lower').hidden ? 'scene.film' : 'story.director',
    )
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
    const video = /\.(mp4|mov|mkv|webm)$/i.test(entry.name)
    const before = editor.value
    const button = $<HTMLButtonElement>('open')
    button.disabled = true
    try {
      let text: string,
        summary = ''
      if (video) {
        pause()
        if (entry.size > 64 * 1024 * 1024) throw Error('请选择 64 MiB 以内的短视频')
        message('正在本机分析视频，提取分镜与运动轨迹…')
        const response = await fetch('/reverse', {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: entry,
        })
        if (!response.ok) throw Error(await response.text())
        const result = await response.json()
        text = result.source
        summary =
          result.mode === 'cradle'
            ? '已拟合牛顿摆机位与运动 · 布景来自 551 模板'
            : '已生成 ' +
              result.shots +
              ' 镜头粗排 · ' +
              (result.recognizer === 'Apple Vision' ? '本机 Vision 识别' : '颜色与光流估计')
      } else text = await entry.text()
      if (editor.value !== before) throw Error('编辑期间脚本已更改，已保留你的编辑')
      project(text)
      editor.value = text
      editor.scrollTop = editor.scrollLeft = frame = 0
      dirty = video
      highlight()
      apply()
      if (summary) message(summary)
    } catch (e) {
      error(e)
    } finally {
      button.disabled = false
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
      const speak = voiceCode === code
      controller = new AbortController()
      movie.textContent = 'Cancel'
      message(
        'Rendering ' +
          result.film.frames +
          ' frames · ' +
          (speak ? (track ? 'soundtrack' : 'Mandarin') : 'silent MP4'),
      )
      const response = await fetch('/render', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-videodsl',
          [track ? 'X-Soundtrack' : 'X-Mandarin']: speak ? '1' : '0',
        },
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
    if ($<HTMLDialogElement>('palette').open) return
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
