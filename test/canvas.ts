/** jsdom has no canvas: accept every call, so that uPlot can be made. */
export function stubCanvas() {
  const ctx = new Proxy({} as Record<string | symbol, unknown>, { get: (t, k) => (k in t ? t[k] : k === 'canvas' ? document.createElement('canvas') : k === 'measureText' ? () => ({ width: 10 }) : () => {}), set: (t, k, v) => ((t[k] = v), true) })
  HTMLCanvasElement.prototype.getContext = (() => ctx) as never
  globalThis.Path2D ??= class {
    moveTo() {}
    lineTo() {}
    rect() {}
    arc() {}
    arcTo() {}
    closePath() {}
    addPath() {}
    bezierCurveTo() {}
  } as never
}
