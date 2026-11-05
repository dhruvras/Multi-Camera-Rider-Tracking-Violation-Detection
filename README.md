# 🚦 Traffic System — Multi-Camera Rider Tracking & Violation Detection

A computer vision project that processes traffic video from multiple cameras, detects motorcycles and riders using YOLOv8n, tracks riders across cameras with appearance-based Re-ID, detects traffic violations (triple riding, no helmet), logs everything to a SQLite database, and provides a web dashboard to browse detected riders and their cross-camera timelines.

---

## 📖 Overview

This project simulates a multi-camera traffic surveillance system. You upload short video clips for up to three cameras (`cam_a`, `cam_b`, `cam_c`), run a tracking pipeline, and the system:

1. Detects **persons** and **motorcycles** in each frame using YOLOv8n.
2. Groups persons overlapping with motorcycles as **riders on a bike**.
3. Assigns a **stable global rider ID** across cameras using appearance-based Re-ID (HSV color histogram + cosine similarity).
4. Detects two violations:
   - **Triple riding** — 3 or more persons on one motorcycle.
   - **No helmet** — skin-tone detected in the head region of a rider crop.
5. Saves an **evidence crop image** for every sighting.
6. Logs every sighting into a **SQLite database** (`traffic_system.db`).
7. Serves a **FastAPI backend** REST API and a **vanilla HTML/Tailwind frontend dashboard** where you can upload clips, run tracking, browse riders, and view each rider's cross-camera journey timeline.

---

## ✨ Features

| Feature | Description |
|---------|-------------|
| 🎥 Multi-camera support | Process up to 3 camera clips (`cam_a`, `cam_b`, `cam_c`). |
| 🤖 YOLOv8n detection | Detect persons and motorcycles with ByteTrack/BotSORT tracking. |
| 🔁 Cross-camera Re-ID | Re-identify the same rider across different cameras via appearance features. |
| 🚨 Violation detection | Triple riding (≥3 riders on a bike) and no-helmet detection. |
| 💾 SQLite logging | All sightings stored in `traffic_system.db`. |
| 🖼️ Evidence crops | Snapshot images saved to `outputs/evidence/`. |
| 🌐 FastAPI backend | REST API with automatic Swagger docs at `/docs`. |
| 🖥️ Web dashboard | Upload clips, run tracking, browse riders, view timelines (HTML + Tailwind CSS). |
| 📊 Statistics | Database and violation summary endpoints. |

---

## 🛠 Tech Stack

- **Python 3.8+**
- **FastAPI** + **Uvicorn** — backend API server
- **OpenCV** (`opencv-python`) — video I/O, drawing, feature extraction
- **Ultralytics YOLOv8** (`ultralytics`) — object detection and tracking
- **NumPy** — numerical operations for Re-ID features
- **SQLite** (built-in Python `sqlite3`) — database
- **HTML5 + Tailwind CSS + vanilla JavaScript** — frontend dashboard (no build step)

---

## 📁 Project Structure

```
MinorProject/
├── README.md                 # This file
├── .gitignore                # Git ignore rules (for GitHub)
├── requirements.txt          # Python dependencies
├── database.py               # SQLite database layer (schema + queries)
├── multi_camera_sim.py       # Main multi-camera tracking + Re-ID pipeline
├── track_and_log.py          # Single-camera tracking script (simpler variant)
├── query_rider_path.py       # CLI tool: query a rider's timeline by ID
├── test_detection.py         # Quick detection test script (draws boxes)
├── yolov8n.pt                # Pre-trained YOLOv8n model weights (~6 MB)
├── traffic_system.db         # SQLite database (created/updated at runtime)
├── backend/
│   └── main.py               # FastAPI application (API routes + background tasks)
├── frontend/
│   └── index.html            # Dashboard UI (Tailwind + vanilla JS)
├── data/
│   └── clips/                # Place your video clips here (clip1.mp4, clip2.mp4, clip3.mp4)
├── models/                   # Directory for additional model weights (empty)
└── outputs/
    └── evidence/             # Evidence crop images saved here at runtime
```

---

## 📋 Prerequisites (What You Need on a New Laptop)

Before you begin, make sure you have:

1. **Python 3.8 or newer** installed (3.10+ recommended).
   - Download from: https://www.python.org/downloads/
   - During installation on Windows, check **"Add Python to PATH"**.
2. **pip** (comes with Python).
3. **Git** (to clone the repo and push to GitHub).
   - Download from: https://git-scm.com/
4. **A web browser** (Chrome, Firefox, Edge, Safari) for the frontend dashboard.
5. **Video clips** for testing (MP4 format recommended). Place them in `data/clips/`.
   - The system expects up to three clips named `clip1.mp4`, `clip2.mp4`, `clip3.mp4` (mapped to `cam_a`, `cam_b`, `cam_c`), but you can also upload any video through the dashboard.

---

## 🚀 Full Setup Guide (Step-by-Step for a New Laptop)

Follow these steps in order to get the project running from scratch.

### Step 1 — Download / Clone the Project

