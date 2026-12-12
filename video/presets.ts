import { robot } from './actors.ts'
import { Diagnostic } from './compiler.ts'

export const moods = new Map([
  [
    'twilight',
    [
      'sky #0a1e49',
      'horizon #a74a5b',
      'ambient 0.6',
      'sun duskKey #ffcc8d 2.7 at (4,6,2)',
      'sun duskRim #92caff 2 at (-3,4,-5)',
    ],
  ],
  [
    'moonlight',
    [
      'sky #030a20',
      'horizon #255d83',
      'ambient 0.45',
      'sun moonKey #b1dfff 3 at (-3,6,2)',
      'sun moonRim #ffc99a 1.6 at (4,1,-3)',
    ],
  ],
  ['daylight', ['sky #458abf', 'horizon #ffe5bb', 'ambient 0.95', 'sun dayKey #fff4de 3.4 at (3,7,4)']],
  [
    'studio',
    [
      'sky #10111a',
      'horizon #413e4e',
      'ambient 0.45',
      'sun softbox #fff0dc 3 at (4,5,6)',
      'sun kicker #9ac8ff 2 at (-5,2,-2)',
    ],
  ],
])

// A folded bird faces +X. Each wing has its own hinge along the central fold.
function crane(id: string, color: string) {
  const paper = id + '_paper'
  const out = ['mat ' + paper + ' ' + color + ' rough 0.82 glow 0.17']
  let i = 0
  const facet = (group: string, a: string, b: string, c: string) =>
    out.push(['mesh', id + '_face' + i++, 'facet', paper, a, b, c, 'parent', group].join(' '))
  const ridge = '(0,0.42,0)',
    belly = '(0,-0.18,0)',
    neck = '(0.88,0.86,0)',
    tail = '(-1.25,0.52,0)'
  for (const sign of [-1, 1]) {
    const side = '(0,0,' + 0.21 * sign + ')',
      front = '(0.4,0.04,' + 0.07 * sign + ')',
      back = '(-0.42,0.04,' + 0.07 * sign + ')'
    facet(id, front, ridge, side)
    facet(id, ridge, back, side)
    facet(id, front, side, belly)
    facet(id, back, belly, side)
    facet(id, back, ridge, tail)
    facet(id, back, tail, belly)
    facet(id, front, neck, ridge)
    facet(id, front, belly, neck)
    facet(id, neck, '(0.85,0.68,' + 0.065 * sign + ')', '(1.27,0.61,0)')
    facet(id, neck, '(0.85,0.68,' + 0.065 * sign + ')', front)
    const wing = id + (sign === 1 ? '_near' : '_far')
    out.push('group ' + wing + ' rotate (' + -sign * 22 + ',0,0) parent ' + id)
    const tip = '(-0.72,0.16,' + sign * 1.51 + ')',
      crease = '(-0.12,0.14,' + sign * 0.56 + ')'
    facet(wing, '(-0.42,0.04,0)', '(0.4,0.04,0)', crease)
    facet(wing, '(0.4,0.04,0)', tip, crease)
    facet(wing, tip, '(-0.42,0.04,0)', crease)
  }
  return out
}
function lantern(id: string, color: string) {
  return [
    'mat ' + id + '_silk ' + color + ' glow 1.35',
    'mat ' + id + '_edge #772d16 rough 0.7',
    'mat ' + id + '_light ' + color + ' glow 0.7',
    'mesh ' + id + '_shell sphere ' + id + '_silk scale (0.38,0.46,0.38) parent ' + id,
    'mesh ' +
      id +
      '_cap cylinder ' +
      id +
      '_edge scale (0.19,0.065,0.19) at (0,-0.41,0) repeat 2 step (0,0.82,0) parent ' +
      id,
    'mesh ' + id + '_thread cylinder ' + id + '_edge scale (0.014,0.25,0.014) at (0,-0.56,0) parent ' + id,
    'mesh ' + id + '_tassel cone ' + id + '_silk scale (0.065,0.24,0.065) at (0,-0.73,0) parent ' + id,
    'mesh ' + id + '_halo glow ' + id + '_light scale (3.7,3.7,1) parent ' + id,
    ...[-0.3, -0.16, 0, 0.16, 0.3].map((y, i) => {
      const r = (0.384 * Math.sqrt(1 - (y / 0.46) ** 2)).toFixed(4)
      return (
        'mesh ' +
        id +
        '_rib' +
        i +
        ' torus ' +
        id +
        '_edge at (0,' +
        y +
        ',0) rotate (90,0,0) scale (' +
        r +
        ',' +
        r +
        ',0.14) parent ' +
        id
      )
    }),
  ]
}
export function cast(parts: string[], line: number) {
  const [, id, type, color, ...options] = parts
  if (!['crane', 'lantern', 'robot'].includes(type) || !/^#[a-fA-F0-9]{6}$/.test(color))
    throw new Diagnostic(line, 'Use cast ID crane|lantern|robot #RRGGBB [transform]')
  return [
    ['group', id, ...options].join(' '),
    ...(type === 'robot' ? robot(id, color) : type === 'crane' ? crane(id, color) : lantern(id, color)),
  ]
}
