import cv2
import os
import numpy as np
from datetime import datetime
from ultralytics import YOLO
from database import init_db, insert_sighting

# Camera -> video clip mapping
CAMERAS = {
    "cam_a": "data/clips/clip1.mp4",
    "cam_b": "data/clips/clip2.mp4",
    "cam_c": "data/clips/clip3.mp4",
}

MODEL_PATH = "yolov8n.pt"
EVIDENCE_DIR = "outputs/evidence"

# COCO classes: person (0), motorcycle (3)
CLASS_PERSON = 0
CLASS_MOTORCYCLE = 3

# Re-ID configuration
REID_THRESHOLD = 0.55

# Violation thresholds
TRIPLE_RIDING_THRESHOLD = 3  # >= 3 people on a bike = violation

# Global registry: {global_rider_id: feature_vector}
_global_rider_registry = {}
_rider_counter = 0


def extract_features(crop):
    """Extract HSV color histogram features from a rider crop."""
    if crop is None or crop.size == 0:
        return None
    crop = cv2.resize(crop, (64, 128))
    hsv = cv2.cvtColor(crop, cv2.COLOR_BGR2HSV)
    hist = cv2.calcHist([hsv], [0, 1, 2], None, [8, 4, 4],
                        [0, 180, 0, 256, 0, 256])
    cv2.normalize(hist, hist)
    return hist.flatten()


def cosine_similarity(f1, f2):
    """Compute cosine similarity between two feature vectors."""
    if f1 is None or f2 is None:
        return 0.0
    n1 = np.linalg.norm(f1)
    n2 = np.linalg.norm(f2)
    if n1 == 0 or n2 == 0:
        return 0.0
    return float(np.dot(f1, f2) / (n1 * n2))


def match_or_create_global_id(features):
    """Match appearance features against the global rider registry."""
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
    """Detect helmet presence using color heuristics on the head region.

    Heuristic: The head region (top 35% of person crop) is analyzed.
    - High skin-tone pixel ratio → no helmet (skin visible)
    - Low skin-tone ratio → helmet likely worn (dark/uniform colors)
    Returns 1 if helmet detected, 0 if not.
    """
    if person_crop is None or person_crop.size == 0:
        return 1  # Default: assume helmet if can't analyze

    h, w = person_crop.shape[:2]
    head_region = person_crop[0:int(h * 0.35), :]

    if head_region.size == 0:
        return 1

    hsv = cv2.cvtColor(head_region, cv2.COLOR_BGR2HSV)

    # Skin tone range in HSV (covers most human skin tones)
    skin_mask = cv2.inRange(hsv, np.array([0, 20, 60]), np.array([50, 150, 255]))
    skin_ratio = cv2.countNonZero(skin_mask) / float(head_region.size)

    # If >30% skin-tone pixels in head region → likely no helmet
    return 0 if skin_ratio > 0.30 else 1


def compute_iou(box1, box2):
    """Compute Intersection over Union of two bounding boxes."""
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


def process_camera(cam_id, video_path, model):
    """Process a single camera's video clip with cross-camera Re-ID and violation detection.

    For each frame, detects motorcycles and persons. Persons overlapping with
    motorcycles are grouped as riders on that bike. Each unique rider (across
    all cameras) gets a stable global ID via appearance-based Re-ID.

    Violation detection:
    - Triple riding: >= 3 persons on one motorcycle
    - No helmet: skin-tone detected in head region of person crop
    """
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        print(f"[ERROR] {cam_id}: Could not open video file {video_path}")
        return

    print(f"[INFO] {cam_id}: Processing {video_path}")

    # Collect detections grouped by local track ID within this camera.
    # {local_track_id: {'class': str, 'detections': [(conf, crop, timestamp, bbox), ...]}}
    track_detections = {}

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
                class_name = model.names[class_id]
                conf = float(box.conf[0])
                x1, y1, x2, y2 = map(int, box.xyxy[0])

                if class_id == CLASS_MOTORCYCLE:
                    motorcycles.append((track_id, (x1, y1, x2, y2)))
                elif class_id == CLASS_PERSON:
                    persons.append((track_id, (x1, y1, x2, y2)))

                    # Store person detection grouped by local track ID
                    crop = frame[max(y1, 0):max(y2, 0), max(x1, 0):max(x2, 0)]
                    if crop.size == 0:
                        continue
                    timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S.%f")

                    if track_id not in track_detections:
                        track_detections[track_id] = {
                            'class': 'person',
                            'detections': [],
                        }
                    track_detections[track_id]['detections'].append(
                        (conf, crop, timestamp, (x1, y1, x2, y2))
                    )

        # For each motorcycle, find overlapping persons → rider count
        for moto_track_id, moto_box in motorcycles:
            # Find persons overlapping with this motorcycle
            overlapping_persons = []
            for person_track_id, person_box in persons:
                iou = compute_iou(moto_box, person_box)
                # Consider person "on" motorcycle if IoU > 0.2
                if iou > 0.2:
                    overlapping_persons.append(person_track_id)

            rider_count = len(overlapping_persons)
            is_triple_riding = 1 if rider_count >= TRIPLE_RIDING_THRESHOLD else 0

            # Log each person on the motorcycle with helmet detection and violation info
            for person_track_id in overlapping_persons:
                if person_track_id not in track_detections:
                    continue
                person_data = track_detections[person_track_id]
                best = max(person_data['detections'], key=lambda d: d[0])
                conf, best_crop, best_timestamp, best_bbox = best

                has_helmet = detect_helmet(best_crop)

                features = extract_features(best_crop)
                global_id = match_or_create_global_id(features)

                timestamp_str = datetime.now().strftime("%Y%m%d_%H%M%S_%f")
                filename = f"{cam_id}_person_{global_id}_{timestamp_str}.jpg"
                image_path = os.path.join(EVIDENCE_DIR, filename)
                cv2.imwrite(image_path, best_crop)

                insert_sighting(
                    rider_id=global_id,
                    camera_id=cam_id,
                    timestamp=best_timestamp,
                    has_helmet=has_helmet,
                    rider_count=rider_count,
                    is_triple_riding=is_triple_riding,
                    image_path=image_path,
                )

    cap.release()
    print(f"[INFO] {cam_id}: Processing complete")


def main():
    init_db()
    os.makedirs(EVIDENCE_DIR, exist_ok=True)
    model = YOLO(MODEL_PATH)

    print("[INFO] Starting multi-camera tracking pipeline with violation detection")
    print(f"[INFO] Cameras: {list(CAMERAS.keys())}")
    print(f"[INFO] Triple-riding threshold: >= {TRIPLE_RIDING_THRESHOLD} riders")

    for cam_id, video_path in CAMERAS.items():
        process_camera(cam_id, video_path, model)

    print(f"[INFO] Pipeline complete. {_rider_counter} unique global riders identified.")


if __name__ == "__main__":
    main()