**Option A: Clone with Git (recommended)**
```bash
git clone https://github.com/<your-username>/<your-repo-name>.git
cd <your-repo-name>
```

**Option B: Download as ZIP**
1. Go to the repository on GitHub.
2. Click the green **Code** button → **Download ZIP**.
3. Extract the ZIP folder.
4. Open a terminal/command prompt in the extracted folder.

---

### Step 2 — Install Python (if not already installed)

1. Go to https://www.python.org/downloads/
2. Download the latest stable Python 3.x installer for your OS.
3. Run the installer and **make sure to check "Add Python to PATH"** (Windows).
4. Verify installation:
   ```bash
   python --version
   # or on macOS/Linux:
   python3 --version
   ```
   You should see something like `Python 3.11.x`.

---

### Step 3 — Create a Virtual Environment

It is best practice to isolate project dependencies in a virtual environment.

**Windows:**
```bash
python -m venv .venv
.venv\Scripts\activate
```

**macOS / Linux:**
```bash
python3 -m venv .venv
source .venv/bin/activate
```

You should see `(.venv)` appear at the start of your terminal prompt, indicating the environment is active.

---

### Step 4 — Install Python Dependencies

With the virtual environment activated, install all required packages:

```bash
pip install --upgrade pip
pip install -r requirements.txt
```

`requirements.txt` contains:
```
fastapi
uvicorn
opencv-python
ultralytics
numpy
```

This may take a few minutes. `ultralytics` (YOLOv8) and `opencv-python` are the largest packages.

---

### Step 5 — Get the YOLO Model

The project uses the pre-trained **YOLOv8n** model (`yolov8n.pt`), which is already included in the project folder.

If the file is missing for any reason, it will be downloaded automatically the first time you run a script that loads the model (ultralytics handles this), or you can download it manually from:
https://github.com/ultralytics/assets/releases/download/v8.3.0/yolov8n.pt

Place `yolov8n.pt` in the project root folder.

---

### Step 6 — Add Video Clips

The tracking pipeline needs video clips to process. The `data/clips/` folder is currently empty.

1. Get 1–3 short traffic video files (MP4 recommended).
2. Place them in `data/clips/`:
   - `data/clips/clip1.mp4` → mapped to `cam_a`
   - `data/clips/clip2.mp4` → mapped to `cam_b`
   - `data/clips/clip3.mp4` → mapped to `cam_c`

You can also upload videos through the web dashboard later, but having them ready lets you run the pipeline immediately.

---

### Step 7 — Initialize the Database

The SQLite database (`traffic_system.db`) is created automatically when you first run the backend or any tracking script. You do not need to create it manually.

If you want to initialize it standalone:
```bash
python database.py
```

---

### Step 8 — Run the Backend (FastAPI)

The backend is the API server that powers the dashboard.

**From the project root:**
```bash
python backend/main.py
```

