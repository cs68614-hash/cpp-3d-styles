// All cues are scheduled from the edit. Voices use the local system synthesizer.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, readFileSync, existsSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { compile } from '../video/compiler.ts'

const paths = process.argv.slice(2).filter((s) => s !== '--instrumental')
const film = compile(readFileSync(paths[1] ?? new URL('ring.film', import.meta.url), 'utf8'))
const path = paths[0] ?? 'out/ring.wav'
if (existsSync(path)) throw Error('Choose a new WAV filename')
mkdirSync(dirname(path), { recursive: true })
const rate = 48000,
  seconds = film.frames / film.fps
const pcm = new Float32Array(Math.round(rate * seconds) * 2)
const { sin, exp, PI, min, max } = Math,
  tau = 2 * PI
let seed = 7117
const noise = () => (seed = (Math.imul(seed, 1664525) + 1013904223) | 0) / 2147483648
function play(time: number, len: number, signal: (t: number, i: number) => number, pan = 0) {
  const start = Math.round(rate * time)
  for (let i = 0; i < len * rate && i + start < pcm.length / 2; i++) {
    if (start + i < 0) continue
    const a = signal(i / rate, i) * min(1, i / 70, (len * rate - i) / 220)
    pcm[2 * (start + i)] += a * (1 - pan)
    pcm[2 * (start + i) + 1] += a * (1 + pan)
  }
}
function chime(at: number, f: number, volume: number, pan = 0) {
  play(at, 0.68, (t) => volume * exp(-6 * t) * (sin(tau * f * t) + 0.32 * sin(tau * f * 2.008 * t)), pan)
}
function boom(at: number) {
  play(
    at,
    0.85,
    (t) =>
      0.32 * exp(-4 * t) * sin(tau * (43 * t + 4 * (1 - exp(-22 * t)))) + 0.19 * noise() * exp(-38 * t),
  )
}
const victory = film.shots.at(-1)!.start / film.fps
for (let b = 0; b < seconds * 2; b++) {
  const at = b / 2
  if (at >= victory - 2 && at < victory) continue
  const root = at >= victory ? 65.406 : [55, 55, 65.406, 49][Math.floor(b / 4) % 4]
  play(at, 0.39, (t) => 0.23 * exp(-10 * t) * sin(tau * (54 * t + 2.4 * (1 - exp(-53 * t)))))
  if (b % 2) play(at, 0.18, (t) => (noise() * 0.15 + sin(188 * tau * t) * 0.09) * exp(-16 * t), -0.12)
  play(at + 0.25, 0.08, (t) => noise() * 0.066 * exp(-36 * t), 0.32)
  for (const offset of [0, 0.375])
    play(
      at + offset,
      0.22,
      (t) =>
        0.085 *
        min(1, t * 90) *
        exp(-7 * t) *
        (sin(tau * root * t) + 0.56 * sin(tau * root * 2 * t) + 0.25 * sin(tau * root * 3 * t)),
    )
  if (b % 4 === 0) chime(at, root * 8, 0.08, -0.25)
}
let last = 0
for (const s of film.shots) {
  const at = s.start / film.fps
  if (s.score?.active !== last || at === victory) boom(at)
  last = s.score?.active ?? 0
  let low = 0
  play(
    at - 0.22,
    0.36,
    (t) => {
      low += 0.14 * (noise() - low)
      return (
        (s.id === 'finish' || s.id === 'cut' || s.id === 'squeeze' ? 0.04 : 0.21) *
        low *
        exp(-100 * (t - 0.22) ** 2)
      )
    },
    0.18,
  )
  if (s.score?.remaining === s.frames) {
    const end = at + s.frames / film.fps
    for (const j of [1, 0.75, 0.5, 0.25]) chime(end - j, j === 0.25 ? 1050 : 700, 0.075)
    play(end - 1, 1, (t) => 0.058 * t * sin(tau * (130 * t + 180 * t * t)))
  }
  if (s.id === 'prize')
    for (let i = 0; i < 5; i++) chime(at + i * 0.085, 880 * 2 ** (i / 6), 0.085, (i - 2) * 0.23)
}
for (const [i, n] of [0, 4, 7, 12, 16, 19, 24].entries())
  chime(victory + i * 0.105, 261.63 * 2 ** (n / 12), 0.128, ((i % 3) - 1) * 0.3)
const folder = mkdtempSync(join(tmpdir(), 'ring-'))
try {
  if (process.platform === 'darwin' && !process.argv.includes('--instrumental')) {
    const voices = execFileSync('say', ['-v', '?'], { encoding: 'utf8' })
    const name =
      voices
        .split('\n')
        .find((v) => v.startsWith('Eddy') && v.includes('zh_CN'))
        ?.split('zh_CN')[0]
        .trim() ?? 'Tingting'
    for (const shot of film.shots) {
      if (!shot.beat) continue
      const file = join(folder, shot.id + '.aiff')
      execFileSync('say', ['-v', name, '-r', '212', '-o', file, '--', shot.beat])
      const dur = Number(
        execFileSync('ffprobe', [
          '-v',
          'error',
          '-show_entries',
          'format=duration',
          '-of',
          'csv=p=0',
          file,
        ]),
      )
      const speed = max(1, dur / (shot.frames / film.fps - 0.08))
      const buf = execFileSync(
        'ffmpeg',
        [
          '-loglevel',
          'error',
          '-i',
          file,
          '-af',
          'atempo=' +
            speed +
            ',highpass=f=95,dynaudnorm=f=60:g=5:p=0.88:m=12:b=1,alimiter=limit=0.89:level=false',
          '-f',
          'f32le',
          '-ac',
          '1',
          '-ar',
          String(rate),
          'pipe:1',
        ],
        { maxBuffer: 8 * 1024 * 1024 },
      )
      const voice = new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4)
      const rms = Math.sqrt(voice.reduce((s, x) => s + x * x, 0) / voice.length)
      play(
        shot.start / film.fps + 0.035,
        min(voice.length / rate, shot.frames / film.fps - 0.04),
        (_, i) => (voice[i] ?? 0) * min(5, 0.19 / max(0.001, rms)),
      )
    }
  }
  for (let i = 0; i < pcm.length; i++)
    pcm[i] = Math.tanh(pcm[i] * 1.22) * 0.8 * min(1, (pcm.length - i) / 24000)
  execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-n',
      '-f',
      'f32le',
      '-ar',
      String(rate),
      '-ac',
      '2',
      '-i',
      'pipe:0',
      '-c:a',
      'pcm_s16le',
      path,
    ],
    { input: Buffer.from(pcm.buffer) },
  )
} finally {
  rmSync(folder, { recursive: true, force: true })
}
