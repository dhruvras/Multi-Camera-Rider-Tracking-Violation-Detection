import React from 'react'
import { AlertCircle, RefreshCw } from 'lucide-react'

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null, errorInfo: null }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }

  componentDidCatch(error, errorInfo) {
    this.setState({ error, errorInfo })
    // eslint-disable-next-line no-console
    console.error('ErrorBoundary caught a rendering error:', error, errorInfo)
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null, errorInfo: null })
    if (typeof this.props.onReset === 'function') {
      this.props.onReset()
    } else {
      window.location.reload()
    }
  }

  render() {
    if (this.state.hasError) {
      const message =
        this.state.error?.message || 'An unexpected runtime error occurred while rendering the dashboard.'
      const stack = this.state.errorInfo?.componentStack || this.state.error?.stack

      return (
        <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-6">
          <div className="card p-8 max-w-lg w-full border-red-800/60 bg-slate-900/95">
            <div className="flex items-center gap-3 mb-4">
              <div className="h-10 w-10 rounded-lg bg-red-900/40 border border-red-700/60 flex items-center justify-center shrink-0">
                <AlertCircle className="h-5 w-5 text-red-400" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-100">Application Diagnostic Error</h2>
                <p className="text-xs text-slate-400">Caught by React ErrorBoundary</p>
              </div>
            </div>

            <div className="rounded-lg bg-slate-950 border border-slate-800 p-3 mb-4 text-xs font-mono text-red-300 break-words">
              {message}
            </div>

            {stack && (
              <details className="mb-5 text-xs text-slate-400">
                <summary className="cursor-pointer hover:text-slate-200 select-none">
                  Technical stack trace
                </summary>
                <pre className="mt-2 p-3 rounded-lg bg-slate-950 border border-slate-800 overflow-x-auto max-h-40 text-[11px] text-slate-400 whitespace-pre-wrap">
                  {stack}
                </pre>
              </details>
            )}

            <button onClick={this.handleReset} className="btn-primary w-full">
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Reload Dashboard
            </button>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}

export function withErrorBoundary(WrappedComponent) {
  return function ErrorBoundaryWrapper(props) {
    return (
      <ErrorBoundary>
        <WrappedComponent {...props} />
      </ErrorBoundary>
    )
  }
}
