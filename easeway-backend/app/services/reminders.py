import asyncio
import logging
from datetime import datetime, timedelta, timezone

from apscheduler.schedulers.background import BackgroundScheduler
from sqlalchemy.exc import IntegrityError

from app.core.database import SessionLocal
from app.models.commute import Commute
from app.models.notification_log import NotificationLog
from app.models.push_token import PushToken
from app.services.departure import APP_TZ
from app.services.estimates import build_estimate
from app.services.maps import MapsError
from app.services.push import send_push

logger = logging.getLogger(__name__)

LEAD_MINUTES = 10  # start reminding this long before leave_at
GRACE_MINUTES = 5  # still remind this long after leave_at
HORIZON = timedelta(hours=3)  # only estimate commutes arriving within this time
ESTIMATE_TTL = timedelta(minutes=10)

_estimate_cache: dict[int, tuple[datetime, datetime]] = (
    {}
)  # commute_id -> (cached_at, leave_at)


def arrival_today(commute, now: datetime) -> datetime | None:
    """Today's arrival moment, or None if the commute doesn't run today. Days: 0 = Sunday."""
    local_today = now.astimezone(APP_TZ).date()
    days = set(commute.days_of_week or []) or set(range(7))
    if local_today.isoweekday() % 7 not in days:
        return None
    return datetime.combine(local_today, commute.arrival_time, tzinfo=APP_TZ)


def is_candidate(commute, now: datetime) -> bool:
    if not commute.is_active:
        return False
    arrival = arrival_today(commute, now)
    return arrival is not None and now < arrival <= now + HORIZON


def in_reminder_window(leave_at: datetime, now: datetime) -> bool:
    minutes_until = (leave_at - now).total_seconds() / 60
    return -GRACE_MINUTES <= minutes_until <= LEAD_MINUTES


def reminder_text(commute, leave_at: datetime) -> tuple[str, str]:
    time_text = leave_at.astimezone(APP_TZ).strftime("%I:%M %p").lstrip("0")
    return "Easeway", f"Leave by {time_text} for {commute.name}"


def get_leave_at(db, commute, now: datetime) -> datetime:
    cached = _estimate_cache.get(commute.id)
    if cached and now - cached[0] < ESTIMATE_TTL:
        return cached[1]
    estimate = asyncio.run(build_estimate(commute, db, now))
    _estimate_cache[commute.id] = (now, estimate["leave_at"])
    return estimate["leave_at"]


def process_commute(db, commute, now, send=send_push, estimate=get_leave_at) -> str:
    """Check one commute and send its reminder if it's time. Returns what happened."""
    if not is_candidate(commute, now):
        return "not_candidate"

    local_today = now.astimezone(APP_TZ).date()
    already = (
        db.query(NotificationLog.id)
        .filter(
            NotificationLog.commute_id == commute.id,
            NotificationLog.notify_date == local_today,
        )
        .first()
    )
    if already:
        return "already_sent"

    try:
        leave_at = estimate(db, commute, now)
    except MapsError as exc:
        logger.warning("No estimate for commute %s: %s", commute.id, exc)
        return "no_estimate"
    if not in_reminder_window(leave_at, now):
        return "not_in_window"

    tokens = [
        row[0]
        for row in db.query(PushToken.token).filter(
            PushToken.user_id == commute.user_id
        )
    ]
    if not tokens:
        return "no_devices"

    log = NotificationLog(commute_id=commute.id, notify_date=local_today)
    try:
        db.add(log)
        db.commit()
    except IntegrityError:
        db.rollback()
        return "already_sent"

    title, body = reminder_text(commute, leave_at)
    result = send(tokens, title, body, {"commute_id": commute.id})
    if not result.ok:
        db.delete(log)  # let the next minute try again
        db.commit()
        return "send_failed"

    if result.dead_tokens:
        db.query(PushToken).filter(PushToken.token.in_(result.dead_tokens)).delete(
            synchronize_session=False
        )
        db.commit()
    for error in result.errors:
        logger.warning("Expo rejected a reminder for commute %s: %s", commute.id, error)
    logger.info("Sent reminder for commute %s: %s", commute.id, body)
    return "sent"


def run_reminder_check(now: datetime | None = None) -> None:
    now = now or datetime.now(timezone.utc)
    db = SessionLocal()
    try:
        for commute in db.query(Commute).filter(Commute.is_active.is_(True)).all():
            try:
                process_commute(db, commute, now)
            except Exception:
                db.rollback()
                logger.exception("Reminder check failed for commute %s", commute.id)
    except Exception:
        logger.exception("Reminder job failed")
    finally:
        db.close()


scheduler = BackgroundScheduler(timezone=timezone.utc)


def start_scheduler() -> None:
    scheduler.add_job(
        run_reminder_check,
        "interval",
        minutes=1,
        id="departure-reminders",
        max_instances=1,
        coalesce=True,
        replace_existing=True,
    )
    scheduler.start()


def stop_scheduler() -> None:
    if scheduler.running:
        scheduler.shutdown(wait=False)
