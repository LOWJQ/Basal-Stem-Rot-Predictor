import importlib
import io
import os
import sqlite3
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

from flask import Flask
from PIL import Image

from services import database
from routes.lands import lands_bp


class LandWorkflowTests(unittest.TestCase):
    def setUp(self):
        env = patch.dict(os.environ, {'BSR_DATABASE_URL': ''})
        env.start()
        self.addCleanup(env.stop)
        test_root = os.path.dirname(os.path.abspath(__file__))
        self.directory = tempfile.TemporaryDirectory(dir=test_root)
        self.assertEqual(os.path.commonpath([test_root, self.directory.name]), test_root)
        self.db_patch = patch.object(database, "DB_PATH", os.path.join(self.directory.name, "history.db"))
        self.db_patch.start()
        self.addCleanup(self.db_patch.stop)
        self.addCleanup(self.directory.cleanup)
        database.init_db()
        self.app = Flask(__name__)
        self.app.register_blueprint(lands_bp)
        self.client = self.app.test_client()
        self.headers = {"X-Device-Id": "device-a"}

    def save(self, land_id=None, lat=3.1, lon=101.6, payload=None):
        return database.save_scan(
            lat, lon, 50, [], [], {}, device_id="device-a",
            land_id=land_id, payload={} if payload is None else payload,
        )

    def test_create_named_land_without_location_or_scans(self):
        response = self.client.post("/lands", json={"name": "  North Block  "}, headers=self.headers)
        self.assertEqual(response.status_code, 201)
        land = response.json["land"]
        self.assertEqual(land["name"], "North Block")
        self.assertIsNone(land["lat"])
        self.assertIsNone(land["lon"])
        self.assertEqual(self.client.get(f"/lands/{land['id']}/scans", headers=self.headers).json["scans"], [])
        self.assertEqual(database.get_lands("device-a")[0]["scan_count"], 0)
        self.assertEqual(database.get_lands("device-b"), [])

    def test_create_rejects_missing_or_invalid_names(self):
        for name in [None, "", "  ", 42, "a" * 101]:
            with self.subTest(name=name):
                self.assertEqual(self.client.post("/lands", json={"name": name}, headers=self.headers).status_code, 400)
        self.assertEqual(database.get_lands("device-a"), [])

    def test_different_locations_stay_in_selected_land(self):
        land_id = database.create_land("North Block", "device-a")
        first = self.save(land_id)
        second = self.save(land_id, lat=3.3, lon=101.8)
        self.assertEqual(database.get_scan(first)["land_id"], land_id)
        scan = database.get_scan(second)
        self.assertEqual(scan["land_id"], land_id)
        self.assertEqual(scan["payload"]["land_id"], land_id)
        self.assertEqual((scan["lat"], scan["lon"]), (3.3, 101.8))
        self.assertEqual(database.get_land(land_id)["lat"], 3.1)
        self.assertEqual(len(database.get_lands("device-a")), 1)
        self.assertEqual(database.get_lands("device-a")[0]["scan_count"], 2)

    def test_homepage_scans_create_new_lands_even_at_same_location(self):
        first, second = self.save(), self.save()
        self.assertNotEqual(database.get_scan(first)["land_id"], database.get_scan(second)["land_id"])

    def test_failed_scan_does_not_leave_an_empty_automatic_land(self):
        with self.assertRaises(TypeError):
            self.save(payload={"invalid": object()})
        self.assertEqual(database.get_lands("device-a"), [])
        self.assertEqual(database.get_history(device_id="device-a"), [])

    def test_other_device_cannot_use_or_change_land(self):
        land_id = database.create_land("Other land", "device-b")
        with self.assertRaises(ValueError):
            self.save(land_id)
        for method, suffix in [("get", ""), ("get", "/scans"), ("patch", ""), ("delete", "")]:
            response = getattr(self.client, method)(f"/lands/{land_id}{suffix}", headers=self.headers)
            self.assertEqual(response.status_code, 404)
        self.assertIsNotNone(database.get_land(land_id))

    def test_area_history_excludes_other_locations_and_other_lands(self):
        land_id = database.create_land("North", "device-a")
        area_scan = self.save(land_id)
        self.save(land_id, lat=3.3)
        self.save()
        scans = database.get_plot_history(lat=3.1, lon=101.6, device_id="device-a", land_id=land_id)
        self.assertEqual([scan["id"] for scan in scans], [area_scan])

    def test_migration_preserves_existing_lands_and_scan_links(self):
        legacy_path = os.path.join(self.directory.name, "legacy.db")
        with sqlite3.connect(legacy_path) as conn:
            conn.execute("CREATE TABLE lands (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, lat REAL NOT NULL, lon REAL NOT NULL, device_id TEXT, created_at TEXT NOT NULL)")
            conn.execute("INSERT INTO lands VALUES (7, 'Existing', 3.1, 101.6, 'device-a', '2026-01-01')")
        conn.close()
        with patch.object(database, "DB_PATH", legacy_path):
            database.init_db()
            scan_id = self.save(7)
            database.init_db()
            self.assertEqual(database.get_land(7)["name"], "Existing")
            self.assertEqual(database.get_scan(scan_id)["land_id"], 7)
            new_id = database.create_land("New", "device-a")
            self.assertGreater(new_id, 7)
            self.assertIsNone(database.get_land(new_id)["lat"])

    def test_prediction_connects_both_entry_paths(self):
        # Exercise the real request, risk, report and persistence pipeline with
        # fixed detections/weather, avoiding model inference and external APIs.
        image_processing = types.ModuleType("services.image_processing")
        image_processing.detect_infected = lambda image_path: []
        original_image_processing = sys.modules.get("services.image_processing")
        sys.modules["services.image_processing"] = image_processing
        try:
            predict = importlib.import_module("routes.predict")
        finally:
            if original_image_processing is None:
                sys.modules.pop("services.image_processing", None)
            else:
                sys.modules["services.image_processing"] = original_image_processing
        self.app.register_blueprint(predict.predict_bp)
        from routes.history import history_bp
        self.app.register_blueprint(history_bp)
        source_dir = os.path.join(self.directory.name, "sources")
        os.makedirs(source_dir)
        land_id = database.create_land("Selected", "device-a")
        environment = {"temperature": 30, "humidity": 70, "soil_moisture": 0.2}
        with patch.object(predict, "BASE_DIR", self.directory.name), \
             patch.object(predict, "OUTPUT_DIR", self.directory.name), \
             patch.object(predict, "SOURCE_DIR", source_dir), \
             patch.object(predict, "get_env_cached", return_value=environment), \
             patch.object(predict, "submit_simulation_frame_render"):
            for selected_land in [None, land_id]:
                image = io.BytesIO()
                Image.new("RGB", (64, 64), "green").save(image, format="JPEG")
                image.seek(0)
                data = {"image": (image, "scan.jpg"), "lat": "3.3", "lon": "101.8"}
                if selected_land is not None:
                    data["land_id"] = str(selected_land)
                response = self.client.post("/predict", data=data, headers=self.headers)
                self.assertEqual(response.status_code, 200, response.json)
                result = response.json["data"]
                scan = database.get_scan(result["history_id"])
                self.assertEqual(scan["land_id"], result["land_id"])
                if selected_land is not None:
                    self.assertEqual(result["land_id"], selected_land)
                else:
                    self.assertNotEqual(result["land_id"], land_id)
                self.assertIn("report", result)
                self.assertEqual(len(result["heatmap"]), 36)
                scan_id = result["history_id"]
                with self.client.get(f"/history/{scan_id}/report", headers={"X-Device-Id": "device-b"}) as denied:
                    self.assertEqual(denied.status_code, 404)
                projection_url = f"/history/{scan_id}/simulation-frames?format=grid"
                with self.client.get(projection_url, headers={"X-Device-Id": "device-b"}) as denied:
                    self.assertEqual(denied.status_code, 404)
                with self.client.get(projection_url, headers=self.headers) as projection:
                    self.assertEqual(projection.status_code, 200)
                    frames = projection.json["priority_frames"]
                    self.assertEqual([len(frame) for frame in frames], [36] * 13)
                    self.assertEqual(frames[0], [
                        {key: cell[key] for key in ("x", "y", "risk")} for cell in result["heatmap"]
                    ])
                for route, filename, signature in (
                    ("pdf", f"bsr-report-{scan_id}.pdf", b"%PDF"),
                    ("excel", f"bsr-data-{scan_id}.xlsx", b"PK\x03\x04"),
                ):
                    with self.client.get(f"/history/{scan_id}/report/{route}", headers=self.headers) as download:
                        self.assertEqual(download.status_code, 200)
                        self.assertIn(f"attachment; filename={filename}", download.headers["Content-Disposition"])
                        self.assertTrue(download.data.startswith(signature))
            for value, status in [("invalid", 400), ("999999", 404)]:
                self.assertEqual(self.client.post("/predict", data={"land_id": value}, headers=self.headers).status_code, status)
            other_land = database.create_land("Other", "device-b")
            self.assertEqual(self.client.post("/predict", data={"land_id": str(other_land)}, headers=self.headers).status_code, 404)
            count = len(database.get_lands("device-a"))
            self.assertEqual(self.client.post("/predict", data={}, headers=self.headers).status_code, 400)
            self.assertEqual(len(database.get_lands("device-a")), count)


if __name__ == "__main__":
    unittest.main()
