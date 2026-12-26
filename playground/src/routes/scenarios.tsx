import { Page } from '@aurimasniekis/ts-x-ui/layouts'
import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/scenarios')({ component: () => <Page><Page.Header title="Customization" /></Page> })
