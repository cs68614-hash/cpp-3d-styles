import { bundled, materials, models, environments } from './library.ts'
import { reverse, importVideo } from './reverse.ts'
import { framingCheck } from './framing.ts'
import { dub } from './speech.ts'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { pipeline } from 'node:stream/promises'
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
import { project } from './director.ts'
import { assetNames, Diagnostic, type Film } from './compiler.ts'
import { cache, prepare } from './plates.ts'

const dir = import.meta.dirname
const usage = `VideoDSL v1
  npm run film -- guide
  npm run film -- materials [--json]
  npm run film -- assets [--json]
  npm run film -- reverse video.mp4 -o new-directory [--mode auto|cradle|layout] [--verify] [--no-vision] [--json]
  npm run film -- plan script.story [-o draft.director]
  npm run film -- lower script.director [-o script.film]
  npm run film -- board script.director -o board.png
  npm run film -- check script.film [--json]
  npm run film -- compile script.film [-o film.json]
  npm run film -- studio script.film [--port 4173] [--audio mix.wav]
  npm run film -- still script.film --frame 24 -o frame.png
  npm run film -- render script.film -o movie.mp4 [--audio mix.wav | --voices]
  npm run film -- plate 503 [--cpp]`

function projectFiles(input: string, film: Film) {
  const files = new Map<string, string>()
  const root = join(dirname(resolve(input)), 'assets')
  const stock = join(dir, 'assets')
  for (const { id } of [...materials, ...models]) {
    const preview = id + '.jpg'
    files.set('/previews/' + preview, join(dir, 'previews', preview))
  }
  for (const name of bundled) {
    const path = join(stock, name)
    if (existsSync(path) && dirname(realpathSync(path)) === realpathSync(stock))
      files.set('/assets/' + name, path)
  }
  for (const scene of film.scenes)
    for (const name of assetNames(scene)) {
      if (files.has('/assets/' + name)) continue
      const path = join(root, name)
      if (!existsSync(path) || dirname(realpathSync(path)) !== realpathSync(root))
        throw Error(
          (name.endsWith('.glb') ? 'Missing or external model: ' : 'Missing or external asset: ') + path,
        )
      files.set('/assets/' + name, path)
    }
  return files
}
// The preview endpoint only accepts a same-origin script, never paths, commands or build requests.
// The nested headless renderer serves assets read-only and cannot start another export.
async function downloadMovie(
  req: IncomingMessage,
  res: ServerResponse,
  files: Map<string, string>,
  track?: string,
) {
  const buffers: Buffer[] = []
  let bytes = 0
  for await (const chunk of req) {
    bytes += chunk.length
    if (bytes > 4 * 1024 * 1024) {
      res.writeHead(413).end('Script exceeds 4 MiB')
      return
    }
    buffers.push(chunk)
  }
  const source = Buffer.concat(buffers).toString('utf8')
  const { film } = project(source)
  for (const world of film.scenes)
    for (const name of assetNames(world)) {
      if (!files.has('/assets/' + name)) throw Error('Restart Studio with the source that declares ' + name)
    }
  for (const shot of film.shots) {
    if (shot.plate && !existsSync(join(cache, String(shot.plate.style), '143.jpg')))
      throw Error('Prepare plate ' + shot.plate.style + ' first')
  }
  const folder = mkdtempSync(join(tmpdir(), 'videodsl-'))
  try {
    const path = join(folder, 'render.mp4')
    const audible =
      req.headers['x-mandarin'] === '1' || req.headers['x-soundtrack'] === '1' || req.url === '/speech'
    let mix = audible ? (track ?? (await dub(film, folder))) : undefined
    if (track && req.url === '/speech') {
      // Preview the startup track with the exact trim and silence used by MP4 export.
      mix = join(folder, 'mix.wav')
      const proc = spawn(
        'ffmpeg',
        [
          '-v',
          'error',
          '-i',
          resolve(track),
          '-vn',
          '-af',
          'apad',
          '-t',
          String(film.frames / film.fps),
          '-ar',
          '48000',
          '-ac',
          '2',
          mix,
        ],
        { stdio: 'ignore' },
      )
      if ((await once(proc, 'close'))[0] !== 0) throw Error('Cannot decode the supplied soundtrack')
    }
    if (req.url === '/speech' && mix) {
      res.writeHead(200, { 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store' })
      await pipeline(createReadStream(mix), res)
      return
    }
    await exportFilm(source, film, files, path, undefined, mix, false, res)
    if (res.destroyed) return
    res.writeHead(200, {
      'Content-Type': 'video/mp4',
      'Content-Disposition': 'attachment; filename="render.mp4"',
      'Cache-Control': 'no-store',
    })
    await pipeline(createReadStream(path), res)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

async function serve(
  source: string,
  port: number,
  files: Map<string, string>,
  allowExport = false,
  track?: string,
) {
  let rendering = false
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
      "default-src 'self'; media-src 'self' blob:; img-src 'self' blob: data:; connect-src 'self' blob: data:; style-src 'unsafe-inline'; frame-ancestors 'none'",
    )
    const send = (type: string, body: string | Uint8Array) => {
      res.setHeader('Content-Type', type + ';charset=utf-8')
      res.end(body)
    }
    if (req.headers.host !== host) {
      res.writeHead(403).end()
      return
    }
    if ((path === '/render' || path === '/speech' || path === '/reverse') && allowExport) {
      if (
        req.method !== 'POST' ||
        req.headers.origin !== 'http://' + host ||
        req.headers['content-type'] !==
          (path === '/reverse' ? 'application/octet-stream' : 'application/x-videodsl')
      ) {
        res.writeHead(403).end()
        return
      }
      if (rendering) {
        res.writeHead(409).end('Another export is running')
        return
      }
      rendering = true
      void (path === '/reverse' ? importVideo(req, res) : downloadMovie(req, res, files, track))
        .catch((err) => {
          if (!res.headersSent)
            res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' }).end(err.message)
        })
        .finally(() => {
          rendering = false
        })
      return
    }
    if (path === '/')
      return send(
        'text/html',
        html
          .toString()
          .replace(
            'data-voices="no"',
            track
              ? 'data-voices="track"'
              : process.platform === 'darwin'
                ? 'data-voices="yes"'
                : 'data-voices="no"',
          ),
      )
    if (path === '/studio.js') return send('text/javascript', js)
    if (path === '/source') return send('text/plain', source)
    const model = files.get(path)
    if (model) {
      const mime: Record<string, string> = {
        glb: 'model/gltf-binary',
        hdr: 'image/vnd.radiance',
        png: 'image/png',
        jpg: 'image/jpeg',
        jpeg: 'image/jpeg',
        webp: 'image/webp',
      }
      res.setHeader('Content-Type', mime[model.split('.').pop()!] ?? 'application/octet-stream')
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
  board = false,
  client?: ServerResponse,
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
      let renderError = ''
      page.on('pageerror', (e) => {
        renderError = e.message
      })
      page.on('console', (m) => {
        if (m.type() === 'error' && /Shader Error|VALIDATE_STATUS|GL_INVALID/.test(m.text()))
          renderError = m.text()
      })
      const checkGL = () => {
        if (renderError) throw Error(renderError)
      }
      await page.goto(app.url + '#export')
      const image = async (f: number) => {
        const buf = Buffer.from(
          await page.evaluate(async (n) => {
            await window.renderFrame(n)
            return document.querySelector('canvas')!.toDataURL('image/png').split(',')[1]
          }, f),
          'base64',
        )
        checkGL()
        return buf
      }
      if (board) {
        const picture = await page.evaluate(async () => await window.renderBoard())
        checkGL()
        writeFileSync(out, Buffer.from(picture.split(',')[1], 'base64'), { flag: 'wx' })
        return
      }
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
          if (client?.destroyed) throw Error('Export cancelled')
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
      verify: { type: 'boolean' },
      mode: { type: 'string' },
      'no-vision': { type: 'boolean' },
      voices: { type: 'boolean' },
      cpp: { type: 'boolean' },
      frame: { type: 'string' },
      port: { type: 'string' },
      audio: { type: 'string' },
      output: { type: 'string', short: 'o' },
      help: { type: 'boolean' },
    },
  })
  if (cmd === 'reverse' && !values.help) {
    if (
      !input ||
      !values.output ||
      extra.length ||
      Object.keys(values).some((k) => !['mode', 'output', 'verify', 'no-vision', 'json'].includes(k))
    )
      throw Error(usage)
    const result = await reverse(input, values.output, values, (source, film, out) =>
      exportFilm(source, film, projectFiles(out, film), out),
    )
    return console.log(values.json ? JSON.stringify(result) : JSON.stringify(result, null, 2))
  }
  if (cmd === 'materials' || cmd === 'assets') {
    if (input || Object.keys(values).some((k) => k !== 'json')) throw Error(usage)
    const info = {
      providers: [
        ...new Set([...materials, ...(cmd === 'assets' ? models : [])].map((item) => item.provider)),
      ],
      ...(cmd === 'materials' ? { license: 'CC0' } : {}),
      materials,
      environment: 'coastal_rocks.hdr',
      environments,
      ...(cmd === 'assets' ? { models } : {}),
    }
    return console.log(
      values.json
        ? JSON.stringify(info)
        : [
            'Poly Haven · ambientCG · CC0 · 1K / 2K',
            ...materials.map((m) => m.command + ' · ' + m.name),
            ...environments.map((e) => e.command),
            ...(cmd === 'assets'
              ? models.map(
                  (m) => m.command + ' · ' + m.name + ' · ' + m.meters.join(' × ') + ' m · ' + m.provider,
                )
              : []),
          ].join('\n'),
    )
  }
  if (cmd === 'guide') return console.log(readFileSync(join(dir, '../skills/video-dsl/SKILL.md'), 'utf8'))
  if (values.help || !cmd) return console.log(usage)
  if (
    !input ||
    extra.length ||
    !['plan', 'board', 'lower', 'check', 'compile', 'plate', 'studio', 'render', 'still'].includes(cmd)
  )
    throw Error(usage)
  const allowed: Record<string, string[]> = {
    plan: ['output'],
    lower: ['output'],
    board: ['output'],
    plate: ['cpp'],
    compile: ['output'],
    studio: ['port', 'audio'],
    check: ['json'],
    render: ['output', 'audio', 'voices'],
    still: ['frame', 'output'],
  }
  for (const flag of Object.keys(values))
    if (!allowed[cmd].includes(flag)) throw Error('Unsupported option --' + flag + ' for ' + cmd)
  if (cmd === 'plate') return prepare(Number(input), values.cpp)
  if (cmd === 'studio' && values.port && !/^\d+$/.test(values.port)) throw Error('Expected a port number')
  if (values.audio && !existsSync(values.audio)) throw Error('Missing audio: ' + values.audio)
  const source = readFileSync(input, 'utf8'),
    { film, script, plan } = project(source),
    out = values.output
  if (cmd === 'plan') {
    if (!plan) throw Error('plan requires a .story dialogue script')
    if (out) {
      if (!out.endsWith('.director')) throw Error('Use a .director output')
      mkdirSync(dirname(out), { recursive: true })
      writeFileSync(out, plan, { flag: 'wx' })
    } else process.stdout.write(plan)
    return
  }
  const files = cmd === 'lower' ? new Map<string, string>() : projectFiles(input, film)
  if (cmd === 'check') {
    const info = {
      ok: true,
      framing: framingCheck(film),
      title: film.title,
      frames: film.frames,
      fps: film.fps,
      seconds: film.frames / film.fps,
      shots: film.shots.map(({ id, start, frames, from, scene, beat }) => ({
        id,
        start,
        frames,
        from,
        scene,
        beat,
      })),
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
            's' +
            (info.framing.warnings.length
              ? ' · ' + info.framing.warnings.length + ' framing warnings, see --json'
              : ''),
    )
  }
  if (out) {
    const ext =
      cmd === 'lower'
        ? '.film'
        : cmd === 'still' || cmd === 'board'
          ? '.png'
          : cmd === 'render'
            ? '.mp4'
            : '.json'
    if (!out.endsWith(ext)) throw Error('Output must end in ' + ext)
    if (existsSync(out)) throw Error('Output exists. Choose a new path: ' + out)
    mkdirSync(dirname(out), { recursive: true })
  }
  if (cmd === 'lower') {
    if (out) writeFileSync(out, script, { flag: 'wx' })
    else process.stdout.write(script)
    return
  }
  if (cmd === 'compile') {
    const ir = JSON.stringify(film, null, 2)
    if (out) writeFileSync(out, ir + '\n', { flag: 'wx' })
    else console.log(ir)
    return
  }
  for (const shot of film.shots) if (shot.plate) prepare(shot.plate.style)
  if (cmd === 'studio') {
    const app = await serve(source, Number(values.port ?? 4173), files, true, values.audio)
    console.log('VideoDSL Studio  ' + app.url)
    return
  }
  if (!out) throw Error('Specify a new output file with -o')
  const f = Number(values.frame ?? 0)
  if (cmd === 'still' && (!Number.isInteger(f) || f < 0 || f >= film.frames))
    throw Error('Frame outside film')
  if (values.voices && values.audio) throw Error('Use either --audio or --voices')
  const voiceDir = values.voices ? mkdtempSync(join(tmpdir(), 'dub-')) : undefined
  try {
    const track = voiceDir ? await dub(film, voiceDir) : values.audio
    await exportFilm(source, film, files, out, cmd === 'still' ? f : undefined, track, cmd === 'board')
  } finally {
    if (voiceDir) rmSync(voiceDir, { recursive: true, force: true })
  }
  console.log(out)
}

main().catch((e) => {
  const line = e instanceof Diagnostic ? e.line : undefined
  if (process.argv.includes('--json')) console.log(JSON.stringify({ ok: false, line, message: e.message }))
  else console.error((line ? 'Line ' + line + ': ' : '') + e.message)
  process.exitCode = 1
})
