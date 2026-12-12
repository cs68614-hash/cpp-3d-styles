// Static catalog shared by the CLI, browser and compiler. No network lookups.
const poly = 'https://polyhaven.com/a/'
const ambient = 'https://ambientcg.com/view?id=PavingStones092'
const toy = 'https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/ToyCar'
export const environments = ['coastal_rocks', 'kiara_1_dawn'].map((id) => ({
  id,
  provider: 'Poly Haven',
  license: 'CC0',
  file: id + '.hdr',
  source: poly + id,
  command: 'environment "' + id + '.hdr" intensity 0.4 rotate 0',
}))
// Dimensions in metres (X/Y/Z). The pivot is on the ground below the box centre.
export const models = (
  [
    ['workshop', '砖墙修车铺', 'architecture', [10.51, 5.72, 6.905], 2406, 'VideoDSL', poly + 'red_brick'],
    ['rollershutter_door', '卷帘门', 'architecture', [1.08, 2.4, 0.3], 552],
    ['street_lamp_02', '壁挂路灯', 'architecture', [0.386, 1.675, 0.807], 20338],
    ['retro_car', '复古模型车', 'vehicle', [2.095, 1.302, 4.298], 52970, 'Khronos samples', toy],
    ['covered_car', '罩衣轿车', 'vehicle', [1.789, 1.411, 4.38], 12592],
    ['tree_small_02', '小乔木', 'vegetation', [2.927, 4.564, 4.256], 77630],
    ['shrub_01', '低灌木', 'vegetation', [0.676, 0.395, 0.387], 29156],
    ['grass_bermuda_01', '狗牙根草丛', 'vegetation', [0.351, 0.159, 0.358], 941],
  ] as [string, string, string, number[], number, string?, string?][]
).map(([id, name, category, meters, triangles, provider = 'Poly Haven', source = poly + id]) => ({
  id,
  name,
  category,
  meters,
  triangles,
  provider,
  source,
  license: id === 'workshop' ? 'Project geometry, CC0 textures' : 'CC0',
  file: id + '.glb',
  command: 'prop ' + id + ' ' + id + ' at (0,0,0)',
}))

export const materials = [
  ['mossy_rock', '苔藓岩石'],
  ['metal_plate_02', '锈蚀钢板'],
  ['worn_planks', '风化木板'],
  ['wood_table_001', '木质桌面'],
  ['concrete_wall_004', '混凝土'],
  ['plastered_wall_02', '灰泥墙'],
  ['asphalt_02', '沥青'],
  ['fabric_pattern_07', '格纹布料'],
  ['red_brick', '红砖墙', '2K'],
  ['paving_stones', '铺路石', '2K'],
].map(([id, name, resolution = '1K']) => ({
  id,
  name,
  resolution,
  license: 'CC0',
  provider: id === 'paving_stones' ? 'ambientCG' : 'Poly Haven',
  source: id === 'paving_stones' ? ambient : poly + id,
  command: 'pbr ' + id,
}))

export const bundled = [
  ...environments.map((e) => e.file),
  ...models.map((m) => m.file),
  ...materials.flatMap(({ id }) => ['albedo', 'normal', 'orm'].map((map) => id + '_' + map + '.jpg')),
]

export function materialLines(source: string) {
  let scene = ''
  return source.split('\n').flatMap((text, index) => {
    const start = text.match(/^\s*scene\s+([\w-]+)/)
    if (start) scene = start[1]
    if (/^\s*}/.test(text)) scene = ''
    const match = text.match(/^(\s*)mat\s+([\w-]+)\s+(#[\da-f]{6})\b/i)
    if (!scene || !match) return []
    const [, indent, id, color] = match
    return [{ scene, id, index, color, indent, text }]
  })
}

export function swapMaterial(
  line: ReturnType<typeof materialLines>[number],
  asset: string,
  keepTint: boolean,
  scale: number,
) {
  if (!materials.some((m) => m.id === asset)) throw Error('Unknown material')
  if (!Number.isFinite(scale) || scale < 0.01 || scale > 100) throw Error('平铺倍率范围为 0.01 到 100')
  const comment = line.text.match(/\s*\/\/.*$/)?.[0] ?? ''
  return (
    line.indent +
    'mat ' +
    line.id +
    ' ' +
    (keepTint ? line.color : '#ffffff') +
    ' pbr ' +
    asset +
    ' tile ' +
    scale +
    comment
  )
}
export type PropTarget = { scene: string; index: number; text: string; id?: string; asset?: string }

export function propTargets(source: string) {
  let scene = ''
  const result: PropTarget[] = []
  source.split('\n').forEach((text, index) => {
    const start = text.match(/^\s*scene\s+([\w-]+)/)
    if (start) scene = start[1]
    if (!scene) return
    const match = text.match(/^\s*prop\s+([\w-]+)\s+([\w-]+)/)
    if (match) result.push({ scene, index, text, id: match[1], asset: match[2] })
    if (/^\s*}/.test(text)) {
      result.push({ scene, index, text: '' })
      scene = ''
    }
  })
  return result
}

// Changes only the asset key on replacement. For insertion use a fresh name
// even if the file has not yet been applied in Studio.
export function propLine(source: string, target: PropTarget, asset: string, position: string) {
  if (!models.some((m) => m.id === asset)) throw Error('Unknown prop')
  if (target.id) return target.text.replace(/^(\s*prop\s+[\w-]+\s+)[\w-]+/, (_, prefix) => prefix + asset)
  const xyz = position.split(',').map((s) => s.trim())
  if (
    xyz.length !== 3 ||
    xyz.some((s) => !/^[-]?(?:\d+\.?\d*|\.\d+)$/.test(s) || Math.abs(Number(s)) > 1e5)
  )
    throw Error('位置请输入三个逗号分隔的数字，范围为 -100000 到 100000')
  const used = new Set(source.match(/[\w-]+/g))
  let id = asset
  for (let n = 2; used.has(id); n++) id = asset + '_' + n
  return '  prop ' + id + ' ' + asset + ' at (' + xyz.join(',') + ')'
}
