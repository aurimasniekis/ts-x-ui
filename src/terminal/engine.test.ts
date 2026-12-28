import type { Terminal } from 'ghostty-web'
import { describe, expect, it } from 'vitest'
import { fitFont } from './engine.js'

/** A terminal that draws as ghostty-web does: every cell is a whole number of px wide. */
function setup(cols: number, boxWidth: number) {
  const element = document.createElement('div')
  const canvas = element.appendChild(document.createElement('canvas'))
  let fontSize = 13
  const drawn: number[] = []
  const term = {
    element,
    cols,
    options: {
      get fontSize() {
        return fontSize
      },
      set fontSize(size: number) {
        fontSize = size
        drawn.push(size)
        draw()
      },
    },
  }
  const width = () => term.cols * Math.ceil(fontSize * 0.6)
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
