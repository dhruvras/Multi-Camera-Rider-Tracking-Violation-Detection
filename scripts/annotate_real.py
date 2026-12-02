"""
Real-time YOLOv8n + BotSORT tracking video generator.

Processes real traffic clips in data/clips/ and produces annotated MP4 videos
with bounding boxes, track IDs, global rider IDs, helmet status, and violation
labels drawn on every frame.

Uses the SAME real detection pipeline as multi_camera_sim.py (not simulated).

Output:
  outputs/demo/cam_a_tracked.mp4  (from data/clips/clip1.mp4)
  outputs/demo/cam_b_tracked.mp4  (from data/clips/clip2.mp4)
  outputs/demo/cam_c_tracked.mp4  (from data/clips/clip3.mp4)
"""
import cv2
import os
import sys
import numpy as np
from datetime import datetime

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

from ultralytics import YOLO
from database import init_db, insert_sighting

# ── Configuration ──────────────────────────────────────────────────────────
CLIPS_DIR = os.path.join(PROJECT_ROOT, "data", "clips")
OUTPUT_DIR = os.path.join(PROJECT_ROOT, "outputs", "demo")
MODEL_PATH = os.path.join(PROJECT_ROOT, "yolov8n.pt")

CAMERA_MAP = {
    "cam_a": "clip1.mp4",
    "cam_b": "clip2.mp4",
    "cam_c": "clip3.mp4",
}

CLASS_PERSON = 0
CLASS_MOTORCYCLE = 3

REID_THRESHOLD = 0.55
TRIPLE_RIDING_THRESHOLD = 3
IOU_THRESHOLD = 0.2

os.makedirs(OUTPUT_DIR, exist_ok=True)
init_db()

# ── Global Re-ID registry (in-memory, persists across cameras in one run) ────
_global_rider_registry = {}   # {global_rider_id: feature_vector}
_rider_counter = 0


def extract_features(crop):
    """HSV color histogram feature vector from a rider crop."""
    if crop is None or crop.size == 0:
        return None
    crop = cv2.resize(crop, (64, 128))
    hsv = cv2.cvtColor(crop, cv2.COLOR_BGR2HSV)
    hist = cv2.calcHist([hsv], [0, 1, 2], None, [8, 4, 4],
                        [0, 180, 0, 256, 0, 256])
    cv2.normalize(hist, hist)
    return hist.flatten()


def cosine_similarity(f1, f2):
    if f1 is None or f2 is None:
        return 0.0
    n1 = np.linalg.norm(f1)
    n2 = np.linalg.norm(f2)
    if n1 == 0 or n2 == 0:
        return 0.0
    return float(np.dot(f1, f2) / (n1 * n2))


def match_or_create_global_id(features):
    global _rider_counter
    best_match_id = None
    best_similarity = REID_THRESHOLD
    for global_id, stored_features in _global_rider_registry.items():
        sim = cosine_similarity(features, stored_features)
        if sim > best_similarity:
            best_similarity = sim
            best_match_id = global_id
    if best_match_id is not None:
        _global_rider_registry[best_match_id] = (
            0.7 * _global_rider_registry[best_match_id] + 0.3 * features
        )
        return best_match_id
    _rider_counter += 1
    new_id = f"RIDER_{_rider_counter:03d}"
    _global_rider_registry[new_id] = features
    return new_id


def detect_helmet(person_crop):
    """Skin-tone heuristic on head region (top 35% of person crop)."""
    if person_crop is None or person_crop.size == 0:
        return 1
    h, w = person_crop.shape[:2]
    head_region = person_crop[0:int(h * 0.35), :]
    if head_region.size == 0:
        return 1
    hsv = cv2.cvtColor(head_region, cv2.COLOR_BGR2HSV)
    skin_mask = cv2.inRange(hsv, np.array([0, 20, 60]), np.array([50, 150, 255]))
    skin_ratio = cv2.countNonZero(skin_mask) / float(head_region.size)
    return 0 if skin_ratio > 0.30 else 1


def compute_iou(box1, box2):
    x1_min, y1_min, x1_max, y1_max = box1
    x2_min, y2_min, x2_max, y2_max = box2
    inter_xmin = max(x1_min, x2_min)
    inter_ymin = max(y1_min, y2_min)
    inter_xmax = min(x1_max, x2_max)
    inter_ymax = min(y1_max, y2_max)
    inter_w = max(0, inter_xmax - inter_xmin)
    inter_h = max(0, inter_ymax - inter_ymin)
    inter_area = inter_w * inter_h
    b1_area = max(0, x1_max - x1_min) * max(0, y1_max - y1_min)
    b2_area = max(0, x2_max - x2_min) * max(0, y2_max - y2_min)
    union = b1_area + b2_area - inter_area
    return inter_area / union if union > 0 else 0.0


