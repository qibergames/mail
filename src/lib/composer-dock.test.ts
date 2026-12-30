import { describe, expect, test } from 'bun:test'
import { fitWindows, windowOffsets } from './composer-dock'
import type { ComposerLayout } from './composer-dock'

const windows = (...layouts: Array<ComposerLayout>) => layouts.map((layout, index) => ({ key: index + 1, layout }))
const layouts = (list: Array<{ layout: ComposerLayout }>) => list.map((item) => item.layout)

describe('composer windows', () => {
  test('stay open side by side while there is room', () => {
    expect(layouts(fitWindows(windows('docked', 'docked'), 2, 1440))).toEqual(['docked', 'docked'])
  })
  test('fold the oldest first, never the one in front', () => {
    expect(layouts(fitWindows(windows('docked', 'docked', 'docked'), 3, 1440))).toEqual(['minimized', 'docked', 'docked'])
    expect(layouts(fitWindows(windows('docked', 'docked'), 1, 900))).toEqual(['docked', 'minimized'])
  })
  test('leave no gap for a reply inside its conversation', () => {
    expect(windowOffsets(windows('docked', 'inline', 'minimized', 'docked'))).toEqual([24, 596, 596, 864])
  })
})
