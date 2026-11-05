import os
import sys
import shutil
import subprocess
import uuid
import threading
from typing import List, Dict, Any

from fastapi import FastAPI, Path, UploadFile, File, BackgroundTasks
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware

# Make the project root (where database.py lives) importable.
PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

from database import (  # noqa: E402
    init_db,
    fetch_sightings_by_rider,
    get_all_riders,
    fetch_all_sightings,
    get_db_stats,
    get_violation_stats,
)

app = FastAPI(title="Traffic System API")

# Allow the frontend (and any local origin) to call the API.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Restrict to your frontend origin in production.
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Camera -> clip filename mapping
CAMERA_CLIPS = {
    "cam_a": "clip1.mp4",
    "cam_b": "clip2.mp4",
    "cam_c": "clip3.mp4",
}

CLIPS_DIR = os.path.join(PROJECT_ROOT, "data", "clips")
EVIDENCE_DIR = os.path.join(PROJECT_ROOT, "outputs", "evidence")

os.makedirs(CLIPS_DIR, exist_ok=True)
os.makedirs(EVIDENCE_DIR, exist_ok=True)

# Serve evidence photos statically so they can be viewed via URL.
app.mount("/static/evidence", StaticFiles(directory=EVIDENCE_DIR), name="evidence")

# In-memory task tracker for background tracking jobs.
tracking_tasks: Dict[str, Dict[str, Any]] = {}
tracking_lock = threading.Lock()


@app.on_event("startup")
def on_startup():
    """Initialize the database and create the sightings table on startup."""
    init_db()


def run_tracking_pipeline(task_id: str):
    """Execute the multi-camera tracking script in a background thread.

    Updates the shared `tracking_tasks` dict so the frontend can poll progress.
    """
    with tracking_lock:
        tracking_tasks[task_id] = {"status": "running", "progress": 0, "error": None}

    try:
        result = subprocess.run(
            [sys.executable, "multi_camera_sim.py"],
            cwd=PROJECT_ROOT,
            capture_output=True,
            text=True,
        )

        if result.returncode == 0:
            with tracking_lock:
                tracking_tasks[task_id] = {
                    "status": "completed",
                    "progress": 100,
                    "error": None,
                }
        else:
            with tracking_lock:
                tracking_tasks[task_id] = {
                    "status": "failed",
                    "progress": 100,
                    "error": result.stderr or "Tracking script exited with error",
                }
    except Exception as exc:  # noqa: BLE001
        with tracking_lock:
            tracking_tasks[task_id] = {
                "status": "failed",
                "progress": 100,
                "error": str(exc),
            }


