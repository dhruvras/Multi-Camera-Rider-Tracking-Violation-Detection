import { useState, useEffect } from 'react'
import { MoreHorizontal, Eye, Image as ImageIcon } from 'lucide-react'
import { hhmmss } from '../utils/time'
import { evidenceUrl } from '../api/trafficApi'

const CAM_ORDER = ['cam_a', 'cam_b', 'cam_c']
const CAM_LABEL = { cam_a: 'A', cam_b: 'B', cam_c: 'C' }
const CAM_COLOR_BG = {
  cam_a: 'bg-blue-600',
  cam_b: 'bg-indigo-600',
  cam_c: 'bg-purple-600',
}
const CAM_BORDER = {
  cam_a: 'border-blue-500',
  cam_b: 'border-indigo-500',
  cam_c: 'border-purple-500',
}

function RiderThumbnail({ src, riderId, className = 'h-11 w-11 rounded-lg' }) {
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [src])

  if (!src || failed) {
    return (
      <div
        className={`${className} bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-500`}
        aria-label={`No preview for ${riderId}`}
      >
        <ImageIcon className="h-4 w-4" aria-hidden="true" />
      </div>
    )
  }

  return (
    <img
      src={src}
      alt={`Evidence crop for ${riderId}`}
      className={`${className} object-cover border border-slate-600 bg-slate-800`}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  )
}

function ComplianceBadges({ rider }) {
  const badges = []
  if (rider.any_triple_riding) {
    badges.push(
      <span
        key="triple"
        className="badge bg-rose-900/40 text-rose-300 border border-rose-700/60"
        title="Triple Riding Violation"
      >
        Triple Riding
      </span>
    )
  }
  if (rider.any_no_helmet) {
    badges.push(
      <span
        key="helmet"
        className="badge bg-amber-900/40 text-amber-300 border border-amber-700/60"
        title="No Helmet Violation"
      >
        No Helmet
      </span>
    )
  }
  if (badges.length === 0) {
    badges.push(
      <span
        key="clean"
        className="badge bg-emerald-900/30 text-emerald-400 border border-emerald-700/50"
        title="No violations detected"
      >
        Clean
      </span>
    )
  }
  return <div className="flex flex-wrap gap-1">{badges}</div>
}

