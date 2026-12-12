import { Diagnostic, type Vec } from './compiler.ts'

// Local origin on the floor. Separate eye, neck and shoulder pivots keep actions composable.
export function robot(id: string, color: string) {
  const lines = [
    'mat shell ' + color + ' rough 0.36 metal 0.16',
    'mat enamel #fff1d9 rough 0.42',
    'mat slate #273448 rough 0.42 metal 0.3',
    'mat screen #0a1421 rough 0.32',
    'mat rim #9ea2ac rough 0.28 metal 0.58',
    'mat lamp #81ffec glow 1.36',
    'mat blush #ff8568 glow 0.5',
    'mat shadow #030311',
    'mesh contact shade shadow at (0,0.005,0) scale (1.05,1,0.72)',
    'mesh body roundbox shell at (0,0.78,0) scale (0.76,0.72,0.54)',
    'mesh panel roundbox enamel at (0,0.78,0.255) scale (0.52,0.44,0.08)',
    'mesh badge roundbox slate at (0,0.81,0.298) scale (0.32,0.12,0.018)',
    'mesh cells roundbox lamp at (-0.102,0.81,0.312) scale (0.04,0.06,0.014) repeat 4 step (0.068,0,0)',
    'mesh vent box rim at (-0.084,0.665,0.296) scale (0.03,0.046,0.014) repeat 5 step (0.042,0,0)',
    'mesh neck cylinder slate at (0,1.18,0) scale (0.19,0.2,0.19)',
    'group gaze at (0,1.51,0)',
    'group head parent gaze',
    'mesh case roundbox shell scale (1.16,0.78,0.82) parent head',
    'mesh trim roundbox enamel at (0,0,0.224) scale (1.13,0.735,0.44) parent head',
    'mesh glass roundbox screen at (0,0.008,0.313) scale (1.012,0.612,0.33) parent head',
    'mesh pin cylinder rim at (-0.29,0.468,0) rotate (0,0,12) scale (0.021,0.28,0.021) parent head',
    'mesh socket cylinder slate at (-0.268,0.395,0) scale (0.071,0.048,0.071) parent head',
    'group beacon at (-0.32,0.61,0) parent head',
    'mesh bulb oval lamp scale (0.066,0.066,0.066) parent beacon',
    'mesh aura glow lamp scale (0.52,0.52,1) parent beacon',
    'group eyes at (0,0.034,0.48) parent head',
    'mesh pupils roundbox lamp at (-0.21,0.02,0) scale (0.082,0.177,0.015) repeat 2 step (0.42,0,0) parent eyes',
    'mesh glints glow lamp at (-0.21,0.02,0) scale (0.32,0.32,1) repeat 2 step (0.42,0,0) parent eyes',
    'mesh cheeks roundbox blush at (-0.316,-0.086,0.48) scale (0.083,0.024,0.01) repeat 2 step (0.632,0,0) parent head',
    'group mouth at (0,-0.104,0.485) parent head',
    'mesh smile roundbox lamp scale (0.112,0.023,0.009) parent mouth',
  ]
  for (const sign of [-1, 1]) {
    const side = sign === 1 ? 'R' : 'L'
    lines.push(
      'mesh ear' +
        side +
        ' cylinder slate at (' +
        sign * 0.58 +
        ',0,0) rotate (0,0,90) scale (0.212,0.118,0.212) parent head',
      'mesh pad' +
        side +
        ' cylinder shell at (' +
        sign * 0.65 +
        ',0,0) rotate (0,0,90) scale (0.16,0.072,0.16) parent head',
      'mesh dot' +
        side +
        ' cylinder enamel at (' +
        sign * 0.69 +
        ',0,0) rotate (0,0,90) scale (0.061,0.012,0.061) parent head',
      'group shoulder' + side + ' at (' + sign * 0.447 + ',0.965,0)',
      'mesh joint' + side + ' oval slate scale (0.118,0.118,0.118) parent shoulder' + side,
      'mesh sleeve' +
        side +
        ' roundbox enamel at (0,-0.15,0) scale (0.188,0.258,0.225) parent shoulder' +
        side,
      'group elbow' + side + ' at (0,-0.3,0) parent shoulder' + side,
      'mesh hinge' + side + ' oval slate scale (0.085,0.085,0.085) parent elbow' + side,
      'mesh wrist' + side + ' roundbox shell at (0,-0.135,0) scale (0.175,0.195,0.19) parent elbow' + side,
      'mesh hand' + side + ' oval slate at (0,-0.272,0.014) scale (0.098,0.113,0.108) parent elbow' + side,
      'mesh thumb' + side + ' oval slate at (0,-0.242,0.108) scale (0.044,0.066,0.04) parent elbow' + side,
      'mesh leg' + side + ' cylinder slate at (' + sign * 0.205 + ',0.31,0) scale (0.111,0.26,0.114)',
      'mesh boot' + side + ' roundbox shell at (' + sign * 0.205 + ',0.155,0.042) scale (0.33,0.23,0.47)',
      'mesh sole' + side + ' roundbox slate at (' + sign * 0.205 + ',0.055,0.042) scale (0.34,0.094,0.49)',
    )
  }
  // Prefix all local symbols so two instances can share a scene.
  return lines.map((line) => {
    const parts = line.split(' ')
    parts[1] = id + '_' + parts[1]
    if (parts[0] === 'mat') return parts.join(' ')
    if (parts[0] === 'mesh') parts[3] = id + '_' + parts[3]
    if (parts.at(-2) === 'parent') parts[parts.length - 1] = id + '_' + parts.at(-1)
    else parts.push('parent', id)
    return parts.join(' ')
  })
}

