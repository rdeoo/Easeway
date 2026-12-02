from datetime import date, datetime, time, timedelta
from types import SimpleNamespace
import unittest
from uuid import UUID

from app.models.notification_log import NotificationLog
from app.models.push_token import PushToken
from app.services import reminders
from app.services.departure import APP_TZ
from app.services.maps import MapsError
from app.services.push import PushResult

USER = UUID("123e4567-e89b-12d3-a456-426614174000")
NOW = datetime(2026, 11, 30, 7, 20, tzinfo=APP_TZ)  # a Monday
LEAVE_AT = datetime(2026, 11, 30, 7, 29, tzinfo=APP_TZ)  # 9 minutes away
COMMUTE = SimpleNamespace(
    id=1,
    user_id=USER,
    name="Work",
    is_active=True,
    arrival_time=time(8, 30),
    days_of_week=[1],
)


class FakeQuery:
    def __init__(self, rows):
        self.rows = rows

    def filter(self, *args, **kwargs):
        return self

    def first(self):
        return self.rows[0] if self.rows else None

    def __iter__(self):
        return iter(self.rows)

    def delete(self, **kwargs):
        return 0


class FakeDB:
    def __init__(self, log_exists=False, tokens=("ExponentPushToken[abc]",)):
        self.log_exists, self.tokens = log_exists, tokens
        self.added, self.deleted = [], []

    def query(self, entity):
        owner = getattr(entity, "class_", entity)
        if owner is NotificationLog:
            return FakeQuery([(1,)] if self.log_exists else [])
        if owner is PushToken:
            return FakeQuery([(t,) for t in self.tokens])
        return FakeQuery([])

    def add(self, obj):
        self.added.append(obj)

    def delete(self, obj):
        self.deleted.append(obj)

    def commit(self):
        pass

    def rollback(self):
        pass


class ReminderTests(unittest.TestCase):
    def run_reminder(
        self, db=None, now=NOW, commute=COMMUTE, leave_at=LEAVE_AT, send_ok=True
    ):
        db = db or FakeDB()
        sent = []

        def fake_send(tokens, title, body, data=None):
            sent.append((tokens, title, body))
            return PushResult(ok=send_ok)

        def fake_estimate(db_, commute_, now_):
            if isinstance(leave_at, Exception):
                raise leave_at
            return leave_at

        status = reminders.process_commute(
            db, commute, now, send=fake_send, estimate=fake_estimate
        )
        return status, db, sent

    def test_reminder_window(self):
        cases = (
            (10, True),
            (11, False),
            (0, True),
            (-5, True),
            (-6, False),
        )
        for minutes, expected in cases:
            with self.subTest(minutes=minutes):
                self.assertIs(
                    reminders.in_reminder_window(
                        NOW + timedelta(minutes=minutes), NOW
                    ),
                    expected,
                )

    def test_candidate_rules(self):
        self.assertTrue(reminders.is_candidate(COMMUTE, NOW))
        self.assertFalse(
            reminders.is_candidate(COMMUTE, NOW.replace(hour=5, minute=0))
        )
        self.assertFalse(
            reminders.is_candidate(COMMUTE, NOW.replace(hour=8, minute=31))
        )
        self.assertFalse(reminders.is_candidate(COMMUTE, NOW + timedelta(days=1)))
        inactive = SimpleNamespace(**{**COMMUTE.__dict__, "is_active": False})
        self.assertFalse(reminders.is_candidate(inactive, NOW))

    def test_reminder_text(self):
        self.assertEqual(
            reminders.reminder_text(COMMUTE, LEAVE_AT),
            ("Easeway", "Leave by 7:29 AM for Work"),
        )

    def test_sends_reminder_and_records_it(self):
        status, db, sent = self.run_reminder()
        self.assertEqual(status, "sent")
        self.assertEqual(
            sent,
            [
                (
                    ["ExponentPushToken[abc]"],
                    "Easeway",
                    "Leave by 7:29 AM for Work",
                )
            ],
        )
        self.assertEqual(db.added[0].commute_id, 1)
        self.assertEqual(db.added[0].notify_date, date(2026, 11, 30))

    def test_already_sent_today_is_skipped(self):
        status, _, sent = self.run_reminder(db=FakeDB(log_exists=True))
        self.assertEqual((status, sent), ("already_sent", []))

    def test_outside_window_sends_nothing(self):
        status, db, sent = self.run_reminder(
            leave_at=NOW + timedelta(minutes=45)
        )
        self.assertEqual((status, sent, db.added), ("not_in_window", [], []))

    def test_no_registered_device_sends_nothing(self):
        status, db, sent = self.run_reminder(db=FakeDB(tokens=()))
        self.assertEqual((status, sent, db.added), ("no_devices", [], []))

    def test_maps_failure_is_handled(self):
        status, _, sent = self.run_reminder(leave_at=MapsError("No route"))
        self.assertEqual((status, sent), ("no_estimate", []))

    def test_failed_send_releases_the_claim_so_it_can_retry(self):
        status, db, _ = self.run_reminder(send_ok=False)
        self.assertEqual(status, "send_failed")
        self.assertEqual(db.deleted, db.added)


if __name__ == "__main__":
    unittest.main()
