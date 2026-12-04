from datetime import datetime, timezone
from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import Mock
from uuid import UUID

from fastapi.testclient import TestClient

from app.core.auth import get_current_user_id
from app.core.database import get_db
from app.main import app
from app.ml.dataset import add_features, clean_trips
from app.services.prediction import _load_trips
import pandas as pd


class TripRecordingTests(TestCase):
    def test_completed_trip_preserves_estimates_and_uses_actual_elapsed_time(self):
        db = Mock()
        db.query.return_value.filter.return_value.first.return_value = SimpleNamespace(id=37)

        def refresh(trip):
            trip.id = 1
            trip.created_at = datetime.now(timezone.utc)

        db.refresh.side_effect = refresh
        app.dependency_overrides[get_db] = lambda: db
        app.dependency_overrides[get_current_user_id] = lambda: UUID(int=1)
        self.addCleanup(app.dependency_overrides.clear)
        response = TestClient(app).post(
            "/commute-trips",
            json={
                "commute_id": 37,
                "departure_time": "2025-12-03T23:46:00-08:00",
                "arrival_time": "2025-12-04T00:01:00-08:00",
                "api_eta_minutes": 7,
                "predicted_minutes": 9,
            },
        )
        self.assertEqual(response.status_code, 201)
        trip = db.add.call_args.args[0]
        db.commit.assert_called_once()
        self.assertEqual((trip.status, trip.actual_minutes), ("completed", 15))
        self.assertEqual((trip.api_eta_minutes, trip.predicted_minutes), (7, 9))
        self.assertEqual(response.json()["actual_minutes"], 15)

        # The saved positive ETA and actual duration feed the existing historical pipeline.
        db.query.return_value.filter.return_value.all.return_value = [
            (trip.actual_minutes, trip.api_eta_minutes)
        ]
        self.assertEqual(_load_trips(db, 37), [(15, 7)])
        dataset = add_features(clean_trips(pd.DataFrame([{
            "departure_time": trip.departure_time,
            "api_eta_minutes": trip.api_eta_minutes,
            "actual_minutes": trip.actual_minutes,
        }])))
        self.assertEqual(dataset[["api_eta_minutes", "actual_minutes"]].values.tolist(), [[7, 15]])
