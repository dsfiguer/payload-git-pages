import type { PreviewBreakpoint } from '../types.js'

export type Zoom = 'fit' | number
export const ZOOMS: Zoom[] = ['fit', 0.5, 0.75, 1, 1.25]

/**
 * Iframe viewport size and scale for a breakpoint (null = fill the pane) in a
 * pane of `area` px. The iframe keeps the device's width so the site's media
 * queries see it, and is shrunk with a CSS transform: 'fit' shrinks devices
 * wider than the pane; a number zooms, so 0.5 on Fit shows a pane-twice-as-wide site.
 */
export function frameSize(
  breakpoint: null | PreviewBreakpoint,
  zoom: Zoom,
  area: { height: number; width: number },
): { height: number; scale: number; width: number } {
  if (breakpoint) {
    const { height, width } = breakpoint
    return { height, scale: zoom === 'fit' ? Math.min(1, area.width / width) : zoom, width }
  }
  const scale = zoom === 'fit' ? 1 : zoom
  return { height: area.height / scale, scale, width: area.width / scale }
}
