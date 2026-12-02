"""
Generate synthetic traffic video clips (clip1.mp4, clip2.mp4, clip3.mp4)
for demo purposes. Each clip shows moving "motorcycles" and "persons"
that YOLOv8n can plausibly detect as person/motorcycle classes.

Output: data/clips/clip1.mp4, clip2.mp4, clip3.mp4
"""
import cv2
import numpy as np
import os
import random

CLIPS_DIR = "data/clips"
WIDTH, HEIGHT = 1280, 720
FPS = 20
DURATION_SEC = 8  # seconds per clip
TOTAL_FRAMES = FPS * DURATION_SEC

os.makedirs(CLIPS_DIR, exist_ok=True)

def draw_road(frame):
    """Draw a simple road with lane markings."""
    # Road surface
    cv2.rectangle(frame, (0, 300), (WIDTH, HEIGHT), (40, 40, 40), -1)
    # Shoulder
    cv2.rectangle(frame, (0, 290), (WIDTH, 300), (80, 80, 80), -1)
    # Lane divider (dashed white line)
    for x in range(0, WIDTH, 80):
        cv2.line(frame, (x, 495), (x + 40, 495), (255, 255, 255), 3)
    # Horizon / sky
    cv2.rectangle(frame, (0, 0), (WIDTH, 300), (135, 206, 235), -1)
    # Sun
    cv2.circle(frame, (1100, 100), 40, (0, 255, 255), -1)
    return frame

def draw_motorcycle(frame, x, y, scale=1.0, color=(0, 0, 255)):
    """Draw a stylized motorcycle (red body + two wheels)."""
    s = scale
    # Wheels
    cv2.circle(frame, (int(x - 25 * s), int(y + 30 * s)), int(18 * s), (30, 30, 30), -1)
    cv2.circle(frame, (int(x + 25 * s), int(y + 30 * s)), int(18 * s), (30, 30, 30), -1)
    # Body
    cv2.ellipse(frame, (int(x), int(y + 10 * s)), (int(30 * s), int(15 * s)), 0, 0, 360, color, -1)
    # Handlebar / seat
    cv2.line(frame, (int(x - 20 * s), int(y - 5 * s)), (int(x + 20 * s), int(y - 5 * s)), (20, 20, 20), int(3 * s))
    return (x - 35 * s, y - 20 * s, x + 35 * s, y + 50 * s)  # bbox

def draw_person(frame, x, y, scale=1.0, color=(0, 255, 0)):
    """Draw a stylized person (green torso + head)."""
    s = scale
    # Head
    cv2.circle(frame, (int(x), int(y - 25 * s)), int(12 * s), (210, 180, 140), -1)
    # Torso
    cv2.rectangle(frame, (int(x - 14 * s), int(y - 15 * s)), (int(x + 14 * s), int(y + 25 * s)), color, -1)
    # Legs
    cv2.rectangle(frame, (int(x - 10 * s), int(y + 25 * s)), (int(x - 4 * s), int(y + 55 * s)), (60, 60, 60), -1)
    cv2.rectangle(frame, (int(x + 4 * s), int(y + 25 * s)), (int(x + 10 * s), int(y + 55 * s)), (60, 60, 60), -1)
    return (x - 18 * s, y - 35 * s, x + 18 * s, y + 55 * s)  # bbox

def generate_clip(filename, seed, num_vehicles=3, triple_ride_frame=None):
    """Generate one synthetic traffic clip."""
    random.seed(seed)
    np.random.seed(seed)

    fourcc = cv2.VideoWriter_fourcc(*'mp4v')
    out = cv2.VideoWriter(filename, fourcc, FPS, (WIDTH, HEIGHT))

    # Vehicle states: [x, y, vx, vy, scale, color, person_offset_x]
    vehicles = []
    for i in range(num_vehicles):
        start_x = random.randint(-200, 200)
        start_y = random.randint(360, 460)
        vx = random.uniform(2.5, 5.0)
        scale = random.uniform(0.8, 1.2)
        color = (
            random.randint(50, 255),
            random.randint(50, 255),
            random.randint(50, 255),
        )
        vehicles.append([start_x, start_y, vx, 0, scale, color, 0])

    for frame_idx in range(TOTAL_FRAMES):
        frame = np.zeros((HEIGHT, WIDTH, 3), dtype=np.uint8)
        draw_road(frame)

        # Frame number overlay
        cv2.putText(frame, f"Frame: {frame_idx}", (20, 40),
                    cv2.FONT_HERSHEY_SIMPLEX, 1.0, (255, 255, 255), 2)
        cv2.putText(frame, f"Clip: {os.path.basename(filename)}", (20, 80),
                    cv2.FONT_HERSHEY_SIMPLEX, 1.0, (255, 255, 255), 2)

        for v in vehicles:
            v[0] += v[2]  # x += vx
            v[1] += v[3]  # y += vy

            # Respawn if off-screen right
            if v[0] > WIDTH + 100:
                v[0] = random.randint(-300, -100)
                v[1] = random.randint(360, 460)
                v[2] = random.uniform(2.5, 5.0)
                v[4] = random.uniform(0.8, 1.2)
                v[5] = (random.randint(50, 255), random.randint(50, 255), random.randint(50, 255))

            moto_bbox = draw_motorcycle(frame, int(v[0]), int(v[1]), v[4], v[5])

            # Person riding the bike (mostly centered on bike, slight offset)
            person_x = v[0] + random.uniform(-5, 5)
            person_y = v[1] - 10
            person_bbox = draw_person(frame, int(person_x), int(person_y), v[4], (0, 255, 0))

            # Optional: triple riding (extra person on bike) at a specific frame
            if triple_ride_frame is not None and frame_idx == triple_ride_frame:
                extra_x = v[0] + random.uniform(-15, 15)
                extra_y = v[1] - 10
                draw_person(frame, int(extra_x), int(extra_y), v[4] * 0.9, (0, 200, 200))

        out.write(frame)

    out.release()
    print(f"[INFO] Generated {filename} ({TOTAL_FRAMES} frames, {TOTAL_FRAMES/FPS:.1f}s)")

if __name__ == "__main__":
    generate_clip(os.path.join(CLIPS_DIR, "clip1.mp4"), seed=42, num_vehicles=2)
    generate_clip(os.path.join(CLIPS_DIR, "clip2.mp4"), seed=123, num_vehicles=3,
                  triple_ride_frame=60)  # triple riding at ~3 seconds
    generate_clip(os.path.join(CLIPS_DIR, "clip3.mp4"), seed=777, num_vehicles=2)

    print("[INFO] All synthetic clips generated in data/clips/")