@app.post("/api/upload/{camera_id}")
async def upload_video(
    camera_id: str,
    file: UploadFile = File(...),
):
    """Upload a video clip for a specific camera.

    The uploaded file is saved into data/clips/ as clip1.mp4, clip2.mp4, or
    clip3.mp4 depending on the camera_id. Tracking is NOT started automatically;
    call /api/run-tracking to begin processing.
    """
    if camera_id not in CAMERA_CLIPS:
        return {"error": f"Invalid camera_id. Must be one of: {list(CAMERA_CLIPS.keys())}"}

    clip_filename = CAMERA_CLIPS[camera_id]
    dest_path = os.path.join(CLIPS_DIR, clip_filename)

    # Save the uploaded video file.
    with open(dest_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    return {
        "message": f"Video uploaded for {camera_id} and saved as {clip_filename}",
        "camera_id": camera_id,
        "saved_as": clip_filename,
    }


@app.post("/api/run-tracking")
def run_tracking(background_tasks: BackgroundTasks):
    """Start the tracking and logging pipeline in a background thread.

    Processes all active camera clips (clip1.mp4, clip2.mp4, clip3.mp4) that
    exist in data/clips/, runs YOLO tracking, logs sightings into
    traffic_system.db, and saves evidence crops to outputs/evidence/.

    Returns a task_id that can be polled at /api/tracking-status/{task_id}.
    """
    # Check which clips actually exist before starting.
    clips_found = {}
    for cam_id, filename in CAMERA_CLIPS.items():
        path = os.path.join(CLIPS_DIR, filename)
        if os.path.exists(path):
            clips_found[cam_id] = filename

    task_id = str(uuid.uuid4())
    with tracking_lock:
        tracking_tasks[task_id] = {
            "status": "starting",
            "progress": 0,
            "error": None,
            "clips_found": clips_found,
        }

    if not clips_found:
        with tracking_lock:
            tracking_tasks[task_id] = {
                "status": "completed",
                "progress": 100,
                "error": None,
                "clips_found": clips_found,
            }
        return {
            "task_id": task_id,
            "status": "completed",
            "message": "No video clips found to process. Upload clips first.",
            "clips_found": clips_found,
        }

    background_tasks.add_task(run_tracking_pipeline, task_id)

    return {
        "task_id": task_id,
        "status": "starting",
        "message": f"Tracking pipeline started for {len(clips_found)} camera(s)",
        "clips_found": clips_found,
    }


@app.get("/api/tracking-status/{task_id}")
def tracking_status(task_id: str):
    """Return the current status of a background tracking task."""
    with tracking_lock:
        task = tracking_tasks.get(task_id)

    if task is None:
        return {"status": "not_found", "progress": 0}

    return task


@app.get("/api/rider/{rider_id}", response_model=Dict[str, Any])
def get_rider_timeline(
    rider_id: str = Path(..., description="The rider ID to look up.")
):
    """Return the timeline of sightings for a given rider_id.

    Returns a list of sightings, each containing the camera_id, timestamp,
    and local image_path of the evidence crop, ordered by timestamp descending.
    """
    rows = fetch_sightings_by_rider(rider_id)
    sightings: List[Dict[str, Any]] = [
        {
            "id": row["id"],
            "rider_id": row["rider_id"],
            "camera_id": row["camera_id"],
            "timestamp": row["timestamp"],
            "has_helmet": row["has_helmet"],
            "rider_count": row["rider_count"],
            "is_triple_riding": row["is_triple_riding"],
            "image_path": row["image_path"],
        }
        for row in rows
    ]

    return {
        "rider_id": rider_id,
        "count": len(sightings),
        "sightings": sightings,
    }


@app.get("/api/riders", response_model=Dict[str, Any])
def list_all_riders() -> Dict[str, Any]:
    """Return every unique detected rider with their first evidence thumbnail.

    Used by the frontend dashboard table so users can browse detected riders
    without knowing their IDs in advance.
    """
    rows = get_all_riders()
    riders: List[Dict[str, Any]] = [
        {
            "rider_id": row["rider_id"],
            "cam_a": bool(row["cam_a"]),
            "cam_b": bool(row["cam_b"]),
            "cam_c": bool(row["cam_c"]),
            "any_triple_riding": bool(row["any_triple_riding"]),
            "any_no_helmet": bool(row["any_no_helmet"]),
            "triple_riding_count": row["triple_riding_count"],
            "no_helmet_count": row["no_helmet_count"],
            "total_sightings": row["total_sightings"],
            "max_rider_count": row["max_rider_count"],
            "first_timestamp": row["first_timestamp"],
            "last_timestamp": row["last_timestamp"],
            "image_path": row["image_path"],
        }
        for row in rows
    ]

    return {
        "count": len(riders),
        "riders": riders,
    }


@app.get("/api/sightings", response_model=Dict[str, Any])
def list_all_sightings() -> Dict[str, Any]:
    """Return every sighting in the database.

    Useful for inspecting all historical detection data at once.
    """
    rows = fetch_all_sightings()
    sightings: List[Dict[str, Any]] = [
        {
            "id": row["id"],
            "rider_id": row["rider_id"],
            "camera_id": row["camera_id"],
            "timestamp": row["timestamp"],
            "has_helmet": row["has_helmet"],
            "rider_count": row["rider_count"],
            "is_triple_riding": row["is_triple_riding"],
            "image_path": row["image_path"],
        }
        for row in rows
    ]

    return {
        "count": len(sightings),
        "sightings": sightings,
    }


@app.get("/api/db/stats", response_model=Dict[str, Any])
def get_database_stats() -> Dict[str, Any]:
    """Return summary statistics about the traffic_system.db database."""
    return get_db_stats()


@app.get("/api/violations/stats", response_model=Dict[str, Any])
def get_violations_stats() -> Dict[str, Any]:
    """Return violation statistics (triple riding, no helmet)."""
    return get_violation_stats()
