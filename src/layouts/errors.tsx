import * as React from 'react'
import { Construction, FileQuestionMark, Lock } from 'lucide-react'
import { Button } from '../components/button.js'
import { EmptyState, ErrorState } from '../components/feedback.js'
import { NavLink } from '../navigation/adapter.js'

/** ErrorBoundary keeps one broken part from taking the page with it. */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode; fallback?: (error: Error, reset: () => void) => React.ReactNode; onError?: (error: Error, info: React.ErrorInfo) => void; /** A change of this value tries again, such as the path. */ resetKey?: unknown }, { error?: Error }> {
  override state: { error?: Error } = {}
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  override componentDidCatch(error: Error, info: React.ErrorInfo) {
    this.props.onError?.(error, info)
  }
  override componentDidUpdate(prev: { resetKey?: unknown }) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.reset()
  }
  reset = () => this.setState({ error: undefined })
  override render() {
    const { error } = this.state
    if (!error) return this.props.children
    return this.props.fallback?.(error, this.reset) ?? <ErrorState title="This part of the page failed" error={error} onRetry={this.reset} />
  }
}

const home = (
  <Button asChild>
    <NavLink to="/">Go to Home</NavLink>
  </Button>
)
interface PageProps {
  title?: React.ReactNode
  description?: React.ReactNode
  action?: React.ReactNode
}
export const NotFoundPage = ({ title = 'There is no such page', description = 'It may have been moved or deleted.', action = home }: PageProps) => <EmptyState icon={FileQuestionMark} title={title} description={description} action={action} className="pt-[18vh]" />
export const ForbiddenPage = ({ title = 'You may not open this page', description = 'Ask an administrator if you need it.', action = home }: PageProps) => <EmptyState icon={Lock} title={title} description={description} action={action} className="pt-[18vh]" />
export const MaintenancePage = ({ title = 'Back in a moment', description = 'The application is being updated.', action }: PageProps) => <EmptyState icon={Construction} title={title} description={description} action={action} className="pt-[18vh]" />
export const ServerErrorPage = ({ error, onRetry }: { error?: unknown; onRetry?: () => void }) => <ErrorState title="The page could not be shown" error={error} onRetry={onRetry} className="pt-[18vh]" />
