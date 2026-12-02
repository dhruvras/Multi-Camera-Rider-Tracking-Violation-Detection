import { useState, useEffect, useCallback } from 'react'
import { AlertCircle, RefreshCw, LayoutGrid, Table as TableIcon, ShieldAlert } from 'lucide-react'
import {
  getRiders,
  getDbStats,
  getViolationsStats,
} from './api/trafficApi'
import Navbar, { Sidebar } from './components/Navbar'
import UploadDrawer from './components/UploadDrawer'
import StatsStrip from './components/StatsStrip'
import FilterBar from './components/FilterBar'
import RidersTable from './components/RidersTable'
import RiderTimelineDrawer from './components/RiderTimelineDrawer'
import ErrorBoundary from './components/ErrorBoundary'

export default function App() {
  const [riders, setRiders] = useState([])
  const [dbStats, setDbStats] = useState(null)
  const [violations, setViolations] = useState(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState(null)

  const [activeView, setActiveView] = useState('overview') // 'overview' | 'violations' | 'ingest'
  const [viewMode, setViewMode] = useState('table') // 'table' | 'grid'
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [selectedRider, setSelectedRider] = useState(null)

  const [query, setQuery] = useState('')
  const [tab, setTab] = useState('all')
  const [activeCams, setActiveCams] = useState(new Set())

  const loadData = useCallback(async ({ background = false } = {}) => {
    if (background) {
      setRefreshing(true)
    } else {
      setLoading(true)
    }
    setError(null)
    try {
      const [riderRows, stats, violationStats] = await Promise.all([
        getRiders(),
        getDbStats(),
        getViolationsStats(),
      ])
      setRiders(Array.isArray(riderRows) ? riderRows : [])
      setDbStats(stats || null)
      setViolations(violationStats || null)
    } catch (err) {
      setError(
        err?.message ||
          'Unable to connect to the backend via /api proxy. Ensure FastAPI is running on 127.0.0.1:8000.'
      )
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  const handleNavigate = (nextView) => {
    setActiveView(nextView)
    if (nextView === 'violations') {
      setTab('violations')
    } else if (nextView === 'overview' && (tab === 'triple' || tab === 'no_helmet' || tab === 'violations')) {
      setTab('all')
    }
  }

  const matchesTab = (r) => {
    switch (tab) {
      case 'violations':
        return r.any_triple_riding || r.any_no_helmet
      case 'triple':
        return r.any_triple_riding
      case 'no_helmet':
        return r.any_no_helmet
      case 'multi':
        return [r.cam_a, r.cam_b, r.cam_c].filter(Boolean).length >= 2
      case 'clean':
        return !r.any_triple_riding && !r.any_no_helmet
      default:
        return true
    }
  }

  const matchesCams = (r) => {
    if (activeCams.size === 0) return true
    return [...activeCams].some((cam) => Boolean(r[cam]))
  }

  const matchesQuery = (r) => {
    if (!query) return true
    return String(r.rider_id || '')
      .toLowerCase()
      .includes(query.trim().toLowerCase())
  }

  const baseRiders =
    activeView === 'violations'
      ? riders.filter((r) => r.any_triple_riding || r.any_no_helmet)
      : riders

  const filtered = baseRiders.filter(
    (r) => matchesQuery(r) && matchesTab(r) && matchesCams(r)
  )

  const violationRiderCount = riders.filter(
    (r) => r.any_triple_riding || r.any_no_helmet
  ).length

  const handleFilters = (next) => {
    setQuery(next.query ?? '')
    setTab(next.tab ?? (activeView === 'violations' ? 'violations' : 'all'))
    setActiveCams(next.activeCams instanceof Set ? next.activeCams : new Set())
  }

  const handleTrackingComplete = useCallback(() => {
    loadData({ background: true })
  }, [loadData])

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-slate-950 text-slate-100 flex">
        <Sidebar
          activeView={activeView}
          onNavigate={handleNavigate}
          violationCount={violationRiderCount}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />

        <div className="flex-1 min-w-0 flex flex-col">
          <Navbar
            activeView={activeView}
            onNavigate={handleNavigate}
            onRefresh={() => loadData({ background: true })}
            refreshing={refreshing}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
          />

          <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
            {error && (
              <div className="rounded-xl bg-red-900/20 border border-red-700/50 p-4">
                <div className="flex items-start gap-3">
                  <AlertCircle className="h-5 w-5 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-semibold text-red-300">Unable to reach backend</p>
                    <p className="text-sm text-red-400 mt-0.5">{error}</p>
                    <button
                      type="button"
                      onClick={() => loadData()}
                      className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-blue-400 hover:text-blue-300"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Retry connection
                    </button>
                  </div>
                </div>
              </div>
            )}

            {loading && !error ? (
              <div className="flex flex-col items-center justify-center py-24">
                <div
                  className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mb-3"
                  aria-hidden="true"
                />
                <p className="text-sm text-slate-400">Loading riders and violation telemetry…</p>
              </div>
            ) : (
              <>
                <div className={activeView === 'ingest' ? 'block' : 'hidden'}>
                  <UploadDrawer onComplete={handleTrackingComplete} />
                </div>

                {activeView !== 'ingest' && (
                  <>
                    <StatsStrip riders={riders} violations={violations} dbStats={dbStats} />

                {activeView === 'violations' && (
                  <div className="card p-4 border-rose-800/50 bg-rose-950/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="h-9 w-9 rounded-lg bg-rose-900/40 border border-rose-700/50 flex items-center justify-center shrink-0">
                        <ShieldAlert className="h-5 w-5 text-rose-400" aria-hidden="true" />
                      </div>
                      <div>
                        <h2 className="text-sm font-bold text-slate-100">
                          Violations Triage Queue
                        </h2>
                        <p className="text-xs text-slate-400">
                          Showing {violationRiderCount} rider(s) flagged for triple riding or missing helmets. Click any row or card to inspect frame evidence.
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                <FilterBar
                  query={query}
                  tab={tab}
                  activeCams={activeCams}
                  mode={activeView === 'violations' ? 'violations' : 'overview'}
                  onChange={handleFilters}
                />

                <section>
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <div className="flex items-center gap-3">
                      <h2 className="text-lg font-bold text-slate-100">
                        {activeView === 'violations' ? 'Flagged Riders' : 'Riders Explorer'}
                      </h2>
                      <span className="text-xs font-semibold text-slate-300 bg-slate-800 px-2.5 py-1 rounded-md border border-slate-700 ts-id">
                        {filtered.length} of {baseRiders.length} riders
                      </span>
                    </div>

                    <div
                      className="inline-flex rounded-lg bg-slate-900 border border-slate-700 p-0.5"
                      role="group"
                      aria-label="Explorer view mode"
                    >
                      <button
                        type="button"
                        onClick={() => setViewMode('table')}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                          viewMode === 'table'
                            ? 'bg-blue-600 text-white shadow-sm'
                            : 'text-slate-400 hover:text-slate-100'
                        }`}
                        aria-pressed={viewMode === 'table'}
                      >
                        <TableIcon className="h-3.5 w-3.5" aria-hidden="true" />
                        Table View
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode('grid')}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                          viewMode === 'grid'
                            ? 'bg-blue-600 text-white shadow-sm'
                            : 'text-slate-400 hover:text-slate-100'
                        }`}
                        aria-pressed={viewMode === 'grid'}
                      >
                        <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                        Evidence Grid
                      </button>
                    </div>
                  </div>

                      <RidersTable
                        riders={filtered}
                        viewMode={viewMode}
                        onInspect={(riderId) => setSelectedRider(riderId)}
                      />
                    </section>
                  </>
                )}
              </>
            )}
          </main>
        </div>

        <RiderTimelineDrawer
          open={Boolean(selectedRider)}
          riderId={selectedRider}
          onClose={() => setSelectedRider(null)}
        />
      </div>
    </ErrorBoundary>
  )
}
