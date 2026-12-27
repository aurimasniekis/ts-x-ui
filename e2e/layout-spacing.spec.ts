import type { Locator } from '@playwright/test'
import { expect, test } from './helpers'

type Box = { x: number; y: number; width: number; height: number }

const box = async (locator: Locator): Promise<Box> => (await locator.boundingBox())!
/** The space between two boxes stacked one above the other. */
const gap = (above: Box, below: Box) => below.y - (above.y + above.height)

test('a detail page keeps the width of a wrapper and of a loose button, and the gaps between its children', async ({ page }) => {
  await page.goto('/screens/narrow?show=spacing')
  await page.evaluate(() => document.fonts.ready)

  // A wrapper that centres a narrow column keeps its width.
  expect((await box(page.locator('div.mx-auto.max-w-lg'))).width).toBeCloseTo(512, 0)
  // A button keeps its own width, not the width of the column.
  expect((await box(page.getByRole('button', { name: 'Loose' }))).width).toBeLessThan(200)

  // A section keeps its own bottom margin, which replaces the gap; cards get the form gap.
  const first = await box(page.getByRole('region', { name: 'First section' }))
  const second = await box(page.getByRole('region', { name: 'Second section' }))
  expect(gap(first, second)).toBeCloseTo(24, 0)
  const one = await box(page.getByTestId('card-one'))
  const two = await box(page.getByTestId('card-two'))
  expect(gap(one, two)).toBeCloseTo(16, 0)
})
