/**
 * Centralized API client for the Traffic System backend.
 *
 * Uses same-origin relative URLs (/api/... and /static/...) so Vite's dev
 * server proxy forwards requests cleanly to http://127.0.0.1:8000 without
 * cross-origin / Brave Shields blocks.
 *
 * Backend endpoints (backend/main.py):
 *   GET    /api/riders
 *   GET    /api/rider/{rider_id}
 *   GET    /api/sightings
 *   GET    /api/db/stats          (used for backend health - never /health)
 *   GET    /api/violations/stats
 *   POST   /api/upload/{camera_id}  (multipart field: "file")
 *   POST   /api/run-tracking
 *   GET    /api/tracking-status/{task_id}
 *   GET    /static/evidence/{filename}
 */

const API_BASE = ''

async function request(input, init = {}) {
  const headers = {
    Accept: 'application/json',
    ...(init.headers || {}),
  }

  const res = await fetch(`${API_BASE}${input}`, {
    ...init,
    headers,
  })

  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(text || `Request failed: ${res.status} ${res.statusText}`)
  }

  const contentType = res.headers.get('content-type') || ''
  if (contentType.includes('application/json')) {
    return res.json()
  }
  return res.text()
}

/**
 * Map an image_path from the API (e.g. outputs/evidence/file.jpg or
 * C:\...\outputs\evidence\file.jpg) to a same-origin static URL:
 *   /static/evidence/file.jpg
 * Returns null when there is no path.
 */
export function evidenceUrl(imagePath) {
  if (!imagePath || typeof imagePath !== 'string') return null
  const trimmed = imagePath.trim()
  if (!trimmed) return null
  const base = trimmed.split(/[\\/]/).filter(Boolean).pop()
  return base ? `/static/evidence/${encodeURIComponent(base)}` : null
}

function normalizeRider(row) {
  if (!row || typeof row !== 'object') return null
  const riderId = row.rider_id != null ? String(row.rider_id) : 'UNKNOWN'
  return {
    rider_id: riderId,
    cam_a: Boolean(row.cam_a),
    cam_b: Boolean(row.cam_b),
    cam_c: Boolean(row.cam_c),
    any_triple_riding: Boolean(row.any_triple_riding),
    any_no_helmet: Boolean(row.any_no_helmet),
    triple_riding_count: Number(row.triple_riding_count ?? 0) || 0,
    no_helmet_count: Number(row.no_helmet_count ?? 0) || 0,
    total_sightings: Number(row.total_sightings ?? 0) || 0,
    max_rider_count: Number(row.max_rider_count ?? 1) || 1,
    first_timestamp: row.first_timestamp ? String(row.first_timestamp) : null,
    last_timestamp: row.last_timestamp ? String(row.last_timestamp) : null,
    image_path: row.image_path ? String(row.image_path) : null,
  }
}

function normalizeSighting(row, index = 0) {
  if (!row || typeof row !== 'object') return null
  return {
    id: row.id ?? index,
    rider_id: row.rider_id != null ? String(row.rider_id) : 'UNKNOWN',
    camera_id: row.camera_id ? String(row.camera_id) : 'unknown',
    timestamp: row.timestamp ? String(row.timestamp) : null,
    has_helmet: Boolean(row.has_helmet),
    rider_count: Number(row.rider_count ?? 1) || 1,
    is_triple_riding: Boolean(row.is_triple_riding),
    image_path: row.image_path ? String(row.image_path) : null,
    image_available: row.image_available !== false,
  }
}

/** GET /api/riders -> normalized array of riders */
export async function getRiders() {
  const data = await request('/api/riders')
  const raw = Array.isArray(data) ? data : Array.isArray(data?.riders) ? data.riders : []
  return raw.map(normalizeRider).filter(Boolean)
}

/** GET /api/rider/{rider_id} -> { rider_id, count, sightings: [...] } */
export async function getRiderTimeline(riderId) {
  if (!riderId) return { rider_id: '', count: 0, sightings: [] }
  const data = await request(`/api/rider/${encodeURIComponent(String(riderId))}`)
  const rawList = Array.isArray(data)
    ? data
    : Array.isArray(data?.sightings)
      ? data.sightings
      : []
  const sightings = rawList.map(normalizeSighting).filter(Boolean)
  return {
    rider_id: data?.rider_id ? String(data.rider_id) : String(riderId),
    count: Number(data?.count ?? sightings.length) || sightings.length,
    sightings,
  }
}

/** GET /api/sightings -> normalized array of sightings */
export async function getSightings() {
  const data = await request('/api/sightings')
  const raw = Array.isArray(data) ? data : Array.isArray(data?.sightings) ? data.sightings : []
  return raw.map(normalizeSighting).filter(Boolean)
}

/** GET /api/db/stats -> backend health check & db summary */
export async function getDbStats() {
  const data = await request('/api/db/stats')
  return {
    total_sightings: Number(data?.total_sightings ?? 0) || 0,
    unique_riders: Number(data?.unique_riders ?? 0) || 0,
    cameras: Array.isArray(data?.cameras) ? data.cameras : [],
    first_timestamp: data?.first_timestamp ?? null,
    last_timestamp: data?.last_timestamp ?? null,
  }
}

/** GET /api/violations/stats -> { total_sightings, triple_riding_count, no_helmet_count } */
export async function getViolationsStats() {
  const data = await request('/api/violations/stats')
  return {
    total_sightings: Number(data?.total_sightings ?? 0) || 0,
    triple_riding_count: Number(data?.triple_riding_count ?? 0) || 0,
    no_helmet_count: Number(data?.no_helmet_count ?? 0) || 0,
  }
}

/**
 * POST /api/upload/{camera_id}
 * Multipart upload, field name "file" (matches backend UploadFile = File(...)).
 */
export async function uploadClip(cameraId, file) {
  const formData = new FormData()
  formData.append('file', file)
  const data = await request(`/api/upload/${encodeURIComponent(String(cameraId))}`, {
    method: 'POST',
    body: formData,
  })
  if (data?.error) {
    throw new Error(String(data.error))
  }
  return data || {}
}

/** POST /api/run-tracking -> { task_id, status, message, clips_found } */
export async function startTracking() {
  const data = await request('/api/run-tracking', { method: 'POST' })
  return data || {}
}

/** GET /api/tracking-status/{task_id} -> { status, progress, error, clips_found } */
export async function getTrackingStatus(taskId) {
  const data = await request(`/api/tracking-status/${encodeURIComponent(String(taskId))}`)
  return data || { status: 'unknown', progress: 0 }
}
