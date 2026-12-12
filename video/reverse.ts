import { execFile } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { project } from './director.ts'
import type { Film } from './compiler.ts'

const run = promisify(execFile)
const dir = import.meta.dirname
const local = join(dir, '../.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')
type Options = { mode?: string; verify?: boolean; 'no-vision'?: boolean }
type Render = (source: string, film: Film, output: string) => Promise<void>

async function analyze(input: string, folder: string, options: Options, refine?: string) {
  const mode = options.mode ?? 'auto'
  if (!['auto', 'layout', 'cradle'].includes(mode)) throw Error('Expected auto, layout or cradle')
  const args = [join(dir, 'inverse/solve.py'), resolve(input), folder, '--mode', mode]
  if (options['no-vision']) args.push('--no-vision')
  if (refine) args.push('--refine', refine)
  try {
    await run(existsSync(local) ? local : 'python3', args, { timeout: 120000 })
  } catch (e) {
    const err = e as { stderr?: string; code?: string; killed?: boolean }
    if (err.code === 'ENOENT' || err.stderr?.includes('ModuleNotFoundError'))
      throw Error('Install the local video importer first with npm run setup:reverse')
    if (err.killed) throw Error('Video analysis timed out. Try a shorter clip.')
    throw Error(err.stderr?.trim().split('\n').at(-1) || 'Video analysis failed')
  }
  const source = readFileSync(join(folder, 'scene.film'), 'utf8')
  const { film } = project(source)
  const data = JSON.parse(readFileSync(join(folder, 'analysis.json'), 'utf8'))
  if (film.frames !== data.video.frames || film.fps !== data.video.fps) throw Error('Inconsistent timeline')
  return { source, film, data }
}

async function compare(input: string, movie: string, film: Film, out?: string) {
  const { width, height, fps } = film
  const filter =
    '[0:v:0]fps=' +
    fps +
    ',scale=' +
    width +
    ':' +
    height +
    ':flags=area:out_color_matrix=bt709,format=yuv420p,setsar=1[v];[1:v:0]scale=in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p[r];[v][r]'
  const args = [
    '-nostdin',
    '-nostats',
    '-hide_banner',
    '-protocol_whitelist',
    'file',
    '-i',
    input,
    '-i',
    movie,
    '-an',
    '-filter_complex',
  ]
  if (out)
    args.push(
      filter + 'hstack=shortest=1',
      '-c:v',
      'libx264',
      '-crf',
      '17',
      '-colorspace',
      'bt709',
      '-movflags',
      '+faststart',
      out,
    )
  else args.push(filter + 'ssim=shortest=1', '-f', 'null', '-')
  const { stderr } = await run('ffmpeg', args, { timeout: 120000 })
  if (out) return 0
  const score = Number(stderr.match(/SSIM .*All:([\d.-]+)/)?.[1])
  if (!Number.isFinite(score)) throw Error('FFmpeg did not report SSIM')
  return score
}

export async function reverse(input: string, output: string, options: Options, render: Render) {
  input = resolve(input)
  output = resolve(output)
  if (existsSync(output)) throw Error('Choose a new output directory')
  mkdirSync(dirname(output), { recursive: true })
  mkdirSync(output)
  try {
    const { source, film, data } = await analyze(input, output, options)
    const verification: { initial?: number; refined?: number; selected?: string; ssim?: number } = {}
    if (options.verify) {
      const movie = join(output, 'render.mp4')
      await render(source, film, movie)
      verification.initial = verification.ssim = await compare(input, movie, film)
      verification.selected = 'initial'
      if (data.mode === 'cradle') {
        const temp = mkdtempSync(join(output, '.fit-'))
        const candidate = await analyze(input, temp, options, output)
        const next = join(temp, 'render.mp4')
        await render(candidate.source, candidate.film, next)
        const score = (verification.refined = await compare(input, next, film))
        if (score > verification.initial) {
          verification.ssim = score
          verification.selected = 'refined'
          for (const file of ['analysis.json', 'scene.film', 'render.mp4'])
            renameSync(join(temp, file), join(output, file))
        }
        rmSync(temp, { recursive: true, force: true })
      }
      await compare(input, movie, film, join(output, 'compare.mp4'))
      writeFileSync(join(output, 'scores.json'), JSON.stringify(verification, null, 2) + '\n')
    }
    return {
      ok: true,
      output,
      mode: data.mode,
      recognizer: data.recognizer,
      frames: film.frames,
      shotStarts: data.shotStarts,
      swing: data.swing,
      ...verification,
    }
  } catch (error) {
    rmSync(output, { recursive: true, force: true })
    throw error
  }
}

export async function importVideo(req: IncomingMessage, res: ServerResponse) {
  const limit = 64 * 1024 * 1024
  const size = Number(req.headers['content-length'])
  if (!Number.isSafeInteger(size) || size <= 0 || size > limit) {
    res.writeHead(413).end('Choose a local video up to 64 MiB')
    return
  }
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk)
  const tmp = mkdtempSync(join(tmpdir(), 'videodsl-input-'))
  try {
    const input = join(tmp, 'input')
    writeFileSync(input, Buffer.concat(chunks))
    const { source, data } = await analyze(input, tmp, {})
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(
      JSON.stringify({
        source,
        mode: data.mode,
        recognizer: data.recognizer,
        shots: data.shotStarts.length,
      }),
    )
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}
