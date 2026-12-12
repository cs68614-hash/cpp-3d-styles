import type { Film } from './compiler.ts'
import type { Projector } from './renderer.ts'

export async function board(film: Film, renderer: Projector) {
  const count = film.shots.length
  if (count > 64) throw Error('Export up to 64 shots per board')
  const cols = count <= 4 ? Math.min(2, count) : count < 10 ? 3 : 4
  const width = 520,
    margin = 26,
    gap = 16
  const height = Math.max(180, Math.min(440, Math.round((width * film.height) / film.width)))
  const tile = height + 84
  const canvas = document.createElement('canvas')
  canvas.width = margin * 2 + cols * (width + gap) - gap
  canvas.height = 86 + Math.ceil(count / cols) * tile
  const g = canvas.getContext('2d')!
  g.fillStyle = '#151719'
  g.fillRect(0, 0, canvas.width, canvas.height)
  g.fillStyle = '#fff5ea'
  g.font = '600 26px sans-serif'
  g.fillText(film.title, margin, 49, canvas.width - 320)
  g.textAlign = 'right'
  g.fillStyle = '#f1a67b'
  g.font = '14px monospace'
  g.fillText(
    count + ' TAKES   /   ' + (film.frames / film.fps).toFixed(2) + ' s   /   ' + film.fps + ' FPS',
    canvas.width - margin,
    48,
  )
  g.textAlign = 'left'
  for (const [i, s] of film.shots.entries()) {
    const x = margin + (i % cols) * (width + gap),
      y = 80 + Math.floor(i / cols) * tile
    await renderer.draw(s.start + Math.floor(s.frames / 2))
    const scale = Math.min(width / film.width, height / film.height)
    g.fillStyle = '#0d0e10'
    g.fillRect(x, y, width, height)
    const w = film.width * scale,
      h = film.height * scale
    g.drawImage(renderer.canvas, x + (width - w) / 2, y + (height - h) / 2, w, h)
    g.fillStyle = '#ffac7d'
    g.font = 'bold 15px monospace'
    g.fillText(String(i + 1).padStart(2, '0') + '   ' + s.id, x, y + height + 25, width - 200)
    g.fillStyle = '#acb6bd'
    g.textAlign = 'right'
    g.font = '14px monospace'
    g.fillText(
      (s.start / film.fps).toFixed(2) + ' – ' + ((s.start + s.frames) / film.fps).toFixed(2) + ' s',
      x + width,
      y + height + 25,
    )
    g.textAlign = 'left'
    g.fillStyle = '#ede9e6'
    g.font = '16px sans-serif'
    g.fillText(s.beat ?? s.scene, x, y + height + 52, width)
  }
  return canvas.toDataURL()
}
