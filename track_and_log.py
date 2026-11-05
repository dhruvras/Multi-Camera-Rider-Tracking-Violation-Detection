import cv2
import os
from datetime import datetime
from ultralytics import YOLO
from database import init_db, insert_sighting

# Configuration
VIDEO_PATH = "data/clips/clip1.mp4"
CAMERA_ID = "cam_a"
MODEL_PATH = "yolov8n.pt"
EVIDENCE_DIR = "outputs/evidence"

# COCO classes to track: person (0) and motorcycle (3)
TARGET_CLASSES = {"person", "motorcycle"}


def main():
    # Initialize the database and create the sightings table.
    init_db()

    # Create the evidence output directory.
    os.makedirs(EVIDENCE_DIR, exist_ok=True)

    # Load the pre-trained YOLOv8n model.
    model = YOLO(MODEL_PATH)

    # Open the video file (camera cam_a).
    cap = cv2.VideoCapture(VIDEO_PATH)
    if not cap.isOpened():
        print(f"Error: Could not open video file {VIDEO_PATH}")
        return

    while True:
        # Read the next frame.
        ret, frame = cap.read()
        if not ret:
            break

        # Run YOLO tracking with persistent track IDs across frames.
        # Lower confidence and higher resolution help catch small/distant riders.
        results = model.track(frame, persist=True, conf=0.25, imgsz=1280, tracker='botsort.yaml', verbose=False)

        for result in results:
            boxes = result.boxes
            if boxes is None or boxes.id is None:
                continue

            for box in boxes:
                track_id = int(box.id[0])
                class_id = int(box.cls[0])
                class_name = model.names[class_id]

                # Only track motorcycles and people (riders).
                if class_name not in TARGET_CLASSES:
                    continue

                conf = float(box.conf[0])
                x1, y1, x2, y2 = map(int, box.xyxy[0])

                # Crop the image of the tracked rider/object.
                crop = frame[y1:y2, x1:x2]

                # Build a unique filename for the evidence image.
                timestamp_str = datetime.now().strftime("%Y%m%d_%H%M%S_%f")
                filename = f"{class_name}_{track_id}_{timestamp_str}.jpg"
                image_path = os.path.join(EVIDENCE_DIR, filename)
                cv2.imwrite(image_path, crop)

                # Log the sighting into the database.
                timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S.%f")
                insert_sighting(
                    rider_id=str(track_id),
                    camera_id=CAMERA_ID,
                    timestamp=timestamp,
                    has_helmet=1,
                    rider_count=1,
                    is_triple_riding=0,
                    image_path=image_path,
                )

                # Draw the bounding box and track ID on the frame.
                cv2.rectangle(frame, (x1, y1), (x2, y2), (0, 255, 0), 2)
                label = f"{class_name} id:{track_id} {conf:.2f}"
                cv2.putText(
                    frame,
                    label,
                    (x1, max(y1 - 10, 0)),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.6,
                    (0, 255, 0),
                    2,
                )

        # Show the video on screen.
        cv2.imshow("Tracking - cam_a", frame)

        # Press the 'q' key to close the window.
        if cv2.waitKey(1) & 0xFF == ord("q"):
            break

    cap.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
