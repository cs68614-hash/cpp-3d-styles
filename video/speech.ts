import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { join } from 'node:path'
import { readFile, writeFile } from 'node:fs/promises'
import type { Film } from './compiler.ts'

const run = promisify(execFile)
const rate = 24000
export function dialogue(film: Film) {
  return film.shots.flatMap((shot) =>
    (shot.lines ?? []).map((line) => ({
      ...line,
      start: Math.round(((shot.start + line.start) * rate) / film.fps),
      end: Math.round(((shot.start + line.end) * rate) / film.fps),
    })),
  )
}

// Voices are selected from the installed macOS list, never supplied as shell commands.
// Write a mono WAV at absolute sample offsets to avoid accumulating rounding error.
export async function dub(film: Film, folder: string) {
  if (process.platform !== 'darwin')
    throw Error('Local Mandarin speech requires macOS. Use --audio mix.wav on other systems.')
  const cues = dialogue(film)
  if (!cues.length) throw Error('Add dialogue before enabling Mandarin speech')
  const { stdout } = await run('/usr/bin/say', ['-v', '?'])
  const names = stdout.split('\n').flatMap((s) => s.match(/^(.+?)\s+zh_CN\s/)?.[1].trim() ?? [])
  const options = ['Flo', 'Eddy', 'Tingting', 'Reed']
    .map((prefix) => names.find((v) => v.startsWith(prefix)))
    .filter((v): v is string => !!v)
  if (!options.length) throw Error('Install a Mandarin system voice in macOS settings')
  const pcm = Buffer.alloc(Math.ceil((film.frames * rate) / film.fps) * 2)
  const cast = [...new Set(cues.map((c) => c.actor))]
  const text = join(folder, 'line.txt'),
    sound = join(folder, 'line.aiff'),
    raw = join(folder, 'line.pcm')
  for (const cue of cues) {
    const voice = options[cast.indexOf(cue.actor) % options.length]
    await writeFile(text, cue.text.replace(/[\[\]]/g, ''))
    await run('/usr/bin/say', ['-v', voice, '-r', '185', '-o', sound, '-f', text])
    const info = await run('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'csv=p=0',
      sound,
    ])
    const speed = Math.max(1, ((Number(info.stdout.trim()) * rate) / (cue.end - cue.start)) * 1.015)
    if (!Number.isFinite(speed) || speed > 1.85)
      throw Error('Allow more time for ' + cue.actor + ' to speak: ' + cue.text)
    await run('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-i',
      sound,
      '-af',
      'atempo=' + speed + ',highpass=f=85,alimiter=limit=0.93:level=false',
      '-ar',
      String(rate),
      '-ac',
      '1',
      '-f',
      's16le',
      raw,
    ])
    const samples = await readFile(raw)
    samples.copy(pcm, cue.start * 2, 0, Math.min(samples.length, (cue.end - cue.start) * 2))
  }
  const out = join(folder, 'dialogue.wav')
  await writeFile(raw, pcm)
  await run('ffmpeg', ['-v', 'error', '-y', '-f', 's16le', '-ar', String(rate), '-ac', '1', '-i', raw, out])
  return out
}
