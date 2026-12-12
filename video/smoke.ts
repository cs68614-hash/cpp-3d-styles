// A tiny generated GLB makes the model and animation test independent of external assets.
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'

function glb() {
  const data = Buffer.from(
    new Float32Array([
      -0.6,
      -0.6,
      0,
      0.6,
      -0.6,
      0,
      0,
      0.6,
      0, // one triangle
      0,
      1, // key times
      -1,
      0,
      0,
      1,
      0,
      0,
    ]).buffer,
  )
  const json = JSON.stringify({
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'marker', mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
    materials: [{ emissiveFactor: [1, 0.2, 0.1] }],
    buffers: [{ byteLength: data.length }],
    bufferViews: [
      { buffer: 0, byteLength: 36 },
      { buffer: 0, byteOffset: 36, byteLength: 8 },
      { buffer: 0, byteOffset: 44, byteLength: 24 },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: 3,
        type: 'VEC3',
        min: [-0.6, -0.6, 0],
        max: [0.6, 0.6, 0],
      },
      { bufferView: 1, componentType: 5126, count: 2, type: 'SCALAR', min: [0], max: [1] },
      { bufferView: 2, componentType: 5126, count: 2, type: 'VEC3' },
    ],
    animations: [
      {
        name: 'Glide',
        samplers: [{ input: 1, output: 2 }],
        channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }],
      },
    ],
  })
  const chunk = Buffer.from(json.padEnd(Math.ceil(json.length / 4) * 4))
  const header = Buffer.alloc(20),
    bin = Buffer.alloc(8)
  header.write('glTF')
  header.writeUInt32LE(2, 4)
  header.writeUInt32LE(28 + chunk.length + data.length, 8)
  header.writeUInt32LE(chunk.length, 12)
  header.write('JSON', 16)
  bin.writeUInt32LE(data.length)
  bin.write('BIN', 4)
  return Buffer.concat([header, chunk, bin, data])
}

const dir = mkdtempSync(join(tmpdir(), 'video-smoke-'))
const cli = (...args: string[]) =>
  execFileSync(process.execPath, [join(import.meta.dirname, 'cli.ts'), ...args], { cwd: dir })
