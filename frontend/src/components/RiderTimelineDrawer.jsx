import React, { useState, useEffect, useMemo } from 'react'
import { X, Camera, ShieldAlert, Image as ImageIcon, ExternalLink } from 'lucide-react'
import { getRiderTimeline, evidenceUrl } from '../api/trafficApi'
import { hhmmss, friendlyTimestamp } from '../utils/time'

const PAGE_SIZE = 24

function SightingImage({ src, alt }) {
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [src])

  if (!src || failed) {
    return (
      <div className="h-full w-full bg-slate-800 flex flex-col items-center justify-center gap-1 text-slate-500">
        <ImageIcon className="h-8 w-8" aria-hidden="true" />
        <span className="text-xs">Evidence image unavailable</span>
      </div>
    )
  }

  return (
    <img
      src={src}
      alt={alt}
      className="h-full w-full object-cover"
      loading="lazy"
      onError={() => setFailed(true)}
    />
  )
}

export default function RiderTimelineDrawer({ open, riderId, onClose }) {
  const [sightings, setSightings] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const [onlyWithImages, setOnlyWithImages] = useState(false)

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && typeof onClose === 'function') {
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  useEffect(() => {
    if (!riderId || !open) {
      setSightings([])
      setVisibleCount(PAGE_SIZE)
      return
    }

    let mounted = true
    setSightings([])
    setVisibleCount(PAGE_SIZE)
    setOnlyWithImages(false)
    setLoading(true)
    setError(null)

    getRiderTimeline(riderId)
      .then((data) => {
        if (!mounted) return
        setSightings(Array.isArray(data?.sightings) ? data.sightings : [])
        setLoading(false)
      })
      .catch((err) => {
        if (!mounted) return
        setError(err?.message || 'Failed to load rider timeline.')
        setLoading(false)
      })

    return () => {
      mounted = false
    }
  }, [riderId, open])

  const chronological = useMemo(
    () =>
      [...sightings].sort((a, b) =>
        String(a?.timestamp || '').localeCompare(String(b?.timestamp || ''))
      ),
    [sightings]
  )

  const cameraProgression = useMemo(() => {
    const hops = []
    for (const s of chronological) {
      const cam = String(s.camera_id || 'CAM').toUpperCase()
      if (hops.length === 0 || hops[hops.length - 1].cam !== cam) {
        hops.push({ cam, count: 1, key: `${cam}-${hops.length}` })
      } else {
        hops[hops.length - 1].count += 1
      }
    }
    return hops
  }, [chronological])

  const withImagesCount = useMemo(
    () => chronological.filter((s) => s.image_available && evidenceUrl(s.image_path)).length,
    [chronological]
  )

  const displayed = useMemo(() => {
    if (!onlyWithImages) return chronological
    return chronological.filter((s) => s.image_available && evidenceUrl(s.image_path))
  }, [chronological, onlyWithImages])

  const visibleSightings = displayed.slice(0, visibleCount)
  const remaining = Math.max(0, displayed.length - visibleSightings.length)

  if (!open) return null

  return (
    <>
      <div
        className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-40 transition-opacity"
        onClick={onClose}
      />
      <div
        className="fixed inset-y-0 right-0 z-50 w-full max-w-md bg-slate-900 border-l border-slate-700 shadow-2xl flex flex-col slide-in"
        role="dialog"
        aria-modal="true"
        aria-label="Rider investigation drawer"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950">
          <div>
            <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Rider Investigation
            </p>
            <h2 className="ts-id text-base font-bold text-slate-100">{riderId}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 rounded-lg p-1.5"
            aria-label="Close rider drawer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="overflow-y-auto flex-1 p-6">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-12">
              <div
                className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mb-3"
                aria-hidden="true"
              />
              <p className="text-sm text-slate-400">Loading chronological sightings…</p>
            </div>
          ) : error ? (
            <div className="flex flex-col items-center justify-center py-12 px-4 rounded-lg bg-red-900/20 border border-red-700/50">
              <ShieldAlert className="h-8 w-8 text-red-400 mb-2" aria-hidden="true" />
              <p className="text-sm text-red-300 text-center">{error}</p>
              <button
                type="button"
                onClick={onClose}
                className="mt-3 text-xs font-medium text-blue-400 hover:underline"
              >
                Back to dashboard
              </button>
            </div>
          ) : chronological.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 rounded-lg bg-slate-800/50 border border-slate-700">
              <Camera className="h-8 w-8 text-slate-500 mb-2" aria-hidden="true" />
              <p className="text-sm text-slate-400">No sightings found for this rider.</p>
            </div>
          ) : (
            <>
              <div className="mb-5">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    Cross-Camera Progression
                  </p>
                  <span className="text-xs text-slate-400 ts-id">
                    {chronological.length} sighting{chronological.length === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {cameraProgression.map((hop, i) => (
                    <React.Fragment key={hop.key}>
                      <span className="inline-flex h-7 items-center gap-1.5 rounded-md bg-blue-900/30 border border-blue-700/50 px-2.5 py-1 text-[10px] font-bold text-blue-300">
                        <span className="h-4 w-4 rounded-full bg-blue-900/60 flex items-center justify-center text-[9px] border border-blue-700/50">
                          {i + 1}
                        </span>
                        {hop.cam}
                        <span className="text-[9px] text-blue-400/80 ts-id">×{hop.count}</span>
                      </span>
                      {i < cameraProgression.length - 1 && (
                        <span className="text-slate-500 text-xs" aria-hidden="true">
                          →
                        </span>
                      )}
                    </React.Fragment>
                  ))}
                </div>
              </div>

              {withImagesCount > 0 && withImagesCount < chronological.length && (
                <div className="mb-4 flex items-center justify-between gap-2 rounded-lg bg-slate-950/70 border border-slate-800 px-3 py-2">
                  <span className="text-xs text-slate-400">
                    {withImagesCount} sighting{withImagesCount === 1 ? '' : 's'} with crops
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setOnlyWithImages((v) => !v)
                      setVisibleCount(PAGE_SIZE)
                    }}
                    className={`text-xs font-medium px-2.5 py-1 rounded-md border transition-colors ${
                      onlyWithImages
                        ? 'bg-blue-600 text-white border-blue-500'
                        : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                    }`}
                  >
                    {onlyWithImages ? 'Showing crops only' : 'Show crops only'}
                  </button>
                </div>
              )}

              <div className="space-y-4">
                {visibleSightings.map((s, idx) => {
                  const rawThumb = evidenceUrl(s.image_path)
                  const thumb = s.image_available ? rawThumb : null
                  const camLabel = String(s.camera_id || 'CAM').toUpperCase()
                  const isTriple = Boolean(s.is_triple_riding)
                  const hasHelmet = Boolean(s.has_helmet)
                  const riderCount = Number(s.rider_count ?? 1) || 1

                  return (
                    <div
                      key={s.id ?? idx}
                      className="card overflow-hidden fade-up"
                      style={{ animationDelay: `${Math.min(idx, 6) * 30}ms` }}
                    >
                      <div className="relative h-48 overflow-hidden bg-slate-950">
                        <SightingImage src={thumb} alt={`Evidence from ${camLabel}`} />
                        <div className="absolute top-2 left-2 bg-slate-950/90 text-white text-[10px] font-bold px-2 py-1 rounded uppercase tracking-wider border border-slate-700">
                          {camLabel}
                        </div>
                        <div className="absolute top-2 right-2 flex gap-1.5">
                          {isTriple && (
                            <span className="inline-flex items-center rounded bg-rose-600/95 text-white px-2 py-0.5 text-[10px] font-bold">
                              Triple Riding
                            </span>
                          )}
                          {!hasHelmet && (
                            <span className="inline-flex items-center rounded bg-amber-600/95 text-white px-2 py-0.5 text-[10px] font-bold">
                              No Helmet
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="p-4">
                        <div className="flex items-start justify-between gap-2 mb-2">
                          <div className="flex items-baseline gap-1.5">
                            <span className="text-sm font-semibold text-slate-100 ts-id">
                              Sighting #{s.id}
                            </span>
                            <span className="text-xs text-slate-400">
                              • {riderCount} rider{riderCount === 1 ? '' : 's'}
                            </span>
                          </div>
                          <span
                            className={`badge ${
                              hasHelmet
                                ? 'bg-emerald-900/30 text-emerald-400 border border-emerald-700/50'
                                : 'bg-rose-900/30 text-rose-400 border border-rose-700/50'
                            }`}
                          >
                            {hasHelmet ? 'Helmet' : 'No Helmet'}
                          </span>
                        </div>
                        <div className="mb-2">
                          <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-0.5">
                            Timestamp
                          </p>
                          <span
                            className="ts-id text-xs text-slate-300"
                            title={friendlyTimestamp(s.timestamp)}
                          >
                            {friendlyTimestamp(s.timestamp)} ({hhmmss(s.timestamp)})
                          </span>
                        </div>
                        {thumb && (
                          <a
                            href={thumb}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-blue-400 hover:text-blue-300 hover:underline transition-colors mt-1"
                          >
                            View full image
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>

              {remaining > 0 && (
                <div className="mt-5 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                    className="btn-ghost text-xs w-full"
                  >
                    Load {Math.min(PAGE_SIZE, remaining)} more ({remaining} remaining)
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        <div className="border-t border-slate-800 bg-slate-950 px-6 py-3 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="btn-ghost text-xs px-4 py-1.5"
          >
            Close
          </button>
        </div>
      </div>
    </>
  )
}
