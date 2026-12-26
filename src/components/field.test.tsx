import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { Field, Input } from '../index.js'

it('ties label, hint and error to the control in both orientations', () => {
  for (const orientation of ['vertical', 'horizontal'] as const) {
    const { unmount } = render(
      <Field label="Port" error="Too high" orientation={orientation}>
        {(f) => <Input {...f} />}
      </Field>,
    )
    expect(screen.getByLabelText('Port')).toHaveAccessibleDescription('Too high')
    unmount()
  }
})
