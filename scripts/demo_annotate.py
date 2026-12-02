"""
Simulated tracking annotation on synthetic traffic clips.

Draws the same visualization the real pipeline produces:
  - Motorcycle boxes (blue) with track IDs
  - Person boxes (green=helmet, red=no-helmet) with local track IDs
  - Global Re-ID rider IDs (RIDER_001, RIDER_002, ...)
  - IoU-based rider-on-motorcycle grouping
  - Violation banners: TRIPLE RIDING / rider count
  - Evidence crop paths logged to traffic_system.db

Output: outputs/demo/clip1_tracked.mp4, clip2_tracked.mp4, clip3_tracked.mp4
"""
import cv2
import os
import sys
import numpy as np
from datetime import datetime

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

from database import init_db, insert_sighting

CLIPS_DIR = "data/clips"
OUTPUT_DIR = "outputs/demo"
WIDTH, HEIGHT = 1280, 720
FPS = 20
TRIPLE_RIDING_THRESHOLD = 3

os.makedirs(OUTPUT_DIR, exist_ok=True)
init_db()

# Simulated Re-ID registry
_global_rider_registry = {}
_rider_counter = 0


def match_or_create_global_id(features_hash):
    """Deterministic global ID assignment for demo purposes."""
    global _rider_counter
    if features_hash in _global_rider_registry:
        return _global_rider_registry[features_hash]
    _rider_counter += 1
    new_id = f"RIDER_{_rider_counter:03d}"
    _global_rider_registry[features_hash] = new_id
    return new_id