try {
  mkdirSync(join(dir, 'assets'))
  writeFileSync(join(dir, 'assets/marker.glb'), glb())
  writeFileSync(
    join(dir, 'test.film'),
    [
      'film "Test" 320x180 12fps',
      'scene test {',
      'sky #000000',
      'model marker "marker.glb" clip "Glide"',
      '}',
      'shot before test 6f {',
      'camera (0,0,4) aim (0,0,0) lens 36',
      '}',
      'shot after test 6f from 6f {',
      'camera (0,0,4) aim (0,0,0) lens 36',
      '}',
    ].join('\n'),
  )
  execFileSync(
    'ffmpeg',
    ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=0.3', 'tone.wav'],
    { cwd: dir },
  )
  cli('render', 'test.film', '--audio', 'tone.wav', '-o', 'test.mp4')
  const video = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', 'test.mp4', '-f', 'rawvideo', '-pix_fmt', 'gray', 'pipe:1'],
    { cwd: dir },
  )
  const size = 320 * 180
  assert.equal(video.length, 12 * size)
  function center(frame: number) {
    let sum = 0,
      n = 0
    video.subarray(frame * size, (frame + 1) * size).forEach((p, i) => {
      if (p > 40) {
        n++
        sum += i % 320
      }
    })
    assert(n > 500, 'GLB not visible')
    return sum / n
  }
  assert(center(0) < 100 && center(11) > 215 && center(6) > center(5), 'GLB animation did not continue')
  const audio = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', 'test.mp4', '-map', '0:a', '-ar', '8000', '-f', 's16le', 'pipe:1'],
    { cwd: dir },
  )
  assert(audio.length >= 15500 && audio.subarray(0, 3000).some((b) => b > 20), 'Audio or padding missing')
  console.log('GLB motion, cut continuity, audio padding and MP4 verified')
  // Revisit the same instant after advancing to a dark frame. A history-dependent
  // simulation would change the second flash or the geometry under it.
  writeFileSync(
    join(dir, 'sea.film'),
    `film "Lights" 320x180 24fps
scene inlet {
  sky #102633
  horizon #47617a
  ocean #142942 swell 0.6 speed 1
  rain 0.2 wind -2
  clouds 0.7 drift 1
  group boat
  float boat length 12
  group lamp at (0,2,0) parent boat
  beam lamp #ffab23 3 range 25 angle 6
  flash lamp 0f 3f
}
shot a inlet 1f from 1f {
  camera (0,2,8) aim (0,2,0) lens 35
}
shot b inlet 1f from 4f {
  camera (0,2,8) aim (0,2,0) lens 35
}
shot c inlet 1f from 1f {
  camera (0,2,8) aim (0,2,0) lens 35
}`,
  )
  cli('render', 'sea.film', '-o', 'sea.mp4')
  const sea = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', 'sea.mp4', '-f', 'rawvideo', '-pix_fmt', 'gray', 'pipe:1'],
    { cwd: dir },
  )
  const diff = (k: number) =>
    sea.subarray(0, size).reduce((sum, y, i) => sum + Math.abs(y - sea[k * size + i]), 0) / size
  assert(diff(1) > 10, 'Signal should visibly switch off')
  assert(diff(2) < 3, 'Seeking changed the scene')
  console.log('Ocean, weather, visible signal and repeated frame verified')
  const look = `film "Materials" 320x180 24fps
scene bench {
  mat surface #ffffff pbr mossy_rock coat 0.4
  mat wood #ffa86c finish oak
  environment "coastal_rocks.hdr" intensity 0.45 rotate -30
  sun key #ffffff 2 at (10,8,5)
  shadow key span 12
  mesh ball sphere surface
  mesh floor box wood at (0,-1.2,0) scale (9,0.4,9)
  mist #aabbcc 0.03 height 2 drift 1
  snow 0.3 wind -1
  post grain 0.05 vignette 0.3 bloom 0.1 occlusion 0.5
}
shot test bench 1f {
  camera (0,1,4) aim (0,0,0) lens 36
  post exposure -4
}
shot lit bench 1f {
  camera (0,1,4) aim (0,0,0) lens 36
  post exposure 1
}`
  writeFileSync(join(dir, 'look.film'), look.replace('mossy_rock', 'missing_asset'))
  assert.throws(
    () => cli('check', 'look.film', '--json'),
    (err: { stdout: Buffer }) => {
      const diagnostic = JSON.parse(err.stdout.toString())
      return diagnostic.ok === false && diagnostic.message.endsWith('/missing_asset_albedo.jpg')
    },
  )
  writeFileSync(join(dir, 'look.film'), look)
  cli('render', 'look.film', '-o', 'look.mp4')
  const frames = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', 'look.mp4', '-f', 'rawvideo', '-pix_fmt', 'gray', 'pipe:1'],
    { cwd: dir },
  )
  const central = (index: number) =>
    frames
      .subarray(size * index + size / 2 + 100, size * index + size / 2 + 220)
      .reduce((sum, y) => sum + y, 0) / 120
  assert(central(1) > central(0) + 30, 'HDR-lit subject and exposure change must be visible')
  console.log('PBR, HDR, snow, low fog and per-shot exposure verified')
  // Exercise every catalog entry through the actual GLTFLoader and shader path.
  // A solid black background lets us detect missing geometry after encoding.
  const catalog = JSON.parse(cli('assets', '--json').toString())
  const stages: string[] = [],
    takes: string[] = []
  for (const {
    id,
    meters: [w, h, z],
  } of catalog.models) {
    const distance = Math.max(w + z, h * 2.3)
    stages.push(`scene ${id} {
  sky #000000
  environment studio intensity 0.56 rotate 40
  ambient 1
  prop sample ${id}
}`)
    takes.push(`shot view_${id} ${id} 1f {
  camera (${distance * 0.44},${h * 0.5 + distance * 0.23},${distance}) aim (0,${h * 0.5},0) lens 36
}`)
  }
  writeFileSync(join(dir, 'props.film'), ['film "Catalog" 320x180 24fps', ...stages, ...takes].join('\n'))
  cli('render', 'props.film', '-o', 'props.mp4')
  const samples = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', 'props.mp4', '-pix_fmt', 'gray', '-f', 'rawvideo', 'pipe:1'],
    { cwd: dir, maxBuffer: size * takes.length + 4096 },
  )
  assert.equal(samples.length, size * takes.length)
  for (const [i, entry] of catalog.models.entries()) {
    const frame = samples.subarray(i * size, (i + 1) * size)
    assert(frame.filter((y) => y > 15).length > 80, entry.id + ' did not render')
  }
  console.log('All ' + takes.length + ' bundled props visible in the decoded MP4')
  const relay =
    `film "Seek" 320x180 24fps
scene rig {
 sky #1136ec
 cradle count 5 radius 0.644 length 3.096 height 0.984
 swing angle 56 contact 23f interval 33f decay 0.1 during 20f 143f
}
` +
    [23, 40, 23]
      .map(
        (frame, i) => `shot test${i} rig 1f from ${frame}f {
  camera (0,2.67,12) aim (0,1.96,0) lens 31
}`,
      )
      .join('\n')
  writeFileSync(join(dir, 'relay.film'), relay)
  cli('render', 'relay.film', '-o', 'relay.mp4')
  const relayFrames = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', 'relay.mp4', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'],
    { cwd: dir },
  )
  function ruby(i: number) {
    let xSum = 0,
      n = 0
    for (let y = 42; y < 131; y++)
      for (let x = 210; x < 308; x++) {
        const index = (size * i + y * 320 + x) * 3
        const [red, green, blue] = relayFrames.subarray(index, index + 3)
        if (red > 90 && red > green * 2 && red > blue * 1.4) {
          xSum += x
          n++
        }
      }
    assert(n > 75, 'Missing refractive end sphere')
    return xSum / n
  }
  assert(ruby(1) > ruby(0) + 42)
  assert(Math.abs(ruby(2) - ruby(0)) < 2)
  console.log('Optical rig motion and frame-accurate seeking verified')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
