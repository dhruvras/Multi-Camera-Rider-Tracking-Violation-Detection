import sys
from database import fetch_sightings_by_rider


def main():
    if len(sys.argv) < 2:
        print("Usage: python query_rider_path.py <rider_id>")
        sys.exit(1)

    rider_id = sys.argv[1]

    sightings = fetch_sightings_by_rider(rider_id)

    if not sightings:
        print(f"No sightings found for rider_id: {rider_id}")
        return

    print(f"Timeline for rider_id: {rider_id}")
    print("=" * 60)
    for i, s in enumerate(sightings, start=1):
        print(f"[{i}] camera_id:  {s['camera_id']}")
        print(f"    timestamp:  {s['timestamp']}")
        print(f"    image_path: {s['image_path']}")
        print("-" * 60)


if __name__ == "__main__":
    main()
