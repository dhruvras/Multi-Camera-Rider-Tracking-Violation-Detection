import cv2
from ultralytics import YOLO

# Load the pre-trained YOLOv8n model
model = YOLO("yolov8n.pt")

# COCO classes we want to draw bounding boxes for
TARGET_CLASSES = {"person", "motorcycle"}

# Open the video file
cap = cv2.VideoCapture("data/clips/clip1.mp4")

if not cap.isOpened():
    print("Error: Could not open video file data/clips/clip1.mp4")
    exit(1)

while True:
    # Read the next frame
    ret, frame = cap.read()
    if not ret:
        break

    # Run object detection on the frame
    results = model(frame, verbose=False)

    # Draw bounding boxes on motorcycles and people
    for result in results:
        boxes = result.boxes
        if boxes is None:
            continue
        for box in boxes:
            class_id = int(box.cls[0])
            class_name = model.names[class_id]
            if class_name not in TARGET_CLASSES:
                continue

            x1, y1, x2, y2 = map(int, box.xyxy[0])
            conf = float(box.conf[0])

            cv2.rectangle(frame, (x1, y1), (x2, y2), (0, 255, 0), 2)
            label = f"{class_name} {conf:.2f}"
            cv2.putText(
                frame,
                label,
                (x1, max(y1 - 10, 0)),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.6,
                (0, 255, 0),
                2,
            )

    # Show the video on screen
    cv2.imshow("Detection", frame)

    # Press the 'q' key to close the window
    if cv2.waitKey(1) & 0xFF == ord("q"):
        break

cap.release()
cv2.destroyAllWindows()