Or using uvicorn directly (with auto-reload for development):
```bash
uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

You should see output like:
```
INFO:     Uvicorn running on http://127.0.0.1:8000
INFO:     Application startup complete.
```

Keep this terminal window open while you use the dashboard.

**Verify the backend is running:**
Open your browser and go to:
- http://127.0.0.1:8000/docs — Interactive Swagger API documentation
- http://127.0.0.1:8000/api/db/stats — Database statistics (JSON)

---

### Step 9 — Open the Frontend Dashboard

The frontend is a single HTML file with no build step.

**Simplest way:**
Just open `frontend/index.html` directly in your browser:
- Double-click the file, or
- `open frontend/index.html` (macOS), or
- `start frontend/index.html` (Windows)

**Better way (recommended):**
Serve it with a local server so CORS works smoothly with the backend. If you have the **Live Server** extension in VS Code:
1. Open the project folder in VS Code.
2. Right-click `frontend/index.html` → **Open with Live Server**.

Or with Python's built-in server:
```bash
cd frontend
python -m http.server 5500
```
Then visit http://127.0.0.1:5500 in your browser.

---

### Step 10 — Use the Dashboard

1. Make sure the **backend is running** (Step 8).
2. Open the **frontend dashboard** (Step 9).
3. **Upload clips:** In the "Video Upload & Tracking" section, select a video file for each camera (cam_a, cam_b, cam_c) and click "Upload Clip".
4. **Run tracking:** Click "Run Tracking on All Cameras" in the "Run Tracking & Analysis" section. This processes all uploaded clips, detects riders, logs violations, and saves evidence images.
5. **Browse riders:** The "Riders Overview" table shows all detected riders with camera presence, helmet status, max riders, and violations.
6. **View timeline:** Click "View Timeline" on any rider to see their cross-camera journey (which cameras spotted them, when, and the evidence images).

---

## 🧠 How the Pipeline Works

1. **`multi_camera_sim.py`** loads YOLOv8n (`yolov8n.pt`).
2. For each camera clip, it runs `model.track()` with BotSORT tracking to get persistent track IDs.
3. Motorcycles and persons are detected. Persons overlapping with a motorcycle (IoU > 0.2) are grouped as riders on that bike.
4. For each rider, an HSV color histogram feature is extracted from their crop.
5. The feature is compared against a global rider registry using cosine similarity. If a match is found (similarity > 0.55), the rider gets the same global ID across cameras; otherwise, a new ID is created (`RIDER_001`, `RIDER_002`, ...).
6. Helmet presence is estimated by checking the skin-tone ratio in the top 35% of the rider's head region.
7. Each sighting is inserted into SQLite (`traffic_system.db`) with camera, timestamp, helmet status, rider count, violation flags, and the path to the evidence crop.
8. Evidence crop images are saved to `outputs/evidence/`.

---

## 📡 API Endpoints

The FastAPI backend runs at `http://127.0.0.1:8000`.

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/` | API root |
| GET | `/docs` | Swagger UI (interactive API docs) |
| POST | `/api/upload/{camera_id}` | Upload a video clip for `cam_a`, `cam_b`, or `cam_c` |
| POST | `/api/run-tracking` | Start the multi-camera tracking pipeline (background task) |
| GET | `/api/tracking-status/{task_id}` | Poll the status of a tracking task |
| GET | `/api/rider/{rider_id}` | Get timeline of sightings for a rider |
| GET | `/api/riders` | List all detected riders with summary stats |
| GET | `/api/sightings` | List all sightings in the database |
| GET | `/api/db/stats` | Database summary statistics |
| GET | `/api/violations/stats` | Violation statistics (triple riding, no helmet) |
| GET | `/static/evidence/{filename}` | Serve evidence crop images |

---

## ▶️ Running the Helper Scripts

All scripts should be run from the **project root** with the virtual environment activated.

| Script | Purpose | Command |
|--------|---------|---------|
| `multi_camera_sim.py` | Full multi-camera pipeline with Re-ID & violations | `python multi_camera_sim.py` |
| `track_and_log.py` | Single-camera tracking (cam_a only, simple) | `python track_and_log.py` |
| `test_detection.py` | Quick detection test (draws boxes, no DB) | `python test_detection.py` |
| `query_rider_path.py` | Query a rider's timeline by ID | `python query_rider_path.py RIDER_001` |
| `database.py` | Initialize DB + smoke test | `python database.py` |

---

## 🐛 Troubleshooting

| Problem | Likely Cause | Fix |
|---------|--------------|-----|
| `ModuleNotFoundError: No module named 'fastapi'` | Dependencies not installed | Run `pip install -r requirements.txt` |
| `Could not open video file` | Clip missing or wrong path | Place MP4 clips in `data/clips/` with correct names |
| Backend not reachable at `127.0.0.1:8000` | Server not running | Run `python backend/main.py` and keep terminal open |
| Dashboard shows "Unable to connect" | Backend offline or wrong URL | Ensure backend is running; frontend calls `http://127.0.0.1:8000` |
| `ultralytics` download fails | No internet / blocked | Download `yolov8n.pt` manually and place in project root |
| Slow processing | CPU-only inference | YOLOv8n is small and CPU-friendly; close other heavy apps |

---

## 📤 Pushing This Project to GitHub

Follow these steps to upload the project to a new GitHub repository.

### 1. Create a GitHub Repository
1. Log in to https://github.com
2. Click the **+** icon → **New repository**
3. Name it (e.g., `traffic-system` or `MinorProject`)
4. Choose **Public** or **Private**
5. **Do NOT** check "Add a README file" (we already have one).
6. **Do NOT** check ".gitignore" or "license" (we will add our own).
7. Click **Create repository**.
8. Copy the repository URL (e.g., `https://github.com/<your-username>/traffic-system.git`).

### 2. Initialize Git and Push

Open a terminal in the project folder and run:

```bash
# Initialize git
git init

# Add the remote (replace with your actual repo URL)
git remote add origin https://github.com/<your-username>/<your-repo-name>.git

# Stage all files
git add .

# Commit
git commit -m "Initial commit: Traffic System multi-camera rider tracking & violation detection"

# Push to GitHub
git branch -M main
git push -u origin main
```

### 3. What Gets Ignored

The included `.gitignore` ensures these are **not** uploaded to GitHub:
- Virtual environment (`.venv/`)
- Python cache (`__pycache__/`, `.pyc`)
- macOS system files (`.DS_Store`)
- SQLite database (`traffic_system.db`) — recreated at runtime
- Evidence output images (`outputs/evidence/`) — generated at runtime

The `yolov8n.pt` model file (~6 MB) is small enough to include directly. If you add larger model weights later, consider Git LFS.

---

## 🤝 Contributing

1. Fork the repository.
2. Create a feature branch: `git checkout -b feature/your-feature-name`
3. Commit your changes: `git commit -m "Add your message"`
4. Push to the branch: `git push origin feature/your-feature-name`
5. Open a Pull Request.

---

## 📄 License

This project is for educational/minor project purposes. You are free to use, modify, and distribute it.

---

## 👤 Author

**Dhruv Rastogi** — Minor Project

If you found this helpful, consider giving the repository a ⭐️