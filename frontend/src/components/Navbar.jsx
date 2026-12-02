import { useState, useEffect } from 'react'
import {
  Activity,
  LayoutDashboard,
  ShieldAlert,
  UploadCloud,
  RefreshCw,
  Camera,
  Menu,
  X,
} from 'lucide-react'
import { getDbStats } from '../api/trafficApi'

const NAV_ITEMS = [
  {
    id: 'overview',
    label: 'Tracking Overview',
    description: 'All riders & cross-camera paths',
    icon: LayoutDashboard,
  },
  {
    id: 'violations',
    label: 'Violations Triage',
    description: 'Helmet & triple-riding alerts',
    icon: ShieldAlert,
  },
  {
    id: 'ingest',
    label: 'Camera Ingest',
    description: 'Upload clips & run Re-ID',
    icon: UploadCloud,
  },
]

export function useBackendStatus() {
  const [backendOnline, setBackendOnline] = useState(null)
  const [dbSummary, setDbSummary] = useState(null)

  useEffect(() => {
    let mounted = true

    const check = async () => {
      try {
        const stats = await getDbStats()
        if (mounted) {
          setBackendOnline(true)
          setDbSummary(stats)
        }
      } catch {
        if (mounted) setBackendOnline(false)
      }
    }

    check()
    const timer = setInterval(check, 8000)
    return () => {
      mounted = false
      clearInterval(timer)
    }
  }, [])

  return { backendOnline, dbSummary }
}

export function Sidebar({ activeView, onNavigate, violationCount = 0, mobileOpen, onCloseMobile }) {
  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-40 lg:hidden"
          onClick={onCloseMobile}
        />
      )}

      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 lg:z-30 h-screen w-64 shrink-0 bg-slate-900/95 border-r border-slate-800 flex flex-col transition-transform duration-200 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
        aria-label="Primary Navigation"
      >
        <div className="flex h-16 items-center justify-between px-5 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white shadow-sm">
              <Camera className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <span className="font-bold text-base text-slate-100 tracking-tight block leading-tight">
                Traffic<span className="text-blue-400">System</span>
              </span>
              <span className="text-[10px] text-slate-400 uppercase tracking-wider">
                Multi-Cam Re-ID
              </span>
            </div>
          </div>
          <button
            onClick={onCloseMobile}
            className="lg:hidden text-slate-400 hover:text-slate-200 p-1 rounded-lg"
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto">
          <p className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Workspace
          </p>
          {NAV_ITEMS.map(({ id, label, description, icon: Icon }) => {
            const active = activeView === id
            return (
              <button
                key={id}
                onClick={() => {
                  onNavigate(id)
                  if (onCloseMobile) onCloseMobile()
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors ${
                  active
                    ? 'bg-blue-600/20 text-blue-300 border border-blue-500/40 shadow-sm'
                    : 'text-slate-300 border border-transparent hover:bg-slate-800/80 hover:text-slate-100'
                }`}
                aria-current={active ? 'page' : undefined}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${active ? 'text-blue-400' : 'text-slate-400'}`}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold truncate">{label}</span>
                    {id === 'violations' && violationCount > 0 && (
                      <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-rose-900/60 text-rose-300 border border-rose-700/60 ts-id">
                        {violationCount}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400 truncate">{description}</p>
                </div>
              </button>
            )
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 text-[11px] text-slate-500">
          <div className="flex items-center justify-between mb-1">
            <span>Topology</span>
            <span className="font-mono text-slate-400">3 Nodes</span>
          </div>
          <p className="font-mono text-[10px] text-slate-400">cam_a → cam_b → cam_c</p>
        </div>
      </aside>
    </>
  )
}

export default function Navbar({
  activeView,
  onNavigate,
  onRefresh,
  refreshing,
  onOpenMobileMenu,
}) {
  const { backendOnline, dbSummary } = useBackendStatus()

  const statusLabel =
    backendOnline === null
      ? 'Checking…'
      : backendOnline
        ? 'Backend Online'
        : 'Backend Offline'

  const statusClasses =
    backendOnline === null
      ? { text: 'text-slate-400', dot: 'bg-slate-500', pill: 'bg-slate-800/80 border-slate-700', pulse: 'animate-pulse' }
      : backendOnline
        ? { text: 'text-emerald-400', dot: 'bg-emerald-400', pill: 'bg-emerald-950/50 border-emerald-700/50', pulse: '' }
        : { text: 'text-red-400', dot: 'bg-red-400', pill: 'bg-red-950/50 border-red-700/50', pulse: '' }

  const activeItem = NAV_ITEMS.find((n) => n.id === activeView) || NAV_ITEMS[0]

  return (
    <header className="sticky top-0 z-30 bg-slate-950/90 border-b border-slate-800 backdrop-blur-md">
      <div className="px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={onOpenMobileMenu}
            className="lg:hidden text-slate-400 hover:text-slate-100 p-1.5 rounded-lg border border-slate-800 bg-slate-900"
            aria-label="Open navigation menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold text-slate-100 truncate">
              {activeItem.label}
            </h1>
            <p className="text-xs text-slate-400 hidden sm:block truncate">
              {activeItem.description}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {backendOnline && dbSummary && (
            <span className="hidden md:inline-flex items-center gap-1.5 text-xs text-slate-400 bg-slate-900 px-2.5 py-1 rounded-lg border border-slate-800 ts-id">
              <span>{dbSummary.total_sightings} sightings</span>
            </span>
          )}

          <div
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full border ${statusClasses.pill}`}
            title={statusLabel}
          >
            <Activity className="h-3.5 w-3.5 text-slate-400 hidden sm:block" aria-hidden="true" />
            <span className={`h-2 w-2 rounded-full ${statusClasses.dot} ${statusClasses.pulse}`} />
            <span className={`text-xs font-semibold tracking-wide ${statusClasses.text}`}>
              {statusLabel}
            </span>
          </div>

          {typeof onRefresh === 'function' && (
            <button
              onClick={onRefresh}
              disabled={refreshing}
              className="btn-ghost text-xs px-3 py-1.5"
              title="Refresh dashboard data"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          )}

          {activeView !== 'ingest' && (
            <button
              onClick={() => onNavigate('ingest')}
              className="btn-primary text-xs px-3 py-1.5"
            >
              <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Ingest Clips</span>
            </button>
          )}
        </div>
      </div>
    </header>
  )
}