type Pose = { part: string; channel: 'rotation' | 'scale'; points: Vec[] }
const zero: Vec = [0, 0, 0],
  one: Vec = [1, 1, 1]
const rotate = (part: string, ...points: Vec[]): Pose => ({ part, channel: 'rotation', points })
const scale = (part: string, ...points: Vec[]): Pose => ({ part, channel: 'scale', points })
const gestures = new Map<string, Pose[]>([
  ['nod', [rotate('head', [17, 0, 0], [-4, 0, 0], [8, 0, 0], zero)]],
  ['shake', [rotate('head', [0, -19, 0], [0, 18, 0], [0, -12, 0], zero)]],
  ['tilt', [rotate('head', [-5, 0, -15], [-5, 0, -15], zero)]],
  ['bow', [rotate('head', [21, 0, 6], [21, 0, 6], zero), scale('eyes', [1, 0.28, 1], [1, 0.28, 1], one)]],
  ['blink', [scale('eyes', [1, 0.08, 1], one)]],
  [
    'surprise',
    [rotate('head', [-13, 0, 0], [-9, 0, 0], zero), scale('eyes', [1.45, 1.42, 1], [1.45, 1.42, 1], one)],
  ],
  [
    'wave',
    [
      rotate('shoulderR', [-22, 0, 104], [-26, 0, 101], [-29, 0, 109], zero),
      rotate('elbowR', [0, 0, 81], [0, 0, 36], [0, 0, 87], [0, 0, 40], [0, 0, 80], zero),
    ],
  ],
  [
    'light',
    [
      scale('beacon', [2.1, 2.1, 2.1], [1.6, 1.6, 1.6], [2.1, 2.1, 2.1], one),
      rotate('head', [-12, 0, 8], [-9, 0, 5], zero),
    ],
  ],
  [
    'point',
    [
      rotate('shoulderR', [-128, 0, 28], [-128, 0, 28], zero),
      rotate('elbowR', [-12, 0, 0], [-12, 0, 0], zero),
    ],
  ],
])
export function performance(verb: string, expression: string, line: number, frames: number): Pose[] {
  if (verb === 'look') {
    const direction = new Map<string, Vec>([
      ['left', [0, -30, 0]],
      ['right', [0, 30, 0]],
      ['up', [-24, 0, 0]],
      ['down', [20, 0, 0]],
      ['front', zero],
    ]).get(expression)
    if (!direction) throw new Diagnostic(line, 'Use look ID left|right|up|down|front')
    return [rotate('gaze', direction)]
  }
  if (verb === 'say') {
    if (frames < 2) throw new Diagnostic(line, 'Give say at least 2 frames')
    const beats = Math.min(Math.floor(frames / 2), Math.max(1, Array.from(expression).length))
    return [
      scale(
        'mouth',
        ...Array.from(
          { length: beats * 2 },
          (_, i): Vec => (i % 2 ? one : [i % 4 ? 0.78 : 1.14, i % 4 ? 3.2 : 2.3, 1]),
        ),
      ),
    ]
  }
  const poses = gestures.get(expression)
  if (!poses) throw new Diagnostic(line, 'Unknown gesture. Choose ' + [...gestures.keys()].join(', '))
  return poses
}