def draw_header(frame, cam_id, frame_idx, total_frames):
    cv2.rectangle(frame, (0, 0), (frame.shape[1], 70), (20, 20, 20), -1)
    cv2.putText(frame, f"{cam_id.upper()}  |  Frame {frame_idx}/{total_frames}",
                (20, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (255, 255, 255), 2)
    cv2.putText(frame, "YOLOv8n + BotSORT Real-Time Tracking",
                (20, 55), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (180, 180, 180), 1)


def process_clip(cam_id, video_path, model):
    if not os.path.exists(video_path):
        print(f"[WARN] {cam_id}: {video_path} not found — skipping.")
        return

    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        print(f"[ERROR] {cam_id}: Could not open {video_path}")
        return

    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps = cap.get(cv2.CAP_PROP_FPS)
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))

    fourcc = cv2.VideoWriter_fourcc(*'mp4v')
    out_path = os.path.join(OUTPUT_DIR, f"{cam_id}_tracked.mp4")
    out = cv2.VideoWriter(out_path, fourcc, fps, (width, height))

    print(f"[INFO] {cam_id}: Processing {video_path} ({total_frames} frames) -> {out_path}")

    frame_idx = 0
    while True:
        ret, frame = cap.read()
        if not ret:
            break
        frame_idx += 1

        draw_header(frame, cam_id, frame_idx, total_frames)

        # ── Real YOLOv8n + BotSORT tracking ────────────────────────────
        results = model.track(
            frame, persist=True, conf=0.25, imgsz=1280,
            tracker='botsort.yaml', verbose=False
        )

        motorcycles = []  # (track_id, (x1,y1,x2,y2), conf)
        persons = []      # (track_id, (x1,y1,x2,y2), conf)

        for result in results:
            boxes = result.boxes
            if boxes is None or boxes.id is None:
                continue
            for box in boxes:
                track_id = int(box.id[0])
                class_id = int(box.cls[0])
                conf = float(box.conf[0])
                x1, y1, x2, y2 = map(int, box.xyxy[0])

                if class_id == CLASS_MOTORCYCLE:
                    motorcycles.append((track_id, (x1, y1, x2, y2), conf))
                elif class_id == CLASS_PERSON:
                    persons.append((track_id, (x1, y1, x2, y2), conf))

        # ── Draw motorcycles ──────────────────────────────────────────
        for moto_id, moto_box, moto_conf in motorcycles:
            mx1, my1, mx2, my2 = moto_box
            cv2.rectangle(frame, (mx1, my1), (mx2, my2), (255, 0, 0), 3)
            cv2.putText(frame, f"MOTO id:{moto_id} {moto_conf:.2f}",
                        (mx1, max(my1 - 10, 0)), cv2.FONT_HERSHEY_SIMPLEX,
                        0.6, (255, 0, 0), 2)

        # ── Group persons on motorcycles + draw riders ────────────────
        for moto_id, moto_box, moto_conf in motorcycles:
            mx1, my1, mx2, my2 = moto_box
            overlapping = []
            for p_id, p_box, p_conf in persons:
                iou = compute_iou(moto_box, p_box)
                if iou > IOU_THRESHOLD:
                    overlapping.append((p_id, p_box, p_conf))

            rider_count = len(overlapping)
            is_triple = rider_count >= TRIPLE_RIDING_THRESHOLD

            for p_id, p_box, p_conf in overlapping:
                x1, y1, x2, y2 = p_box
                crop = frame[max(y1, 0):max(y2, 0), max(x1, 0):max(x2, 0)]

                has_helmet = detect_helmet(crop)
                features = extract_features(crop)
                global_id = match_or_create_global_id(features)

                # Log to database
                ts = datetime.now().strftime("%Y-%m-%d %H:%M:%S.%f")
                ts_file = datetime.now().strftime("%Y%m%d_%H%M%S_%f")
                img_path = os.path.join(OUTPUT_DIR,
                                        f"evidence_{cam_id}_{global_id}_{ts_file}.jpg")
                if crop.size > 0:
                    cv2.imwrite(img_path, crop)
                insert_sighting(global_id, cam_id, ts,
                                int(has_helmet), rider_count, int(is_triple), img_path)

                # Draw person box
                color = (0, 255, 0) if has_helmet else (0, 0, 255)
                cv2.rectangle(frame, (x1, y1), (x2, y2), color, 3)

                helmet_label = "Helmet" if has_helmet else "NO HELMET"
                cv2.putText(frame, f"{global_id} | {helmet_label}",
                            (x1, max(y1 - 30, 0)), cv2.FONT_HERSHEY_SIMPLEX,
                            0.7, color, 2)
                cv2.putText(frame, f"local id:{p_id} conf:{p_conf:.2f}",
                            (x1, max(y1 - 10, 0)), cv2.FONT_HERSHEY_SIMPLEX,
                            0.5, color, 1)

            # Violation banner above motorcycle
            banner_y = max(my1 - 55, 25)
            if is_triple:
                cv2.rectangle(frame, (mx1, banner_y - 24), (mx1 + 250, banner_y + 4),
                              (0, 0, 255), -1)
                cv2.putText(frame, "🚨 TRIPLE RIDING", (mx1, banner_y + 2),
                            cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 255, 255), 2)
            elif rider_count == 2:
                cv2.putText(frame, "Riders: 2", (mx1, banner_y),
                            cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 255, 255), 2)

        out.write(frame)

    cap.release()
    out.release()
    print(f"[INFO] {cam_id}: Complete. {_rider_counter} global riders identified so far.")


if __name__ == "__main__":
    if not os.path.exists(MODEL_PATH):
        print(f"[ERROR] Model file not found: {MODEL_PATH}")
        print("       Download yolov8n.pt or run: python -c \"from ultralytics import YOLO; YOLO('yolov8n.pt')\"")
        sys.exit(1)

    model = YOLO(MODEL_PATH)

    any_processed = False
    for cam_id in ["cam_a", "cam_b", "cam_c"]:
        video_path = os.path.join(CLIPS_DIR, CAMERA_MAP[cam_id])
        process_clip(cam_id, video_path, model)
        if os.path.exists(video_path):
            any_processed = True

    if not any_processed:
        print("\n[WARN] No video clips found in data/clips/")
        print("       Place real traffic videos as clip1.mp4, clip2.mp4, clip3.mp4")
    else:
        print(f"\n[INFO] Done. Annotated videos in {OUTPUT_DIR}/")
        print(f"       Evidence crops + traffic_system.db also updated.")
