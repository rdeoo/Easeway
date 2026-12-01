from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.concurrency import run_in_threadpool
from sqlalchemy.orm import Session

from app.core.auth import get_current_user_id
from app.core.database import get_db
from app.models.commute import Commute
from app.models.push_token import PushToken
from app.services.estimates import build_estimate
from app.services.maps import MapsError
from app.services.push import send_push
from app.services.reminders import reminder_text

router = APIRouter(prefix="/dev", tags=["dev"])


@router.post("/commutes/{commute_id}/test-reminder")
async def send_test_reminder(
    commute_id: int,
    user_id: UUID = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    """Send the real reminder for this commute now, ignoring the time window and the log."""
    commute = (
        db.query(Commute)
        .filter(Commute.id == commute_id, Commute.user_id == user_id)
        .first()
    )
    if commute is None:
        raise HTTPException(status_code=404, detail="Commute not found.")

    tokens = [
        row[0] for row in db.query(PushToken.token).filter(PushToken.user_id == user_id)
    ]
    if not tokens:
        raise HTTPException(
            status_code=409, detail="No device registered. Sign in on the app first."
        )

    try:
        estimate = await build_estimate(commute, db)
    except MapsError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)
        ) from exc

    title, body = reminder_text(commute, estimate["leave_at"])
    result = await run_in_threadpool(
        send_push, tokens, title, body, {"commute_id": commute.id, "test": True}
    )
    return {
        "message": body,
        "leave_at": estimate["leave_at"],
        "devices": len(tokens),
        "sent": result.ok,
        "errors": result.errors,
    }