function CameraRoutePills({ rider }) {
  const routeActive = CAM_ORDER.map((c) => Boolean(rider[c]))
  const hasRoute = routeActive.some(Boolean)

  if (!hasRoute) {
    return <span className="text-[11px] text-slate-500 italic">No route</span>
  }

  return (
    <div className="flex items-center gap-1">
      {CAM_ORDER.map((cam, i) => {
        const present = routeActive[i]
        const isLast = i === CAM_ORDER.length - 1
        return (
          <div key={cam} className="inline-flex items-center gap-1">
            <span
              className={`inline-flex items-center justify-center h-6 w-6 rounded-md text-[11px] font-bold border ${
                present
                  ? `${CAM_COLOR_BG[cam]} text-white ${CAM_BORDER[cam]}`
                  : 'bg-slate-800 text-slate-500 border-slate-700'
              }`}
              title={`${cam.toUpperCase()}: ${present ? 'Seen' : 'Not seen'}`}
            >
              {CAM_LABEL[cam]}
            </span>
            {!isLast && (
              <span
                className={`text-[11px] ${
                  present && routeActive[i + 1] ? 'text-blue-400' : 'text-slate-600'
                }`}
                aria-hidden="true"
              >
                →
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}

export default function RidersTable({ riders = [], viewMode = 'table', onInspect }) {
  const safeRiders = Array.isArray(riders) ? riders : []

  const handleInspect = (riderId) => {
    if (typeof onInspect === 'function') onInspect(riderId)
  }

  if (safeRiders.length === 0) {
    return (
      <div className="card flex flex-col items-center justify-center py-16 px-6 text-center">
        <div className="h-14 w-14 rounded-full bg-slate-800/70 flex items-center justify-center mb-3 border border-slate-700">
          <MoreHorizontal className="h-6 w-6 text-slate-500" aria-hidden="true" />
        </div>
        <h3 className="text-base font-semibold text-slate-100 mb-1">No matching riders</h3>
        <p className="text-sm text-slate-400 max-w-md">
          Try clearing your search or camera filters, or upload new clips in Camera Ingest to run tracking.
        </p>
      </div>
    )
  }

  if (viewMode === 'grid') {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {safeRiders.map((r) => {
          const thumbUrl = evidenceUrl(r.image_path)
          const firstSeen = hhmmss(r.first_timestamp)
          const lastSeen = hhmmss(r.last_timestamp)

          return (
            <div
              key={r.rider_id}
              onClick={() => handleInspect(r.rider_id)}
              className="card overflow-hidden cursor-pointer hover:border-blue-500/60 transition-colors flex flex-col group"
            >
              <div className="relative h-44 w-full bg-slate-950 overflow-hidden">
                <RiderThumbnail
                  src={thumbUrl}
                  riderId={r.rider_id}
                  className="h-full w-full rounded-none border-0"
                />
                <div className="absolute top-2.5 left-2.5 bg-slate-950/85 backdrop-blur-sm text-slate-100 px-2.5 py-1 rounded-md border border-slate-700 text-xs font-bold ts-id">
                  {r.rider_id}
                </div>
                <div className="absolute top-2.5 right-2.5 bg-slate-950/85 backdrop-blur-sm text-slate-300 px-2 py-0.5 rounded-md border border-slate-700 text-[11px] font-medium ts-id">
                  {r.total_sightings} sightings
                </div>
              </div>

              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between gap-2">
                  <CameraRoutePills rider={r} />
                  <span className="text-xs text-slate-400 ts-id">
                    {r.max_rider_count} {r.max_rider_count === 1 ? 'rider' : 'riders'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800">
                  <ComplianceBadges rider={r} />
                  <span className="text-[11px] text-slate-400 ts-id shrink-0">
                    {firstSeen}
                    {lastSeen !== firstSeen ? `–${lastSeen}` : ''}
                  </span>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    )
  }

  return (
    <div className="card overflow-hidden flex flex-col">
      <div className="overflow-y-auto overflow-x-auto md:overflow-x-visible max-h-[62vh]">
        <table className="w-full min-w-[680px] md:min-w-0 text-left border-collapse table-fixed">
          <thead>
            <tr className="bg-slate-900/95 border-b border-slate-700 sticky top-0 z-10">
              <th className="px-4 py-3.5 text-[10px] font-semibold text-slate-400 uppercase tracking-wider w-[22%]">
                Rider
              </th>
              <th className="px-4 py-3.5 text-[10px] font-semibold text-slate-400 uppercase tracking-wider w-[18%]">
                Camera Route
              </th>
              <th className="px-4 py-3.5 text-[10px] font-semibold text-slate-400 uppercase tracking-wider w-[22%]">
                Sightings &amp; Window
              </th>
              <th className="px-4 py-3.5 text-[10px] font-semibold text-slate-400 uppercase tracking-wider w-[11%] text-center">
                Passengers
              </th>
              <th className="px-4 py-3.5 text-[10px] font-semibold text-slate-400 uppercase tracking-wider w-[16%]">
                Compliance
              </th>
              <th className="px-4 py-3.5 text-[10px] font-semibold text-slate-400 uppercase tracking-wider w-[11%] text-right">
                Action
              </th>
            </tr>
          </thead>
          <tbody>
            {safeRiders.map((r) => {
              const firstSeen = r.first_timestamp || '—'
              const lastSeen = r.last_timestamp || '—'
              const thumbUrl = evidenceUrl(r.image_path)
              const count = r.max_rider_count || 1
              const severe = count >= 3
              const shortTag = String(r.rider_id || '??').slice(-3).toUpperCase()

              return (
                <tr
                  key={r.rider_id}
                  onClick={() => handleInspect(r.rider_id)}
                  className="border-b border-slate-800/80 hover:bg-slate-800/50 transition-colors cursor-pointer group"
                >
                  {/* (1) Rider — thumbnail + monospace rider_id */}
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="relative h-11 w-11 shrink-0">
                        <RiderThumbnail src={thumbUrl} riderId={r.rider_id} />
                        <span className="absolute -right-1 -bottom-1 flex h-4 px-1 items-center justify-center rounded-full bg-slate-950 border border-slate-600 text-[8px] font-bold text-slate-200 ts-id">
                          {shortTag}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <div className="ts-id text-sm font-bold text-slate-100 truncate" title={r.rider_id}>
                          {r.rider_id}
                        </div>
                      </div>
                    </div>
                  </td>

                  {/* (2) Camera Route */}
                  <td className="px-4 py-3.5">
                    <CameraRoutePills rider={r} />
                  </td>

                  {/* (3) Sightings & Window */}
                  <td className="px-4 py-3.5">
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <span className="ts-id text-sm font-bold text-slate-100">
                        {r.total_sightings} sighting{r.total_sightings === 1 ? '' : 's'}
                      </span>
                      <span
                        className="text-[11px] text-slate-400 ts-id truncate"
                        title={`${firstSeen} → ${lastSeen}`}
                      >
                        {hhmmss(firstSeen)} – {hhmmss(lastSeen)}
                      </span>
                    </div>
                  </td>

                  {/* (4) Max Riders / Passengers */}
                  <td className="px-4 py-3.5 text-center">
                    <span
                      className={`badge px-2.5 py-0.5 ts-id ${
                        severe
                          ? 'bg-rose-900/40 text-rose-300 border border-rose-700/60'
                          : count === 2
                            ? 'bg-amber-900/40 text-amber-300 border border-amber-700/60'
                            : 'bg-slate-800 text-slate-300 border border-slate-600'
                      }`}
                      title={`Max riders on bike: ${count}`}
                    >
                      {count}
                    </span>
                  </td>

                  {/* (5) Compliance */}
                  <td className="px-4 py-3.5">
                    <ComplianceBadges rider={r} />
                  </td>

                  {/* (6) Action */}
                  <td className="px-4 py-3.5 text-right">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        handleInspect(r.rider_id)
                      }}
                      className="btn-ghost text-xs px-2.5 py-1.5"
                      aria-label={`Inspect ${r.rider_id}`}
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="hidden xl:inline">Inspect</span>
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
