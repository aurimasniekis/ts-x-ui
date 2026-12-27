import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { DashboardLayout, DetailLayout } from './page.js'

describe('DashboardLayout', () => {
  it('puts a toolbar between the header and the metrics, with the form gap below', () => {
    render(
      <DashboardLayout header={<h1>Dashboard</h1>} toolbar={<button>Export</button>} metrics={<p>1,204 orders</p>}>
        <p>Busiest hours</p>
      </DashboardLayout>,
    )
    const toolbar = screen.getByRole('button', { name: 'Export' }).parentElement!
    expect(toolbar).toHaveClass('mb-(--space-form)')
    expect(toolbar.previousElementSibling).toBe(screen.getByRole('heading', { name: 'Dashboard' }))
    expect(toolbar.nextElementSibling).toBe(screen.getByText('1,204 orders').parentElement)
  })

  it('keeps the form gap below a toolbar without metrics', () => {
    render(
      <DashboardLayout header={<h1>Dashboard</h1>} toolbar={<button>Export</button>}>
        <p>Busiest hours</p>
      </DashboardLayout>,
    )
    const toolbar = screen.getByRole('button', { name: 'Export' }).parentElement!
    expect(toolbar).toHaveClass('mb-(--space-form)')
    expect(toolbar.nextElementSibling).toBe(screen.getByText('Busiest hours').parentElement)
  })
})

describe('DetailLayout', () => {
  it('spaces its sections itself, so a page needs no wrapper', () => {
    render(
      <DetailLayout header={<h1>Order 42</h1>}>
        <section>Facts</section>
        <section>History</section>
      </DetailLayout>,
    )
    const column = screen.getByText('Facts').parentElement!
    expect(screen.getByText('History').parentElement).toBe(column)
    expect(column).toHaveClass('flex', 'flex-col', 'gap-(--space-form)')
  })

  it('keeps the same gap in its aside', () => {
    render(
      <DetailLayout header={<h1>Order 42</h1>} aside={<p>Customer</p>}>
        <section>Facts</section>
      </DetailLayout>,
    )
    expect(screen.getByText('Customer').parentElement).toHaveClass('flex', 'flex-col', 'gap-(--space-form)')
    expect(screen.getByText('Facts').parentElement).toHaveClass('flex', 'flex-col', 'gap-(--space-form)')
  })
})
