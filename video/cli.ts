import { createServer } from 'node:http'
import { once } from 'node:events'
import {
  realpathSync,
  readFileSync,
  existsSync,
  mkdirSync,
  writeFileSync,
  createReadStream,
  mkdtempSync,
  rmSync,
  linkSync,
} from 'node:fs'
import { spawn, execFileSync } from 'node:child_process'
import { resolve, join, dirname } from 'node:path'
import { parseArgs } from 'node:util'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { compile, Diagnostic, type Film } from './compiler.ts'
import { cache, prepare } from './plates.ts'

const dir = import.meta.dirname
const usage = `VideoDSL v1
  npm run film -- guide
  npm run film -- check script.film [--json]
  npm run film -- compile script.film [-o film.json]
  npm run film -- studio script.film [--port 4173]
  npm run film -- still script.film --frame 24 -o frame.png
  npm run film -- render script.film -o movie.mp4 [--audio mix.wav]
  npm run film -- plate 503 [--cpp]`

function modelFiles(input: string, film: Film) {
  const files = new Map<string, string>()
  const root = join(dirname(resolve(input)), 'assets')
  for (const a of film.scenes.flatMap((s) => s.actors)) {
    if (!a.file) continue
    const path = join(root, a.file)
    if (!existsSync(path) || dirname(realpathSync(path)) !== realpathSync(root))
      throw Error('Missing or external model: ' + path)
    files.set('/assets/' + a.file, path)
  }
  return files
}
async function serve(source: string, port: number, files: Map<string, string>) {
  const js = (
    await build({
      entryPoints: [join(dir, 'studio.ts')],
      write: false,
      bundle: true,
      platform: 'browser',
      target: 'es2022',
    })
  ).outputFiles[0].contents
  const html = readFileSync(join(dir, 'studio.html'))
  const server = createServer((req, res) => {
    const path = req.url ?? ''
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' blob: data:; connect-src 'self' blob: data:; style-src 'unsafe-inline'; frame-ancestors 'none'",
    )
    const send = (type: string, body: string | Uint8Array) => {
      res.setHeader('Content-Type', type + ';charset=utf-8')
      res.end(body)
    }
    if (req.headers.host !== host) {
      res.writeHead(403).end()
      return
    }
    if (path === '/') return send('text/html', html)
    if (path === '/studio.js') return send('text/javascript', js)
    if (path === '/source') return send('text/plain', source)
    const model = files.get(path)
    if (model) {
      res.setHeader('Content-Type', 'model/gltf-binary')
      createReadStream(model)
        .on('error', () => res.destroy())
        .pipe(res)
      return
    }
    const m = /^\/plate\/(\d{1,3})\/(\d{1,3})\.jpg$/.exec(path)
    if (m) {
      const file = join(cache, m[1], m[2] + '.jpg')
      if (existsSync(file)) {
        res.setHeader('Content-Type', 'image/jpeg')
        createReadStream(file)
          .on('error', () => res.destroy())
          .pipe(res)
        return
      }
    }
    res.writeHead(404).end()
  })
  server.listen(port, '127.0.0.1')
  await once(server, 'listening')
  const addr = server.address()
  if (!addr || typeof addr === 'string') throw Error('Could not bind HTTP server')
  const host = '127.0.0.1:' + addr.port
  return {
    url: 'http://' + host + '/',
    close() {
      server.close()
      server.closeAllConnections()
    },
  }
}

