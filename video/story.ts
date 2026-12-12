import { Diagnostic, parseTime } from './compiler.ts'

export const gestureNames = new Map([
  ['亮灯', 'light'],
  ['点头', 'nod'],
  ['摇头', 'shake'],
  ['挥手', 'wave'],
  ['指向', 'point'],
  ['歪头', 'tilt'],
  ['低头', 'bow'],
  ['惊讶', 'surprise'],
  ['眨眼', 'blink'],
])
type Cue = { name: string; gesture: string; text: string; line: number; stage: string; frames?: number }
function quote(s: string) {
  return JSON.stringify(s)
}
function parse(source: string) {
  let title = '',
    stage = 'rooftop',
    cutLine = 0
  const cast: string[] = [],
    cues: Cue[] = []
  for (const [i, raw] of source.split(/\r?\n/).entries()) {
    const s = raw.trim(),
      line = i + 1
    if (!s || s.startsWith('//')) continue
    if (!title) {
      const header = /^story\s+"([^"]+)"(?:\s+(rooftop|festival|studio))?$/.exec(s)
      if (!header || !header[1].trim())
        throw new Diagnostic(line, 'Use story "Title" rooftop|festival|studio')
      title = header[1]
      stage = header[2] ?? stage
      continue
    }
    if (/^cut\s/.test(s)) {
      const next = /^cut\s+(rooftop|festival|studio)$/.exec(s)
      if (!next) throw new Diagnostic(line, 'Use cut rooftop|festival|studio')
      if (!cues.length || cutLine) throw new Diagnostic(line, 'Place a cut between two shots')
      if (next[1] === stage) throw new Diagnostic(line, 'Choose a different set for this cut')
      stage = next[1]
      cutLine = line
      continue
    }
    const m = /^([\p{L}\p{N}_-]{1,16})(?:[（(]([\p{L}]+)[）)])?(?:\s*[：:]\s*(.+)|\s+(\S+))$/u.exec(s)
    if (!m || (m[4] && !m[2])) throw new Diagnostic(line, 'Use 角色（动作）：台词 or 角色（动作） 36f')
    const [, name, emotion, text = '', duration] = m
    const frames = duration ? parseTime(duration, 24, line) : undefined
    if (frames !== undefined && (frames < 24 || frames > 240))
      throw new Diagnostic(line, 'Silent actions last 1–10 seconds at 24 fps')
    const gesture = emotion
      ? (gestureNames.get(emotion) ?? emotion)
      : /[？?]/.test(text)
        ? 'tilt'
        : /[！!]/.test(text)
          ? 'surprise'
          : /^(不|没)/.test(text)
            ? 'shake'
            : 'nod'
    if (!Array.from(gestureNames.values()).includes(gesture))
      throw new Diagnostic(line, 'Choose ' + [...gestureNames.keys()].join('、'))
    if (!cast.includes(name)) cast.push(name)
    if (cast.length > 2)
      throw new Diagnostic(line, 'Use two speakers. For a larger cast write a .director script')
    if (Array.from(text).length > 68)
      throw new Diagnostic(line, 'Split the line into shorter beats (up to 68 characters)')
    if (cues.length >= 64) throw new Diagnostic(line, 'Use at most 64 shots per story')
    cues.push({ name, gesture, text, line, stage, frames })
    cutLine = 0
  }
  if (cutLine) throw new Diagnostic(cutLine, 'Add a shot after the cut')
  if (cast.length !== 2) throw new Diagnostic(1, 'Add lines for two different speakers')
  return { title, cast, cues }
}

