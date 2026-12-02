"""
Run YOLOv8n detection + BotSORT tracking on data/clips/clip{1,2,3}.mp4
and produce annotated demo videos in outputs/demo/ showing:
  - Person boxes (green) with track IDs
  - Motorcycle boxes (blue) with track IDs
  - Rider grouping (person on motorcycle) with IoU indicator
  - Violation labels: TRIPLE RIDING / NO HELMET (heuristic)
  - Global rider ID (Re-ID style) per person

Output: outputs/demo/clip1_tracked.mp4, clip2_tracked.mp4, clip3_tracked.mp4
"""
import cv2
import os
import sys
import numpy as np
from datetime import datetime

# Make project root importable (database.py lives there)
PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

from ultralytics import YOLO
from database import init_db, insert_sighting

CLIPS_DIR = "data/clips"
OUTPUT_DIR = "outputs/demo"
MODEL_PATH = "yolov8n.pt"
CLASS_PERSON = 0
CLASS_MOTORCYCLE = 3
REID_THRESHOLD = 0.55
TRIPLE_RIDING_THRESHOLD = 3

os.makedirs(OUTPUT_DIR, exist_ok=True)
init_db()

# Global Re-ID registry (in-memory, reset per run)
_global_rider_registry = {}
_rider_counter = 0


def extract_features(crop):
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
    box1_area = max(0, x1_max - x1_min) * max(0, y1_max - y1_min)
    box2_area = max(0, x2_max - x2_min) * max(0, y2_max - y2_min)
    union_area = box1_area + box2_area - inter_area
    if union_area == 0:
        return 0.0
    return inter_area / union_area


def process_clip(cam_id, video_path, model):
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        print(f"[ERROR] {cam_id}: Could not open {video_path}")
        return

    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps = cap.get(cv2.CAP_PROP_FPS)
    fourcc = cv2.VideoWriter_fourcc(*'mp4v')
    out_path = os.path.join(OUTPUT_DIR, f"{cam_id}_tracked.mp4")
    out = cv2.VideoWriter(out_path, fourcc, fps, (width, height))

    print(f"[INFO] {cam_id}: Processing {video_path} -> {out_path}")

    frame_idx = 0
    while True:
        ret, frame = cap.read()
        if not ret:
            break
        frame_idx += 1

        results = model.track(
            frame, persist=True, conf=0.25, imgsz=1280,
            tracker='botsort.yaml', verbose=False
        )

        motorcycles = []
        persons = []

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
                    # Draw motorcycle box (blue)
                    cv2.rectangle(frame, (x1, y1), (x2, y2), (255, 0, 0), 3)
                    cv2.putText(frame, f"MOTO id:{track_id} {conf:.2f}",
                                (x1, max(y1 - 10, 0)), cv2.FONT_HERSHEY_SIMPLEX,
                                0.6, (255, 0, 0), 2)
                elif class_id == CLASS_PERSON:
                    persons.append((track_id, (x1, y1, x2, y2), conf))

        # Group persons on motorcycles
        for moto_track_id, moto_box, moto_conf in motorcycles:
            overlapping = []
            for person_track_id, person_box, person_conf in persons:
                iou = compute_iou(moto_box, person_box)
                if iou > 0.2:
                    overlapping.append((person_track_id, person_box, person_conf))

            rider_count = len(overlapping)
            is_triple = rider_count >= TRIPLE_RIDING_THRESHOLD

            for person_track_id, person_box, person_conf in overlapping:
                x1, y1, x2, y2 = person_box
                crop = frame[max(y1, 0):max(y2, 0), max(x1, 0):max(x2, 0)]

                has_helmet = detect_helmet(crop)
                features = extract_features(crop)
                global_id = match_or_create_global_id(features)

                # Log to database
                timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S.%f")
                ts_str = datetime.now().strftime("%Y%m%d_%H%M%S_%f")
                img_path = os.path.join(OUTPUT_DIR, f"evidence_{cam_id}_{global_id}_{ts_str}.jpg")
                cv2.imwrite(img_path, crop)
                insert_sighting(global_id, cam_id, timestamp, has_helmet,
                                rider_count, int(is_triple), img_path)

                # Draw person box
                box_color = (0, 255, 0) if has_helmet else (0, 0, 255)
                cv2.rectangle(frame, (x1, y1), (x2, y2), box_color, 3)

                # Labels
                helmet_label = "Helmet" if has_helmet else "NO HELMET"
                label_color = (0, 255, 0) if has_helmet else (0, 0, 255)
                cv2.putText(frame, f"{global_id} {helmet_label}",
                            (x1, max(y1 - 30, 0)), cv2.FONT_HERSHEY_SIMPLEX,
                            0.7, label_color, 2)
                cv2.putText(frame, f"local id:{person_track_id} conf:{person_conf:.2f}",
                            (x1, max(y1 - 10, 0)), cv2.FONT_HERSHEY_SIMPLEX,
                            0.5, label_color, 1)

            # Violation banner above motorcycle
            mx1, my1, mx2, my2 = moto_box
            banner_y = max(my1 - 60, 30)
            if is_triple:
                cv2.putText(frame, "🚨 TRIPLE RIDING", (mx1, banner_y),
                            cv2.FONT_HERSHEY_SIMPLEX, 0.9, (0, 0, 255), 3)
                cv2.rectangle(frame, (mx1, banner_y - 25), (mx1 + 260, banner_y + 5),
                              (0, 0, 255), -1)
            elif rider_count >= 2:
                cv2.putText(frame, f"Riders: {rider_count}", (mx1, banner_y),
                            cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 255, 255), 2)

        out.write(frame)

    cap.release()
    out.release()
    print(f"[INFO] {cam_id}: Complete. {_rider_counter} global riders so far.")


if __name__ == "__main__":
    model = YOLO(MODEL_PATH)
    for cam_id in ["cam_a", "cam_b", "cam_c"]:
        clip_index = {"cam_a": 1, "cam_b": 2, "cam_c": 3}[cam_id]
        video_path = os.path.join(CLIPS_DIR, f"clip{clip_index}.mp4")
        if not os.path.exists(video_path):
            print(f"[WARN] {video_path} not found, skipping.")
            continue
        process_clip(cam_id, video_path, model)

    print(f"\n[INFO] Done. Annotated videos in {OUTPUT_DIR}/")
    print(f"       Evidence crops also saved in {OUTPUT_DIR}/")
