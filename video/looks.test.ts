import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { assetNames, compile, Diagnostic } from './compiler.ts'
import { project } from './director.ts'
import { bundled, materials, materialLines, swapMaterial } from './library.ts'
import { physical, Textures } from './surfaces.ts'
import { Texture, SRGBColorSpace, NoColorSpace } from 'three'

const scene = (body: string) =>
  compile(`film "Test" 320x180 24fps
scene set {
${body}
}
shot view set 1s {
  camera (0,0,4) aim (0,0,0) lens 35
}`).scenes[0]

test('explicit values take priority over presets regardless of order, legacy defaults stay unchanged', () => {
  const [plain, a, b] = scene(`mat base #ffffff
mat a #ffffff rough 0.1 finish wet coatRough 0.3
mat b #ffffff finish wet rough 0.1 coatRough 0.3`).materials
  assert.deepEqual(plain, { id: 'base', color: '#ffffff', metal: 0, rough: 0.6, glow: 0 })
  assert.deepEqual({ ...a, id: 'b' }, b)
  assert.equal(b.rough, 0.1)
  assert.equal(b.coat, 0.78)
})

test('PBR uses one linear ORM texture, sRGB base and linear normals with independent tiling', () => {
  const w = scene(`mat a #ffffff pbr mossy_rock tile 3
mat b #ffffff albedo "mossy_rock_albedo.jpg" normal "n.png" orm "channels.webp" rough 0.6
environment "coastal_rocks.hdr" intensity 0.3 rotate -30 visible`)
  const [a, b] = w.materials
  assert.equal(assetNames(w).size, 6)
  assert.equal(b.rough, 0.6)
  assert.equal(a.metal, 1)
  assert.equal(a.rough, 1)
  const t = new Textures()
  for (const file of assetNames(w)) t.cache.set(file, new Texture())
  const p = physical(a, {}, t)
  assert.equal(p.aoMap, p.roughnessMap)
  assert.equal(p.aoMap, p.metalnessMap)
  assert.equal(p.map?.colorSpace, SRGBColorSpace)
  assert.equal(p.normalMap?.colorSpace, NoColorSpace)
  assert.equal(p.aoMap?.colorSpace, NoColorSpace)
  assert.deepEqual(p.aoMap?.repeat.toArray(), [3, 3])
  assert.equal(physical(b, {}, t).map?.repeat.x, 1)
  t.dispose()
  assert.equal(t.cache.size, 0)
})

test('director lowering retains physical settings and sparse shot overrides', () => {
  const { film, script } = project(`director "Morning" 640x360 24fps
scene yard {
  environment overcast intensity 0.6 rotate 90
  sun key #ffffff 3 at (10,10,10)
  shadow key span 14
  mat wood #ffffff pbr worn_planks
  mesh deck box wood
  mist #aaccee 0.1 height 2 drift 1
  snow 0.7 wind -1
  post exposure -1 grain 0.2
}
take one yard 1s {
  frame medium deck
  post exposure 0 bloom 0.5
}`)
  assert.deepEqual(compile(script), film)
  assert.deepEqual(film.shots[0].post, { exposure: 0, bloom: 0.5 })
  assert.deepEqual(film.scenes[0].post, { exposure: -1, grain: 0.2 })
  assert.deepEqual(film.scenes[0].shadow, { sun: 'key', span: 14 })
  assert.deepEqual(film.scenes[0].snow, { amount: 0.7, wind: -1 })
})

test('bad maps, path escapes and conflicting options fail on the source line', () => {
  for (const option of [
    'pbr ../bad',
    'finish constructor',
    'tile 2',
    'coatRough .1',
    'coat 2',
    'albedo "a.png" pbr asphalt_02',
    'pbr stone normal "n.png"',
    'normal "https://x.com/a.png"',
    'orm "../file.jpg"',
    'pbr test\nmesh x shade m',
  ]) {
    assert.throws(() => scene('mat m #ffffff ' + option), Diagnostic, option)
  }
  for (const cmd of [
    'post',
    'post grain 0 grain 0',
    'post bloom 4',
    'post occlusion -1',
    'snow 1 wind 16',
    'mist #223344 0.1 height 0 drift 1',
    'environment "../a.hdr" intensity 1 rotate 0',
    'group fill\nshadow fill span 5',
  ]) {
    assert.throws(() => scene(cmd), Diagnostic, cmd)
  }
})

test('material picker resolves scene-local IDs, preserves comments and checks choices', () => {
  const lines = materialLines(
    'scene a {\n mat wall #123456 rough .6  // brick\n}\nscene b {\n mat wall #abcdef\n}',
  )
  assert.deepEqual(
    lines.map((l) => [l.index, l.scene]),
    [
      [1, 'a'],
      [4, 'b'],
    ],
  )
  assert.equal(
    swapMaterial(lines[0], 'worn_planks', true, 2),
    ' mat wall #123456 pbr worn_planks tile 2  // brick',
  )
  assert.equal(swapMaterial(lines[1], 'worn_planks', false, 1), ' mat wall #ffffff pbr worn_planks tile 1')
  assert.throws(() => swapMaterial(lines[0], 'invalid', true, 1))
  assert.throws(() => swapMaterial(lines[0], 'worn_planks', true, NaN))
})

test('all bundled files match their recorded SHA-256 and work in the examples', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url))
  const manifest = JSON.parse(read('assets/sources.json').toString())
  const files = new Set<string>()
  for (const id of [...materials.map((m) => m.id), 'coastal_rocks']) {
    const { page, files: entries } = manifest.assets[id]
    assert.equal(page, 'https://polyhaven.com/a/' + id)
    for (const file of Object.keys(entries)) {
      files.add(file)
      assert.equal(
        createHash('sha256')
          .update(read('assets/' + file))
          .digest('hex'),
        entries[file].sha256,
        file,
      )
    }
  }
  assert.deepEqual(files, new Set(bundled))
  const used = new Set<string>()
  for (const name of ['library.director', 'snow.director', 'materials.director', 'tide.film']) {
    const { film, script } = project(read('../examples/' + name).toString())
    assert.deepEqual(compile(script), film)
    film.scenes.forEach((w) => assetNames(w).forEach((name) => used.add(name)))
  }
  assert.deepEqual(used, files)
})