async function exportFilm(
  source: string,
  film: Film,
  files: Map<string, string>,
  out: string,
  still?: number,
  audio?: string,
) {
  const app = await serve(source, 0, files)
  let tmp: string | undefined
  try {
    tmp = mkdtempSync(join(dirname(out), '.video-'))
    const mp4 = join(tmp, 'film.mp4')
    const browser = await chromium.launch({
      channel: existsSync(chromium.executablePath()) ? undefined : 'chrome',
      args: ['--enable-unsafe-swiftshader'],
    })
    try {
      const page = await browser.newPage()
      page.on('pageerror', (e) => console.error(e.message))
      await page.goto(app.url + '#export')
      const image = async (f: number) =>
        Buffer.from(
          await page.evaluate(async (n) => {
            await window.renderFrame(n)
            return document.querySelector('canvas')!.toDataURL('image/png').split(',')[1]
          }, f),
          'base64',
        )
      if (still !== undefined) {
        writeFileSync(out, await image(still), { flag: 'wx' })
        return
      }
      const args = [
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'image2pipe',
        '-framerate',
        String(film.fps),
        '-vcodec',
        'png',
        '-i',
        'pipe:0',
      ]
      if (audio)
        args.push(
          '-i',
          resolve(audio),
          '-map',
          '0:v:0',
          '-map',
          '1:a:0',
          '-af',
          'apad',
          '-shortest',
          '-c:a',
          'aac',
        )
      args.push('-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '16', '-movflags', '+faststart', mp4)
      const proc = spawn('ffmpeg', args, { stdio: ['pipe', 'ignore', 'inherit'] })
      const done = new Promise<number | null>((ok, bad) => {
        proc.once('error', bad)
        proc.once('close', ok)
      })
      let failed: Error | undefined
      done.catch((e) => {
        failed = e
      })
      proc.stdin.on('error', (e) => {
        failed = e
      })
      try {
        for (let f = 0; f < film.frames; f++) {
          const png = await image(f)
          if (failed) throw failed
          await new Promise<void>((ok, bad) => proc.stdin.write(png, (e) => (e ? bad(e) : ok())))
          if ((f + 1) % film.fps === 0) console.error(f + 1 + ' / ' + film.frames)
        }
        proc.stdin.end()
        if ((await done) !== 0) throw Error('FFmpeg could not encode the movie')
      } finally {
        if (proc.exitCode === null) proc.kill()
      }
      const meta = JSON.parse(
        execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', mp4], { encoding: 'utf8' }),
      ).streams
      const v = meta[0]
      if (
        Number(v.nb_frames) !== film.frames ||
        v.width !== film.width ||
        v.height !== film.height ||
        v.r_frame_rate !== film.fps + '/1' ||
        (audio && !meta.some((s: { codec_type: string }) => s.codec_type === 'audio'))
      )
        throw Error('Encoded video failed verification')
      linkSync(mp4, out)
    } finally {
      await browser.close()
    }
  } finally {
    app.close()
    if (tmp) rmSync(tmp, { recursive: true, force: true })
  }
}

async function main() {
  const {
    values,
    positionals: [cmd, input, ...extra],
  } = parseArgs({
    allowPositionals: true,
    options: {
      json: { type: 'boolean' },
      cpp: { type: 'boolean' },
      frame: { type: 'string' },
      port: { type: 'string' },
      audio: { type: 'string' },
      output: { type: 'string', short: 'o' },
      help: { type: 'boolean' },
    },
  })
  if (cmd === 'guide') return console.log(readFileSync(join(dir, '../skills/video-dsl/SKILL.md'), 'utf8'))
  if (values.help || !cmd) return console.log(usage)
  if (!input || extra.length || !['check', 'compile', 'plate', 'studio', 'render', 'still'].includes(cmd))
    throw Error(usage)
  const allowed: Record<string, string[]> = {
    plate: ['cpp'],
    compile: ['output'],
    studio: ['port'],
    check: ['json'],
    render: ['output', 'audio'],
    still: ['frame', 'output'],
  }
  for (const flag of Object.keys(values))
    if (!allowed[cmd].includes(flag)) throw Error('Unsupported option --' + flag + ' for ' + cmd)
  if (cmd === 'plate') return prepare(Number(input), values.cpp)
  if (cmd === 'studio' && values.port && !/^\d+$/.test(values.port)) throw Error('Expected a port number')
  if (cmd === 'render' && values.audio && !existsSync(values.audio))
    throw Error('Missing audio: ' + values.audio)
  const source = readFileSync(input, 'utf8'),
    film = compile(source),
    out = values.output
  const files = modelFiles(input, film)
  if (cmd === 'check') {
    const info = {
      ok: true,
      title: film.title,
      frames: film.frames,
      fps: film.fps,
      seconds: film.frames / film.fps,
      shots: film.shots.map(({ id, start, frames, from, scene }) => ({ id, start, frames, from, scene })),
    }
    return console.log(
      values.json
        ? JSON.stringify(info)
        : film.title +
            ' · ' +
            info.shots.length +
            ' shots · ' +
            info.frames +
            ' frames · ' +
            info.seconds +
            's',
    )
  }
  if (out) {
    const ext = cmd === 'still' ? '.png' : cmd === 'render' ? '.mp4' : '.json'
    if (!out.endsWith(ext)) throw Error('Output must end in ' + ext)
    if (existsSync(out)) throw Error('Output exists. Choose a new path: ' + out)
    mkdirSync(dirname(out), { recursive: true })
  }
  if (cmd === 'compile') {
    const ir = JSON.stringify(film, null, 2)
    if (out) writeFileSync(out, ir + '\n', { flag: 'wx' })
    else console.log(ir)
    return
  }
  for (const shot of film.shots) if (shot.plate) prepare(shot.plate.style)
  if (cmd === 'studio') {
    const app = await serve(source, Number(values.port ?? 4173), files)
    console.log('VideoDSL Studio  ' + app.url)
    return
  }
  if (!out) throw Error('Specify a new output file with -o')
  const f = Number(values.frame ?? 0)
  if (cmd === 'still' && (!Number.isInteger(f) || f < 0 || f >= film.frames))
    throw Error('Frame outside film')
  await exportFilm(source, film, files, out, cmd === 'still' ? f : undefined, values.audio)
  console.log(out)
}

main().catch((e) => {
  const line = e instanceof Diagnostic ? e.line : undefined
  if (process.argv.includes('--json')) console.log(JSON.stringify({ ok: false, line, message: e.message }))
  else console.error((line ? 'Line ' + line + ': ' : '') + e.message)
  process.exitCode = 1
})
