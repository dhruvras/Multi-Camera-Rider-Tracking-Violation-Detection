import os
import sqlite3

DB_NAME = os.path.join(os.path.dirname(os.path.abspath(__file__)), "traffic_system.db")


def get_connection():
    """Return a connection to the SQLite database."""
    conn = sqlite3.connect(DB_NAME)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    """Create the sightings table if it does not already exist."""
    conn = get_connection()
    try:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS sightings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                rider_id TEXT,
                camera_id TEXT,
                timestamp TEXT,
                has_helmet INTEGER,
                rider_count INTEGER,
                is_triple_riding INTEGER,
                image_path TEXT
            )
            """
        )
        conn.commit()
    finally:
        conn.close()


def insert_sighting(rider_id, camera_id, timestamp, has_helmet, rider_count, is_triple_riding, image_path):
    """Insert a new sighting into the sightings table.

    Args:
        rider_id (str): Identifier of the rider.
        camera_id (str): Identifier of the camera.
        timestamp (str): Timestamp of the sighting.
        has_helmet (int): 1 if the rider is wearing a helmet, 0 otherwise.
        rider_count (int): Number of riders on the motorcycle (1, 2, 3+).
        is_triple_riding (int): 1 if rider_count >= 3 (violation), 0 otherwise.
        image_path (str): File path to the captured image.

    Returns:
        int: The row id of the inserted sighting.
    """
    conn = get_connection()
    try:
        cursor = conn.execute(
            """
            INSERT INTO sightings (rider_id, camera_id, timestamp, has_helmet, rider_count, is_triple_riding, image_path)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (rider_id, camera_id, timestamp, int(has_helmet), int(rider_count), int(is_triple_riding), image_path),
        )
        conn.commit()
        return cursor.lastrowid
    finally:
        conn.close()


def fetch_sightings_by_rider(rider_id):
    """Fetch all sightings for a given rider_id.

    Args:
        rider_id (str): Identifier of the rider.

    Returns:
        list: A list of sighting rows (sqlite3.Row objects).
    """
    conn = get_connection()
    try:
        cursor = conn.execute(
            """
            SELECT id, rider_id, camera_id, timestamp, has_helmet, rider_count, is_triple_riding, image_path
            FROM sightings
            WHERE rider_id = ?
            ORDER BY timestamp DESC
            """,
            (rider_id,),
        )
        return cursor.fetchall()
    finally:
        conn.close()


def get_all_riders():
    """Return every unique detected rider with their first evidence thumbnail.

    Each row contains: rider_id, per-camera presence (cam_a/cam_b/cam_c booleans),
    violation summary, first/last timestamp, total_sightings, max_rider_count,
    helmet_status, and image_path.

    Returns:
        list: A list of sqlite3.Row objects.
    """
    conn = get_connection()
    try:
        cursor = conn.execute(
            """
            SELECT 
                rider_id,
                MAX(CASE WHEN camera_id = 'cam_a' THEN 1 ELSE 0 END) AS cam_a,
                MAX(CASE WHEN camera_id = 'cam_b' THEN 1 ELSE 0 END) AS cam_b,
                MAX(CASE WHEN camera_id = 'cam_c' THEN 1 ELSE 0 END) AS cam_c,
                MAX(is_triple_riding) AS any_triple_riding,
                MAX(CASE WHEN has_helmet = 0 THEN 1 ELSE 0 END) AS any_no_helmet,
                SUM(is_triple_riding) AS triple_riding_count,
                SUM(CASE WHEN has_helmet = 0 THEN 1 ELSE 0 END) AS no_helmet_count,
                COUNT(*) AS total_sightings,
                MAX(rider_count) AS max_rider_count,
                MIN(timestamp) AS first_timestamp,
                MAX(timestamp) AS last_timestamp,
                (
                    SELECT image_path 
                    FROM sightings s2 
                    WHERE s2.rider_id = s.rider_id 
                    ORDER BY timestamp ASC 
                    LIMIT 1
                ) AS image_path
            FROM sightings s
            GROUP BY rider_id
            ORDER BY first_timestamp DESC
            """
        )
        return cursor.fetchall()
    finally:
        conn.close()


def fetch_all_sightings():
    """Return every sighting row in the database, ordered by timestamp descending.

    Returns:
        list: A list of sqlite3.Row objects containing all columns.
    """
    conn = get_connection()
    try:
        cursor = conn.execute(
            """
            SELECT id, rider_id, camera_id, timestamp, has_helmet, rider_count, is_triple_riding, image_path
            FROM sightings
            ORDER BY timestamp DESC
            """
        )
        return cursor.fetchall()
    finally:
        conn.close()


def get_db_stats():
    """Return summary statistics about the database.

    Returns:
        dict: Total sightings, unique riders, cameras, and date range.
    """
    conn = get_connection()
    try:
        total = conn.execute("SELECT COUNT(*) FROM sightings").fetchone()[0]
        unique_riders = conn.execute("SELECT COUNT(DISTINCT rider_id) FROM sightings").fetchone()[0]
        cameras = [r[0] for r in conn.execute("SELECT DISTINCT camera_id FROM sightings").fetchall()]
        date_range = conn.execute(
            "SELECT MIN(timestamp), MAX(timestamp) FROM sightings"
        ).fetchone()
        return {
            "total_sightings": total,
            "unique_riders": unique_riders,
            "cameras": cameras,
            "first_timestamp": date_range[0],
            "last_timestamp": date_range[1],
        }
    finally:
        conn.close()


def get_violation_stats():
    """Return violation statistics across the database.

    Returns:
        dict: triple_riding_count, no_helmet_count, total_sightings.
    """
    conn = get_connection()
    try:
        total = conn.execute("SELECT COUNT(*) FROM sightings").fetchone()[0]
        triple = conn.execute("SELECT COUNT(*) FROM sightings WHERE is_triple_riding = 1").fetchone()[0]
        no_helmet = conn.execute("SELECT COUNT(*) FROM sightings WHERE has_helmet = 0").fetchone()[0]
        return {
            "total_sightings": total,
            "triple_riding_count": triple,
            "no_helmet_count": no_helmet,
        }
    finally:
        conn.close()


if __name__ == "__main__":
    # Initialize the database and run a quick smoke test.
    init_db()

    # Insert a sample sighting.
    row_id = insert_sighting(
        rider_id="R001",
        camera_id="cam_a",
        timestamp="2026-11-02 10:00:00",
        has_helmet=1,
        rider_count=1,
        is_triple_riding=0,
        image_path="data/sightings/sample_1.jpg",
    )
    print(f"Inserted sighting with id: {row_id}")

    # Fetch and print sightings for the sample rider.
    sightings = fetch_sightings_by_rider("R001")
    print(f"Sightings for rider R001 ({len(sightings)}):")
    for s in sightings:
        print(dict(s))
