import { Search, RotateCcw, ArrowRight, Camera } from 'lucide-react'

const OVERVIEW_TABS = [
  { key: 'all', label: 'All Riders' },
  { key: 'violations', label: 'Violations Only' },
  { key: 'multi', label: 'Multi-Camera Path' },
  { key: 'clean', label: 'Clean' },
]

const VIOLATION_TABS = [
  { key: 'violations', label: 'All Violations' },
  { key: 'triple', label: 'Triple Riding' },
  { key: 'no_helmet', label: 'No Helmet' },
]

const CAMERAS = [
  {
    key: 'cam_a',
    label: 'Cam A',
    sub: 'Entry',
    activeClass: 'bg-blue-600 text-white border-blue-500 shadow-sm',
    dotClass: 'bg-blue-400',
  },
  {
    key: 'cam_b',
    label: 'Cam B',
    sub: 'Mid',
    activeClass: 'bg-indigo-600 text-white border-indigo-500 shadow-sm',
    dotClass: 'bg-indigo-400',
  },
  {
    key: 'cam_c',
    label: 'Cam C',
    sub: 'Exit',
    activeClass: 'bg-purple-600 text-white border-purple-500 shadow-sm',
    dotClass: 'bg-purple-400',
  },
]

export default function FilterBar({
  query = '',
  tab = 'all',
  activeCams = new Set(),
  mode = 'overview',
  onChange,
}) {
  const tabs = mode === 'violations' ? VIOLATION_TABS : OVERVIEW_TABS
  const defaultTab = mode === 'violations' ? 'violations' : 'all'

  const emit = (next) => {
    if (typeof onChange === 'function') {
      onChange({
        query: next.query ?? query,
        tab: next.tab ?? tab,
        activeCams: next.activeCams ?? activeCams,
      })
    }
  }

  const handleTab = (key) => emit({ tab: key })

  const handleCamToggle = (key) => {
    const next = new Set(activeCams)
    if (next.has(key)) {
      next.delete(key)
    } else {
      next.add(key)
    }
    emit({ activeCams: next })
  }

  const handleQueryChange = (e) => emit({ query: e.target.value })

  const clearAll = () =>
    emit({ query: '', tab: defaultTab, activeCams: new Set() })

  const hasFilters = query.length > 0 || tab !== defaultTab || activeCams.size > 0

  return (
    <div className="card p-4 space-y-4">
      <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
        {/* Search Rider ID */}
        <div className="relative w-full lg:w-72">
          <Search
            className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            placeholder="Search Rider ID (e.g. RIDER_001)…"
            value={query}
            onChange={handleQueryChange}
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-700 rounded-lg bg-slate-800/80 text-slate-100 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-colors placeholder-slate-500"
            aria-label="Search by rider ID"
          />
        </div>

        {/* Status / Triage Tabs */}
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Rider filter tabs">
          {tabs.map((t) => {
            const active = tab === t.key
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => handleTab(t.key)}
                className={`whitespace-nowrap px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  active
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'bg-slate-800 text-slate-400 border border-slate-700 hover:bg-slate-700 hover:text-slate-100'
                }`}
                role="tab"
                aria-selected={active}
              >
                {t.label}
              </button>
            )
          })}
        </div>

        {hasFilters && (
          <button
            type="button"
            onClick={clearAll}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-300 bg-red-900/25 border border-red-700/50 rounded-lg hover:bg-red-900/40 transition-colors shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset filters
          </button>
        )}
      </div>

      {/* 3-Node Interactive Camera Topology Bar */}
      <div className="pt-3 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <Camera className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
          <span className="font-semibold uppercase tracking-wider text-[11px] text-slate-400">
            Camera Topology Filter
          </span>
          <span className="text-slate-500 hidden md:inline">
            (Select nodes to filter riders seen on those cameras)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {CAMERAS.map((c, idx) => {
            const active = activeCams.has(c.key)
            return (
              <div key={c.key} className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleCamToggle(c.key)}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    active
                      ? c.activeClass
                      : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:bg-slate-700 hover:text-slate-100'
                  }`}
                  aria-pressed={active}
                >
                  <span className={`h-2 w-2 rounded-full ${active ? 'bg-white' : c.dotClass}`} />
                  <span>{c.label}</span>
                  <span className={`text-[10px] ${active ? 'text-white/80' : 'text-slate-500'}`}>
                    {c.sub}
                  </span>
                </button>
                {idx < CAMERAS.length - 1 && (
                  <ArrowRight className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
                )}
              </div>
            )
          })}

          {activeCams.size > 0 && (
            <button
              type="button"
              onClick={() => emit({ activeCams: new Set() })}
              className="ml-1 text-xs font-medium text-slate-400 hover:text-slate-100 underline underline-offset-4 px-2 py-1"
            >
              Clear
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
