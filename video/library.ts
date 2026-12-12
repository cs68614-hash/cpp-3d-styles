// The eight bundled sets are local CC0 assets. No runtime network access.
export const materials = [
  ['mossy_rock', '苔藓岩石'],
  ['metal_plate_02', '锈蚀钢板'],
  ['worn_planks', '风化木板'],
  ['wood_table_001', '木质桌面'],
  ['concrete_wall_004', '混凝土'],
  ['plastered_wall_02', '灰泥墙'],
  ['asphalt_02', '沥青'],
  ['fabric_pattern_07', '格纹布料'],
].map(([id, name]) => ({ id, name, source: 'https://polyhaven.com/a/' + id, command: 'pbr ' + id }))

export const bundled = [
  'coastal_rocks.hdr',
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
