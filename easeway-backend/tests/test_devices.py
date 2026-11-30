from datetime import datetime, timezone
import unittest
from uuid import UUID

from fastapi.testclient import TestClient

from app.core.auth import get_current_user_id
from app.core.database import get_db
from app.main import app
from app.models.push_token import PushToken

USER = UUID("123e4567-e89b-12d3-a456-426614174000")
OTHER = UUID("99999999-9999-9999-9999-999999999999")
TOKEN = "ExponentPushToken[abcdefghijklmnopqrstuv]"


class FakeQuery:
    def __init__(self, existing):
        self.existing = existing

    def filter(self, *args, **kwargs):
        return self

    def first(self):
        return self.existing


class FakeSession:
    def __init__(self, existing=None):
        self.existing = existing
        self.added = []

    def query(self, model):
        return FakeQuery(self.existing)

    def add(self, obj):
        self.added.append(obj)

    def commit(self):
        pass

    def rollback(self):
        pass

    def refresh(self, obj):
        obj.id = obj.id or 1
        obj.created_at = obj.created_at or datetime.now(timezone.utc)


class DeviceRegistrationTests(unittest.TestCase):
    def setUp(self):
        app.dependency_overrides.clear()
        self.addCleanup(app.dependency_overrides.clear)
        self.client = TestClient(app)

    def signed_in(self, db):
        app.dependency_overrides[get_current_user_id] = lambda: USER
        app.dependency_overrides[get_db] = lambda: db

    def test_no_auth_returns_401(self):
        response = self.client.post("/devices/push-token", json={"token": TOKEN})
        self.assertEqual(response.status_code, 401)

    def test_bad_format_returns_422(self):
        bad_tokens = (
            "",
            "abc",
            "ExponentPushToken[]",
            "ExponentPushToken[abc",
            "ExponentPushToken[a b]",
            "Other[abc]",
        )
        self.signed_in(FakeSession())
        for bad in bad_tokens:
            with self.subTest(token=bad):
                response = self.client.post("/devices/push-token", json={"token": bad})
                self.assertEqual(response.status_code, 422)

    def test_new_token_is_created(self):
        db = FakeSession()
        self.signed_in(db)
        response = self.client.post("/devices/push-token", json={"token": TOKEN})

        self.assertEqual(response.status_code, 201)
        self.assertEqual(len(db.added), 1)
        self.assertEqual(db.added[0].user_id, USER)

    def test_same_token_again_is_not_duplicated(self):
        existing = PushToken(
            id=5, user_id=USER, token=TOKEN, created_at=datetime.now(timezone.utc)
        )
        db = FakeSession(existing)
        self.signed_in(db)
        response = self.client.post("/devices/push-token", json={"token": TOKEN})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(db.added, [])

    def test_token_moves_to_the_user_who_signs_in_on_the_device(self):
        existing = PushToken(
            id=5, user_id=OTHER, token=TOKEN, created_at=datetime.now(timezone.utc)
        )
        db = FakeSession(existing)
        self.signed_in(db)
        response = self.client.post("/devices/push-token", json={"token": TOKEN})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(existing.user_id, USER)
        self.assertEqual(db.added, [])
