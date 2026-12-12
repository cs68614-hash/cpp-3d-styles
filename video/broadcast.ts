import type { Shot } from './compiler.ts'

export function drawScore(
  ctx: CanvasRenderingContext2D,
  score: NonNullable<Shot['score']>,
  frame: number,
  fps: number,
  w: number,
  h: number,
) {
  ctx.save()
  const unit = Math.min(w / 16, h / 9)
  ctx.scale(unit, unit)
  ctx.translate(0.46, 0.41)
  const right = w / unit - 0.92
  const seconds = (score.remaining - frame) / fps
  const accent = seconds <= 1 ? '#ff5351' : '#d6ff43'
  ctx.fillStyle = '#061322ee'
  ctx.beginPath()
  ctx.roundRect(0, 0, 2.69, 0.72, 0.14)
  ctx.roundRect(right - 1.87, 0, 1.87, 0.72, 0.14)
  ctx.fill()
  ctx.fillStyle = accent
  ctx.beginPath()
  ctx.arc(0.29, 0.36, 0.078, 0, 2 * Math.PI)
  ctx.fill()
  ctx.font = '900 .35px "Helvetica Neue",sans-serif'
  ctx.fillText(score.active + ' / ' + score.total, 1.01, 0.375, 1.12)
  ctx.fillStyle = 'white'
  ctx.font = '800 .25px "PingFang SC",sans-serif'
  ctx.fillText('队伍', 2.09, 0.375)
  ctx.font = 'bold .37px Menlo,monospace'
  ctx.fillText(seconds.toFixed(2).padStart(5, '0'), right - 0.94, 0.375, 1.48)
  ctx.restore()
}

export function drawPunch(
  ctx: CanvasRenderingContext2D,
  title: Shot['titles'][number],
  frame: number,
  fps: number,
  w: number,
  h: number,
) {
  ctx.save()
  const t = (frame - title.start) / fps
  const size = title.size * h
  const scale = 1 - 0.38 * Math.exp(-15 * t) * Math.cos(29 * t)
  ctx.globalAlpha = Math.min(1, (title.end - frame) / (fps * 0.1))
  ctx.translate(title.x * w, title.y * h)
  ctx.scale(scale, scale)
  ctx.transform(1, 0, -0.07, 1, 0, 0)
  ctx.font = '1000 ' + size + 'px "Arial Black", "PingFang SC",sans-serif'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#08101c'
  ctx.lineWidth = size * 0.15
  ctx.shadowOffsetY = size * 0.065
  ctx.shadowColor = '#050815'
  ctx.strokeText(title.text, 0, 0, w * 0.85)
  ctx.shadowColor = 'transparent'
  ctx.fillStyle = title.color
  ctx.fillText(title.text, 0, 0, w * 0.85)
  ctx.restore()
}
