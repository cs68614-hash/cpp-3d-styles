import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'

export const cache = join(import.meta.dirname, '../out/plates')
export function prepare(style: number, cpp = false) {
  if (!Number.isInteger(style) || style < 1 || style > 630) throw Error('Use a study number from 1 to 630')
  const id = String(style),
    dest = join(cache, id)
  if (existsSync(join(dest, '143.jpg')) && !cpp) return
  mkdirSync(cache, { recursive: true })
  const tmp = mkdtempSync(join(cache, '.prepare-'))
  const source = join(tmp, 'clip.mp4'),
    images = join(tmp, 'images')
  const styles = join(import.meta.dirname, '../styles.py')
  try {
    mkdirSync(images)
    if (cpp) {
      const project = join(tmp, 'study')
      execFileSync('python3', [styles, 'extract', id, project], { stdio: 'inherit' })
      execFileSync('bash', ['run.sh', '--output', source], { cwd: project, stdio: 'inherit' })
    } else {
      try {
        execFileSync('python3', [styles, 'sample', id, source])
      } catch {
        throw Error(
          'No bundled sample. To compile its C++ locally run: npm run film -- plate ' + id + ' --cpp',
        )
      }
    }
    execFileSync(
      'ffmpeg',
      ['-v', 'error', '-i', source, '-q:v', '2', '-start_number', '0', join(images, '%d.jpg')],
      { stdio: 'inherit' },
    )
    if (!existsSync(join(images, '143.jpg'))) throw Error('Study has fewer than 144 frames')
    if (existsSync(dest)) renameSync(dest, join(tmp, 'old'))
    renameSync(images, dest)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}
