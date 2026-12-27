import { expect, test } from './helpers'

// Under reduced motion every element gets a transition of 1 ms, but body gets none:
// a transition of 1 ms there ends a frame late and moves centred content. Zero
// on every element would stop transitionend from firing, which libraries such as
// the floating query devtools wait for.
test('with reduced motion, elements keep a transition of 1 ms and body has none', async ({ page }) => {
  await page.goto('/screens/frame')
  const seen = await page.evaluate(() => {
    const probe = document.createElement('div')
    document.body.append(probe)
    const result = {
      reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
      element: parseFloat(getComputedStyle(probe).transitionDuration),
      body: parseFloat(getComputedStyle(document.body).transitionDuration),
    }
    probe.remove()
    return result
  })
  expect(seen.reduced, 'reduced motion is on').toBe(true)
  expect(seen.element, 'an element other than body').toBeGreaterThan(0)
  expect(seen.body, 'body').toBe(0)
})