function set(stage: string) {
  const out = [
    'mood ' + (stage === 'rooftop' ? 'moonlight' : stage === 'festival' ? 'twilight' : 'studio'),
    'mat ground #323248 rough 0.63',
    'mesh floor box ground at (0,-0.13,4) scale (25,0.26,12.6)',
    'point fill #ffbb77 6 at (-1.7,3.2,2.2)',
    'point key #fff4df 4 at (2.6,3.1,1.5)',
    'sun edge #ffb671 3.1 at (-1,1,-4)',
  ]
  if (stage === 'studio') return out
  out.push(
    'stars 11000',
    'mat iron #172544 metal 0.24',
    'mat window #ffae42 glow 1.7',
    'mat frost #97dcff glow 1.4',
    'mat glass #182441',
    'mat gold #d39354 metal 0.32',
    'mesh rail cylinder iron at (0,0.92,-2.1) rotate (0,0,90) scale (0.04,32,0.04)',
    'mesh slats box iron at (-12,0.46,-2.1) scale (0.032,0.92,0.032) repeat 63 step (0.4,0,0)',
    'mesh top box gold at (0,0.966,-2.1) scale (32,0.014,0.04)',
    'mesh rim box gold at (0,0.008,-1.86) scale (32,0.014,0.03)',
    'mesh seams box iron at (-12,0.002,4) scale (0.015,0.003,12.6) repeat 31 step (0.8,0,0)',
    'mesh moon oval frost at (6.8,4.1,-16) scale (1.55,1.55,1.55)',
    'mesh halo glow frost at (6.8,4.1,-16) scale (9,9,1)',
    'scatter bokeh glow window 110 in (-18,-0.6,-13) (18,2.8,-4) size 0.09 0.57 seed 818',
    'scatter dust glow frost 75 in (-15,-0.3,-11) (15,6,-4) size 0.07 0.25 seed 925',
  )
  for (let i = 0; i < 29; i++) {
    const x = (i - 14) * 1.22,
      y = Number((0.6 + 1.24 * Math.sin(i * 4.45) + 0.59 * Math.cos(i * 12.8)).toFixed(2)),
      z = -9 - (i % 5)
    out.push('mesh tower' + i + ' box glass at (' + x + ',' + (y - 3.5) + ',' + z + ') scale (1.16,7,1.3)')
    for (let j = 0; j < 3; j++)
      out.push(
        'mesh lamps' +
          i +
          '_' +
          j +
          ' box ' +
          ((i + j) % 4 ? 'window' : 'frost') +
          ' at (' +
          (x - 0.33 + j * 0.33) +
          ',' +
          (y - 0.25 - (j % 2) * 0.34) +
          ',' +
          (z + 0.66) +
          ') scale (0.125,0.103,0.02) repeat ' +
          (2 + ((i + j) % 4)) +
          ' step (0,-0.33,0)',
      )
  }
  if (stage === 'festival')
    for (let i = 0; i < 9; i++)
      out.push(
        'cast silk' +
          i +
          ' lantern #ff8032 at (' +
          (i - 4) * 1.8 +
          ',' +
          (3.1 + 0.65 * Math.cos(i * 2)) +
          ',-4.5)',
      )
  return out
}

export function planStory(source: string) {
  const { title, cast, cues } = parse(source)
  const lines = ['director ' + quote(title) + ' 1280x720 24fps']
  // Reuse the same scene on a return cut so it resumes its own animation clock.
  const sets = new Map<string, string>()
  for (const { stage } of cues) {
    if (sets.has(stage)) continue
    const id = sets.size ? stage : 'dialogue'
    sets.set(stage, id)
    lines.push(
      '',
      'scene ' + id + ' {',
      ...set(stage).map((s) => '  ' + s),
      '  cast left robot #f97532 at (-1.12,0,0.38) rotate (0,31,0)',
      '  cast right robot #28aab5 at (1.12,0,-0.38) rotate (0,-31,0)',
      '}',
    )
  }
  const seen = new Set<string>()
  for (const [i, cue] of cues.entries()) {
    const stage = cue.stage,
      establish = stage !== cues[i - 1]?.stage
    const left = cue.name === cast[0],
      who = left ? 'left' : 'right',
      other = left ? 'right' : 'left'
    const n = Array.from(cue.text).reduce((s, c) => s + (/[\u0000-\u007f]/.test(c) ? 0.4 : 1), 0)
    const frames = cue.frames ?? Math.ceil(Math.max(2, n / 5 + 0.75) * 4) * 6
    const label = cue.text || '（' + [...gestureNames].find(([, v]) => v === cue.gesture)![0] + '）'
    const shot = ['beat ' + quote(cue.name + ' · ' + label)]
    // Keep both reverse angles on the same side of the dialogue axis.
    if ((establish && !seen.has(stage)) || i === cues.length - 1) {
      shot.push(
        'frame full (0,1.04,0) span ' + (i === 0 ? '5.7' : '4.9') + ' pitch 4',
        i === 0 ? 'push 11%' : 'pull 28%',
        'focus ' + who + '_eyes blur 0.42',
      )
      if (!seen.has(stage)) shot.push('look left right during 0% 28%', 'look right left during 0% 30%')
      seen.add(stage)
      if (i === cues.length - 1) shot.push('fade 0f 9f')
    } else if (!establish && i % 4 === 3 && cues[i - 1].name !== cue.name) {
      shot.push(
        'frame full (0,1.28,0) span 5.2 yaw ' + (left ? 48 : -32) + ' pitch 4 lens 34',
        'focus ' + other + '_eyes to ' + who + '_eyes during 12% 58% blur 1.8',
      )
    } else {
      const span = /[？!！?]/.test(cue.text) ? 3.18 : 3.28
      shot.push(
        'frame medium ' + who + '_gaze span ' + span + ' yaw ' + (left ? 32 : -32) + ' pitch 4 lens 52',
        'push 6%',
        'focus ' + who + '_eyes blur 0.91',
      )
    }
    if (cue.gesture === 'light') shot.push('shutter 150 samples 2')
    shot.push(
      'grade ' + (stage === 'rooftop' ? 'warm' : 'cool'),
      'act ' + who + ' ' + cue.gesture + ' during 10% 80%',
      'act ' + other + ' blink during 26% 36%',
    )
    if (cue.text) shot.push('say ' + who + ' ' + quote(cue.text) + ' during 6% 91%')
    lines.push(
      '',
      '// ' + cue.name + ' · line ' + cue.line,
      'take line_' + (i + 1) + ' ' + sets.get(stage) + ' ' + frames + 'f {',
      ...shot.map((s) => '  ' + s),
      '}',
    )
  }
  return lines.join('\n') + '\n'
}