def simulate_detected_objects(frame_idx, clip_seed, triple_ride_frame=None):
    """
    Return simulated detections for one frame:
      motorcycles: [(track_id, (x1,y1,x2,y2)), ...]
      persons:     [(track_id, (x1,y1,x2,y2), helmet_bool), ...]
    """
    rng = np.random.RandomState(clip_seed + frame_idx * 7)

    motorcycles = []
    persons = []

    # Number of bikes in this frame (varies slightly)
    num_bikes = 2 if clip_seed == 123 else 2  # clip2 has 3 at times
    if clip_seed == 123 and frame_idx >= 40:
        num_bikes = 3

    base_x = 100 + (frame_idx * 15) % (WIDTH + 300) - 100
    spacing = 300

    for i in range(num_bikes):
        bx = base_x + i * spacing
        if bx < -100 or bx > WIDTH + 100:
            continue

        # Motorcycle box
        moto_w, moto_h = 90, 60
        mx1 = int(bx)
        my1 = int(HEIGHT // 2 + 20)
        mx2 = int(bx + moto_w)
        my2 = int(my1 + moto_h)
        motorcycles.append((1000 + i, (mx1, my1, mx2, my2)))

        # Rider on bike - positioned to overlap with motorcycle box (IoU > 0.2)
        rider_x = bx + moto_w // 2
        rider_y = my1 + 10  # sitting on the bike seat
        pw, ph = 50, 90
        px1 = int(rider_x - pw // 2)
        py1 = int(rider_y - 30)   # head/upper body above seat
        px2 = int(rider_x + pw // 2)
        py2 = int(rider_y + 60)   # legs down on the bike

        # Helmet: random but deterministic per frame/bike
        helmet = rng.random() > 0.25  # ~75% helmet, 25% no helmet

        # Clip2 frame 60: triple riding (3 persons on one bike)
        if triple_ride_frame is not None and frame_idx == triple_ride_frame and i == 0:
            persons.append((2000 + i, (px1, py1, px2, py2), helmet))
            # Extra passengers positioned to also overlap with motorcycle
            persons.append((2000 + i + 10, (px1 - 20, py1, px2 - 20, py2), True))
            persons.append((2000 + i + 20, (px1 + 20, py1, px2 + 20, py2), False))
        else:
            persons.append((2000 + i, (px1, py1, px2, py2), helmet))

    return motorcycles, persons


def annotate_clip(cam_id, video_path, triple_ride_frame=None):
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        print(f"[ERROR] {cam_id}: Could not open {video_path}")
        return

    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps = cap.get(cv2.CAP_PROP_FPS)
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))

    fourcc = cv2.VideoWriter_fourcc(*'mp4v')
    out_path = os.path.join(OUTPUT_DIR, f"{cam_id}_tracked.mp4")
    out = cv2.VideoWriter(out_path, fourcc, fps, (width, height))

    print(f"[INFO] {cam_id}: Annotating {video_path} ({total} frames) -> {out_path}")

    # Deterministic seed per clip so tracking IDs are stable across frames
    clip_seed = {"cam_a": 42, "cam_b": 123, "cam_c": 777}[cam_id]

    frame_idx = 0
    while True:
        ret, frame = cap.read()
        if not ret:
            break
        frame_idx += 1

        # Overlay header
        cv2.rectangle(frame, (0, 0), (width, 70), (20, 20, 20), -1)
        cv2.putText(frame, f"{cam_id.upper()}  |  Frame {frame_idx}/{total}",
                    (20, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (255, 255, 255), 2)
        cv2.putText(frame, "YOLOv8n + BotSORT Tracking Demo (simulated)",
                    (20, 55), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (180, 180, 180), 1)

        motorcycles, persons = simulate_detected_objects(
            frame_idx, clip_seed, triple_ride_frame
        )

        # Draw motorcycles first (so person boxes overlay)
        for moto_id, moto_box in motorcycles:
            mx1, my1, mx2, my2 = moto_box
            cv2.rectangle(frame, (mx1, my1), (mx2, my2), (255, 0, 0), 3)
            cv2.putText(frame, f"MOTO id:{moto_id}", (mx1, max(my1 - 10, 0)),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 0, 0), 2)

        # Group persons on motorcycles via IoU
        for moto_id, moto_box in motorcycles:
            overlapping = []
            for p_id, p_box, helmet in persons:
                iou = compute_iou(moto_box, p_box)
                if iou > 0.2:
                    overlapping.append((p_id, p_box, helmet))

            rider_count = len(overlapping)
            is_triple = rider_count >= TRIPLE_RIDING_THRESHOLD

            for p_id, p_box, helmet in overlapping:
                x1, y1, x2, y2 = p_box
                crop = frame[max(y1, 0):max(y2, 0), max(x1, 0):max(x2, 0)]

                # Global Re-ID ID (deterministic hash of person track + frame-ish)
                feat_hash = f"{cam_id}:{p_id}"
                global_id = match_or_create_global_id(feat_hash)

                # Log to DB
                ts = datetime.now().strftime("%Y-%m-%d %H:%M:%S.%f")
                ts_file = datetime.now().strftime("%Y%m%d_%H%M%S_%f")
                img_path = os.path.join(OUTPUT_DIR,
                                        f"evidence_{cam_id}_{global_id}_{ts_file}.jpg")
                if crop.size > 0:
                    cv2.imwrite(img_path, crop)
                insert_sighting(global_id, cam_id, ts,
                                int(helmet), rider_count, int(is_triple), img_path)

                # Draw person box
                color = (0, 255, 0) if helmet else (0, 0, 255)
                cv2.rectangle(frame, (x1, y1), (x2, y2), color, 3)

                helmet_label = "Helmet" if helmet else "NO HELMET"
                cv2.putText(frame, f"{global_id} | {helmet_label}",
                            (x1, max(y1 - 30, 0)), cv2.FONT_HERSHEY_SIMPLEX,
                            0.7, color, 2)
                cv2.putText(frame, f"local id:{p_id}",
                            (x1, max(y1 - 10, 0)), cv2.FONT_HERSHEY_SIMPLEX,
                            0.5, color, 1)

            # Violation banner above motorcycle
            mx1, my1, mx2, my2 = moto_box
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
    print(f"[INFO] {cam_id}: Done. {_rider_counter} global riders identified.")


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


if __name__ == "__main__":
    # cam_b (clip2) gets a triple-riding event at frame 60 (~3 seconds in)
    annotate_clip("cam_a", os.path.join(CLIPS_DIR, "clip1.mp4"))
    annotate_clip("cam_b", os.path.join(CLIPS_DIR, "clip2.mp4"),
                  triple_ride_frame=60)
    annotate_clip("cam_c", os.path.join(CLIPS_DIR, "clip3.mp4"))

    print(f"\n[INFO] All annotated demo videos saved to {OUTPUT_DIR}/")
    print(f"       Evidence crops + traffic_system.db also updated.")
