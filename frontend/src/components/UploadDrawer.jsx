import { useState, useEffect, useRef, useCallback } from 'react'
import {
  Upload,
  Film,
  Play,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  X,
} from 'lucide-react'
import {
  uploadClip,
  startTracking,
  getTrackingStatus,
} from '../api/trafficApi'

const CAMERAS = [
  {
    id: 'cam_a',
    label: 'Camera A',
    clipTarget: 'clip1.mp4',
    dotClass: 'bg-blue-500',
    badgeClass: 'text-blue-300 bg-blue-950/60 border-blue-800/60',
  },
  {
    id: 'cam_b',
    label: 'Camera B',
    clipTarget: 'clip2.mp4',
    dotClass: 'bg-indigo-500',
    badgeClass: 'text-indigo-300 bg-indigo-950/60 border-indigo-800/60',
  },
  {
    id: 'cam_c',
    label: 'Camera C',
    clipTarget: 'clip3.mp4',
    dotClass: 'bg-purple-500',
    badgeClass: 'text-purple-300 bg-purple-950/60 border-purple-800/60',
  },
]

export default function UploadDrawer({ onComplete }) {
  const [selectedFiles, setSelectedFiles] = useState({})
  const [uploadStatus, setUploadStatus] = useState({}) // cam -> 'idle'|'uploading'|'success'|'error'
  const [uploadMessage, setUploadMessage] = useState({})
  const [tracking, setTracking] = useState('idle') // 'idle'|'running'|'completed'|'failed'
  const [taskId, setTaskId] = useState(null)
  const [trackingError, setTrackingError] = useState(null)
  const [clipsFound, setClipsFound] = useState({})
  const [dragoverCam, setDragoverCam] = useState(null)

  const intervalRef = useRef(null)

  // ---------- Single polling loop (1.5s), cleared on unmount / completion ----------
  useEffect(() => {
    if (!taskId || tracking !== 'running') return

    let mounted = true

    const clearPoller = () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
        intervalRef.current = null
      }
    }

    const poll = async () => {
      try {
        const status = await getTrackingStatus(taskId)
        if (!mounted) return

        if (status?.status === 'completed') {
          clearPoller()
          setTracking('completed')
          setClipsFound(status.clips_found || {})
          if (typeof onComplete === 'function') onComplete()
        } else if (status?.status === 'failed' || status?.status === 'not_found') {
          clearPoller()
          setTracking('failed')
          setTrackingError(
            status?.error || 'Tracking pipeline failed or task was lost.'
          )
        }
      } catch {
        // Swallow transient poll errors; keep polling until completion.
      }
    }

    poll()
    intervalRef.current = setInterval(poll, 1500)

    return () => {
      mounted = false
      clearPoller()
    }
  }, [taskId, tracking, onComplete])

  // ---------- Upload helper declared BEFORE handleFileSelect (no TDZ error) ----------
  const handleUpload = useCallback(async (camId, explicitFile = null) => {
    const file = explicitFile || selectedFiles[camId]
    if (!file) return

    setUploadStatus((prev) => ({ ...prev, [camId]: 'uploading' }))
    setUploadMessage((prev) => ({ ...prev, [camId]: 'Uploading video…' }))

    try {
      const data = await uploadClip(camId, file)
      setUploadStatus((prev) => ({ ...prev, [camId]: 'success' }))
      setUploadMessage((prev) => ({
        ...prev,
        [camId]: data?.message || `Uploaded for ${camId}`,
      }))
    } catch (err) {
      setUploadStatus((prev) => ({ ...prev, [camId]: 'error' }))
      setUploadMessage((prev) => ({
        ...prev,
        [camId]: err?.message || 'Upload failed.',
      }))
    }
  }, [selectedFiles])

  const handleFileSelect = useCallback(
    (camId, files) => {
      if (!files || files.length === 0) return
      const file = files[0]
      setSelectedFiles((prev) => ({ ...prev, [camId]: file }))
      setUploadStatus((prev) => ({ ...prev, [camId]: 'idle' }))
      setUploadMessage((prev) => ({ ...prev, [camId]: '' }))
      handleUpload(camId, file)
    },
    [handleUpload]
  )

  const handleDrop = useCallback(
    (camId, e) => {
      e.preventDefault()
      setDragoverCam(null)
      handleFileSelect(camId, e.dataTransfer?.files)
    },
    [handleFileSelect]
  )

  const removeFile = (camId) => {
    setSelectedFiles((prev) => {
      const next = { ...prev }
      delete next[camId]
      return next
    })
    setUploadStatus((prev) => {
      const next = { ...prev }
      delete next[camId]
      return next
    })
    setUploadMessage((prev) => {
      const next = { ...prev }
      delete next[camId]
      return next
    })
  }

  const anyUploading = Object.values(uploadStatus).some((s) => s === 'uploading')
  const anyUploadError = Object.entries(selectedFiles).some(
    ([camId, file]) => Boolean(file) && uploadStatus[camId] === 'error'
  )
  const readyCount = Object.keys(selectedFiles).filter(
    (camId) => uploadStatus[camId] === 'success'
  ).length

  const handleRunTracking = async () => {
    if (anyUploading) {
      setTrackingError('Please wait for active uploads to finish first.')
      return
    }
    if (anyUploadError) {
      setTrackingError('One or more selected clips failed to upload. Retry or remove them before running tracking.')
      return
    }

    setTrackingError(null)
    setTracking('running')

    try {
      const data = await startTracking()
      setClipsFound(data?.clips_found || {})

      if (!data?.clips_found || Object.keys(data.clips_found).length === 0) {
        setTracking('completed')
        setTaskId(null)
        setTrackingError('No video clips found on the server. Upload at least one clip first.')
        return
      }

      if (data?.task_id) {
        setTaskId(data.task_id)
      } else {
        setTracking('failed')
        setTrackingError('Backend did not return a tracking task ID.')
      }
    } catch (err) {
      setTracking('failed')
      setTrackingError(err?.message || 'Failed to start tracking.')
      setTaskId(null)
    }
  }

  const statusIcon = (status) => {
    switch (status) {
      case 'success':
        return <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
      case 'error':
        return <AlertTriangle className="h-4 w-4 text-red-400" aria-hidden="true" />
      case 'uploading':
        return <RefreshCw className="h-4 w-4 text-blue-400 animate-spin" aria-hidden="true" />
      default:
        return <Upload className="h-4 w-4 text-slate-400" aria-hidden="true" />
    }
  }

  return (
    <section className="card p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-800">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-100">
            <Film className="h-5 w-5 text-blue-400" aria-hidden="true" />
            3-Camera Video Ingest &amp; Re-ID Pipeline
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Drop MP4 clips for Camera A, B, and C, then run YOLOv8 + BoT-SORT tracking across all available camera feeds.
          </p>
        </div>
        <span className="text-xs font-mono text-slate-400 bg-slate-800 px-3 py-1 rounded-lg border border-slate-700 self-start sm:self-center">
          data/clips/clip1-3.mp4
        </span>
      </div>

      {tracking === 'completed' && trackingError && Object.keys(clipsFound).length === 0 && (
        <div className="rounded-lg bg-amber-900/20 border border-amber-700/50 p-3.5">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-sm text-amber-300">{trackingError}</p>
          </div>
        </div>
      )}

      {trackingError && tracking !== 'completed' && (
        <div className="rounded-lg bg-red-900/20 border border-red-700/50 p-3.5">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-sm text-red-300">{trackingError}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {CAMERAS.map((cam) => {
          const file = selectedFiles[cam.id]
          const status = uploadStatus[cam.id] || 'idle'
          const isDragging = dragoverCam === cam.id

          return (
            <div key={cam.id} className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <div className={`h-2.5 w-2.5 rounded-full ${cam.dotClass}`} aria-hidden="true" />
                <span className="text-sm font-semibold text-slate-200">{cam.label}</span>
                <span className={`ml-auto text-[10px] font-mono px-2 py-0.5 rounded border ${cam.badgeClass}`}>
                  {cam.id} → {cam.clipTarget}
                </span>
              </div>

              <div
                data-dropzone
                className={`relative border-2 border-dashed rounded-xl p-5 text-center cursor-pointer transition-colors min-h-[140px] flex flex-col items-center justify-center ${
                  isDragging
                    ? 'border-blue-500 bg-blue-900/25'
                    : 'border-slate-700 bg-slate-900/50 hover:border-slate-500'
                }`}
                onClick={() => document.getElementById(`file-${cam.id}`)?.click()}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragoverCam(cam.id)
                }}
                onDragLeave={() => setDragoverCam(null)}
                onDrop={(e) => handleDrop(cam.id, e)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    document.getElementById(`file-${cam.id}`)?.click()
                  }
                }}
                aria-label={`Upload video for ${cam.label}`}
              >
                <input
                  id={`file-${cam.id}`}
                  type="file"
                  accept="video/*"
                  className="sr-only"
                  onChange={(e) => handleFileSelect(cam.id, e.target.files)}
                />

                {file ? (
                  <div className="flex flex-col items-center gap-1.5 w-full">
                    <div className="flex items-center gap-2 text-xs max-w-full">
                      <span className="font-medium text-slate-200 truncate max-w-[160px]" title={file.name}>
                        {file.name}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          removeFile(cam.id)
                        }}
                        className="text-slate-400 hover:text-red-400 p-1 rounded hover:bg-red-900/20"
                        aria-label={`Remove ${cam.id} file`}
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    <span className="text-[11px] text-slate-400 ts-id">
                      {Math.max(1, Math.round(file.size / 1024))} KB
                    </span>
                    <div className="mt-2 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          handleUpload(cam.id, file)
                        }}
                        disabled={status === 'uploading'}
                        className="btn-ghost text-xs px-3 py-1.5"
                      >
                        {statusIcon(status)}
                        <span>
                          {status === 'uploading'
                            ? 'Uploading…'
                            : status === 'success'
                              ? 'Re-upload'
                              : status === 'error'
                                ? 'Retry'
                                : 'Upload'}
                        </span>
                      </button>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                          status === 'success'
                            ? 'bg-emerald-900/30 text-emerald-300 border-emerald-700/50'
                            : status === 'error'
                              ? 'bg-red-900/30 text-red-300 border-red-700/50'
                              : 'bg-slate-800 text-slate-400 border-slate-700'
                        }`}
                      >
                        {status.toUpperCase()}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-2">
                    <Upload className="h-6 w-6 text-slate-400" aria-hidden="true" />
                    <p className="text-xs text-slate-300 font-medium">
                      {isDragging ? 'Drop video clip here' : 'Drag & drop video or click to browse'}
                    </p>
                    <span className="text-[11px] text-slate-500">MP4 / MOV / AVI</span>
                  </div>
                )}
              </div>

              {status === 'error' && uploadMessage[cam.id] && (
                <p className="text-xs text-red-400">{uploadMessage[cam.id]}</p>
              )}
              {status === 'success' && uploadMessage[cam.id] && (
                <p className="text-xs text-emerald-400">{uploadMessage[cam.id]}</p>
              )}
            </div>
          )
        })}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-800">
        <p className="text-xs text-slate-400">
          {readyCount > 0
            ? `${readyCount} of 3 new clip(s) uploaded this session.`
            : 'Upload new clips above, or run tracking on existing clips in data/clips/.'}
        </p>
        <button
          type="button"
          onClick={handleRunTracking}
          disabled={tracking === 'running' || anyUploading}
          className="btn-primary"
        >
          {tracking === 'running' ? (
            <>
              <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
              Running Tracking…
            </>
          ) : (
            <>
              <Play className="h-4 w-4" aria-hidden="true" />
              Run Tracking on All Cameras
            </>
          )}
        </button>
      </div>

      {tracking === 'completed' && Object.keys(clipsFound).length > 0 && (
        <div className="rounded-lg bg-emerald-900/20 border border-emerald-700/50 p-4">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-sm text-emerald-200">
              <p className="font-semibold">
                Tracking complete — {Object.keys(clipsFound).length} camera(s) processed.
              </p>
              <p className="text-xs text-emerald-400 mt-1 font-mono">
                {Object.entries(clipsFound)
                  .map(([cam, file]) => `${cam} → ${file}`)
                  .join('  •  ')}
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
