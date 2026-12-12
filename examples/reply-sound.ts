// Original stereo effects for reply.film. No audio assets or network needed.
// Run node examples/reply-sound.ts out/reply.wav before rendering with --audio.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { project } from '../video/director.ts'

const { film } = project(readFileSync(new URL('reply.film', import.meta.url), 'utf8'))
const rate = 48000,
  duration = film.frames / film.fps,
  samples = Math.round(rate * duration)
const path = process.argv[2] ?? 'out/reply.wav'
const audio = new Float32Array(samples * 2)
const tau = Math.PI * 2
let seed = 569
const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
const clamp = (t: number) => Math.max(0, Math.min(t, 1))
const attacks = film.scenes[0]
  .beams!.find((b) => b.anchor === 'radio')!
  .flashes.map(([a, b]) => [a / film.fps, b / film.fps])
const swells = [0.96, 3.3, 6.52, 9.84, 11.45, 14.78, 18.37]
for (const side of [0, 1]) {
  let deep = 0,
    low = 0,
    mid = 0,
    air = 0,
    gust = 0
  const at = (t: number) => Math.round(t * rate) * 2 + side
  for (let i = 0; i < samples; i++) {
    const t = i / rate,
      white = random() * 2 - 1
    deep += 0.004 * (white - deep)
    low += 0.017 * (white - low)
    mid += 0.079 * (white - mid)
    air += 0.41 * (white - air)
    gust += 0.00012 * (white - gust)
    let surf = 0
    for (const crest of swells) {
      const a = t - crest - side * 0.13
      surf += Math.exp(-Math.abs(a) * (a < 0 ? 4.3 : 1.32))
    }
    const near = clamp((t - 10.3) * 1.5) * clamp(15.9 - t)
    const wind = 0.72 + 0.21 * Math.cos(t * 1.42) + 4.1 * gust
    const ocean =
      deep * (0.66 + 0.31 * wind) +
      (low - deep) * (0.17 + 0.42 * surf) +
      (mid - low) * (0.032 + 0.119 * surf)
    const rain = (white - air) * (0.011 + 0.009 * near + 0.008 * wind)
    const diesel =
      (0.005 + near * 0.017) *
      Math.sin(tau * t * 43 + 0.5 * Math.sin(21 * t)) *
      (1 + 0.29 * Math.sin(t * 38.7))
    audio[i * 2 + side] = ocean + rain + diesel
  }
  // Uneven isolated impacts above the stereo rain bed.
  for (let j = 0; j < 8200; j++) {
    const offset = at(random() * duration)
    const t0 = offset / (2 * rate)
    const detail = 0.19 + 0.41 * clamp(t0 - 10) * clamp(16 - t0)
    const freq = 490 + random() ** 2 * 5900,
      amp = detail * (0.008 + 0.052 * random() ** 5)
    for (let i = 0; i < 1024 && offset + 2 * i < audio.length; i++) {
      const t = i / rate
      audio[offset + 2 * i] += amp * Math.exp(-t * 420) * Math.sin(tau * freq * t * (0.96 + 8 * t))
    }
  }
  // Pressure build-up, slightly detuned pipes, and staggered returns from the rocks.
  function horn(start: number, len: number, freq: number, level: number) {
    for (let i = 0; i < (len + 1.7) * rate; i++) {
      const t = i / rate
      const p = tau * freq * (t - 0.006 * (1 - Math.exp(-17 * t))) + 0.14 * Math.sin(32 * t) + side * 0.11
      const env = (1 - Math.exp(-23 * t)) * Math.exp(-Math.max(0, t - len) * 8)
      const tone =
        Math.sin(p) +
        0.56 * Math.sin(1.006 * p) +
        0.37 * Math.sin(2.014 * p) +
        0.17 * Math.sin(3.01 * p) +
        0.078 * Math.sin(5 * p)
      const signal = tone * level * env * (0.94 + 0.06 * random())
      for (const [delay, gain] of [
        [0, 1],
        [0.238 + side * 0.032, 0.21],
        [0.403 - side * 0.027, 0.107],
        [0.682 + side * 0.011, 0.059],
      ]) {
        const k = at(start + delay) + 2 * i
        if (k < audio.length) audio[k] += signal * gain
      }
    }
  }
  horn(2.07, 1.62, 94, 0.073 - side * 0.014)
  horn(8.31, 1.22, 94, 0.081 - side * 0.015)
  for (const [start, end] of attacks) horn(start + 0.09, end - start, 156, 0.078 + side * 0.014)
}
const wav = Buffer.alloc(44 + audio.length * 2)
wav.write('RIFF')
wav.writeUInt32LE(wav.length - 8, 4)
wav.write('WAVEfmt ', 8)
wav.writeUInt32LE(16, 16)
wav.writeUInt16LE(1, 20)
wav.writeUInt16LE(2, 22)
wav.writeUInt32LE(rate, 24)
wav.writeUInt32LE(rate * 4, 28)
wav.writeUInt16LE(4, 32)
wav.writeUInt16LE(16, 34)
wav.write('data', 36)
wav.writeUInt32LE(wav.length - 44, 40)
audio.forEach((v, i) => {
  const t = i / (2 * rate)
  wav.writeInt16LE(
    Math.round(30400 * Math.tanh(v * 1.43) * clamp(t * 2.1) * clamp((duration - t) / 1.18)),
    44 + i * 2,
  )
})
mkdirSync(dirname(path), { recursive: true })
writeFileSync(path, wav, { flag: 'wx' })
console.log(path)
