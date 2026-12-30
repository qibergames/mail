/** Inline sits below the message it answers; the others float over the app. Phones always get the full screen. */
export type ComposerLayout = 'inline' | 'docked' | 'minimized' | 'expanded'
type ComposerWindow = { key: number; layout: ComposerLayout }

const EDGE = 24
/** Room a window takes at the bottom of the screen, with the gap to the next one. */
const SPACE: Record<ComposerLayout, number> = { docked: 572, minimized: 268, inline: 0, expanded: 0 }

/** Folds windows down to their title, oldest first, until the rest fit side by side. The one in front stays open. */
export function fitWindows<T extends ComposerWindow>(windows: Array<T>, front: number, width: number): Array<T> {
  const result = [...windows]
  const taken = () => EDGE + result.reduce((sum, item) => sum + SPACE[item.layout], 0)
  for (const [index, item] of windows.entries()) {
    if (taken() <= width) break
    if (item.key !== front && item.layout === 'docked') result[index] = { ...item, layout: 'minimized' }
  }
  return result
}

/** How far each window stands from the right edge. */
export function windowOffsets(windows: Array<ComposerWindow>) {
  let right = EDGE
  return windows.map((item) => { const offset = right; right += SPACE[item.layout]; return offset })
}
