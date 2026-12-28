import type { Terminal } from 'ghostty-web'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fitFont } from './engine.js'

/** The width of a letter in the font that the browser has, by the font size. */
let letter = 0.6
beforeEach(() => {
  letter = 0.6
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({ measureText: () => ({ width: 13 * letter }) }) as never)
})
afterEach(() => vi.restoreAllMocks())

/** A terminal that draws as ghostty-web does: every cell is a whole number of px wide. */
function setup(cols: number, boxWidth: number) {
  const element = document.createElement('div')
  const canvas = element.appendChild(document.createElement('canvas'))
  let fontSize = 13
  // Measured only when the size changes.
  let cell = Math.ceil(fontSize * letter)
  const drawn: number[] = []
  const term = {
    element,
    cols,
    options: {
      get fontSize() {
        return fontSize
      },
      set fontSize(size: number) {
        if (size !== fontSize) cell = Math.ceil(size * letter)
        fontSize = size
        drawn.push(size)
        draw()
      },
    },
  }
  const width = () => term.cols * cell
  const draw = () => void (canvas.style.width = `${width()}px`)
  draw()
  const resize = (to: number) => {
    term.cols = to
    draw()
  }
  const box = document.body.appendChild(document.createElement('div'))
  box.style.paddingLeft = box.style.paddingRight = '6px'
  Object.defineProperty(box, 'clientWidth', { value: boxWidth + 12 })
  const fit = () => fitFont(term as unknown as Terminal, box)
  return { term, width, fit, resize, drawn }
}

describe('fitFont', () => {
  it('fits 132 columns into the box, though the width does not scale evenly', () => {
    const { term, width, fit } = setup(132, 886)
    fit()
    expect(width()).toBeLessThanOrEqual(886)
    expect(term.options.fontSize).toBe(10)
    fit()
    expect(term.options.fontSize).toBe(10)
  })

  it('does not draw again at a size that was too wide', () => {
    const { fit, drawn } = setup(132, 886)
    fit()
    drawn.length = 0
    fit()
    expect(drawn).toEqual([])
  })

  it('tries a size again once a narrower web font has loaded', () => {
    letter = 0.8
    const { term, width, fit } = setup(132, 886)
    fit()
    expect(term.options.fontSize).toBe(8)
    letter = 0.6
    fit()
    expect(term.options.fontSize).toBe(10)
    expect(width()).toBeLessThanOrEqual(886)
  })

  it('takes the largest size again when there are fewer columns', () => {
    const { term, fit, resize } = setup(132, 886)
    fit()
    resize(80)
    fit()
    fit()
    expect(term.options.fontSize).toBe(13)
  })

  it('stops at the smallest size and lets the box scroll', () => {
    const { term, width, fit } = setup(300, 886)
    fit()
    expect(term.options.fontSize).toBe(8)
    expect(width()).toBeGreaterThan(886)
  })
})
