import * as React from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { TimeZoneNote, TimeZoneProvider } from '../index.js'
import { TimezoneSelect } from './index.js'

vi.hoisted(() => {
  process.env.TZ = 'Asia/Calcutta'
})

it.each(['Asia/Katmandu', 'Asia/Kathmandu'])('shows %s as chosen and gives no other value until another zone is picked', async (stored) => {
  const user = userEvent.setup()
  const change = vi.fn()
  function Kept() {
    const [value, setValue] = React.useState<string | null>(stored)
    return (
      <TimezoneSelect
        aria-label="Zone"
        value={value}
        onValueChange={(v) => {
          change(v)
          setValue(v)
        }}
      />
    )
  }
  render(<Kept />)
  const box = screen.getByRole<HTMLInputElement>('combobox', { name: 'Zone' })
  expect(box).toHaveValue('Asia/Kathmandu')
  await user.click(box)
  const chosen = screen.getByRole('option', { selected: true })
  expect(chosen).toHaveTextContent('Asia/Kathmandu')
  await user.click(chosen)
  expect(change).toHaveBeenLastCalledWith(stored)
  await user.type(box, 'saigon{Enter}')
  expect(change).toHaveBeenLastCalledWith('Asia/Ho_Chi_Minh')
  expect(box).toHaveValue('Asia/Ho_Chi_Minh')
})

it('shows a default value under its old name', () => {
  render(<TimezoneSelect aria-label="Zone" defaultValue="Europe/Kiev" />)
  expect(screen.getByRole('combobox', { name: 'Zone' })).toHaveValue('Europe/Kyiv')
})

it('notes a zone under its current name, and not the browser’s zone under either name', () => {
  const note = (zone: string) => (
    <TimeZoneProvider timeZone={zone}>
      <TimeZoneNote />
    </TimeZoneProvider>
  )
  const view = render(note('Asia/Kolkata'))
  expect(view.container).toBeEmptyDOMElement()
  view.rerender(note('Asia/Calcutta'))
  expect(view.container).toBeEmptyDOMElement()
  view.rerender(note('Asia/Saigon'))
  expect(view.container).toHaveTextContent('Times in Asia/Ho_Chi_Minh')
})
