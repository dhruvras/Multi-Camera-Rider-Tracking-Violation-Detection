import { Users, Share2, HardHat, AlertCircle } from 'lucide-react'

const KPIS = [
  {
    key: 'uniqueRiders',
    label: 'Unique Riders',
    icon: Users,
    iconStyle: 'bg-blue-900/30 text-blue-400 border-blue-700/50',
    value: ({ riders, dbStats }) =>
      dbStats?.unique_riders != null && dbStats.unique_riders > 0
        ? dbStats.unique_riders
        : riders.length,
    sub: 'Distinct riders tracked in database',
  },
  {
    key: 'crossCamera',
    label: 'Cross-Camera Matches',
    icon: Share2,
    iconStyle: 'bg-indigo-900/30 text-indigo-400 border-indigo-700/50',
    value: ({ riders }) =>
      riders.filter((r) => [r.cam_a, r.cam_b, r.cam_c].filter(Boolean).length >= 2).length,
    sub: 'Riders matched across 2+ cameras',
  },
  {
    key: 'helmetViolations',
    label: 'Helmet Violations',
    icon: HardHat,
    iconStyle: 'bg-amber-900/30 text-amber-400 border-amber-700/50',
    value: ({ violations }) => Number(violations?.no_helmet_count ?? 0) || 0,
    sub: 'Sightings flagged without helmet',
  },
  {
    key: 'tripleRiding',
    label: 'Triple-Riding Alerts',
    icon: AlertCircle,
    iconStyle: 'bg-rose-900/30 text-rose-400 border-rose-700/50',
    value: ({ violations }) => Number(violations?.triple_riding_count ?? 0) || 0,
    sub: 'Sightings with 3+ riders on bike',
  },
]

export default function StatsStrip({ riders = [], violations = {}, dbStats = null }) {
  const safeRiders = Array.isArray(riders) ? riders : []

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      {KPIS.map(({ key, label, icon: Icon, iconStyle, value, sub }) => {
        const val = value({ riders: safeRiders, violations, dbStats })
        const highlight = key === 'tripleRiding' || key === 'helmetViolations'

        return (
          <div key={key} className="card p-5">
            <div className="flex items-center justify-between mb-3">
              <div className={`flex h-9 w-9 items-center justify-center rounded-lg border ${iconStyle}`}>
                <Icon className="h-5 w-5" aria-hidden="true" />
              </div>
              {highlight && val > 0 ? (
                <span className="text-[10px] font-semibold text-rose-300 bg-rose-900/40 px-2 py-0.5 rounded border border-rose-700/50 uppercase tracking-wider">
                  Alert
                </span>
              ) : null}
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-3xl font-bold text-slate-100 ts-id">{val}</span>
              <span className="text-xs font-semibold text-slate-300">{label}</span>
            </div>
            <p className="mt-1.5 text-xs text-slate-400">{sub}</p>
          </div>
        )
      })}
    </div>
  )
}
