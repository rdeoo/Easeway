import logging
from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.auth import get_current_user_id
from app.core.database import get_db
from app.models.push_token import PushToken
from app.schemas.device import PushTokenCreate, PushTokenRead

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/devices", tags=["devices"])


@router.post("/push-token", response_model=PushTokenRead)
def register_push_token(
    payload: PushTokenCreate,
    response: Response,
    user_id: UUID = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    created = False
    try:
        record = db.query(PushToken).filter(PushToken.token == payload.token).first()
        if record is None:
            record = PushToken(user_id=user_id, token=payload.token)
            db.add(record)
            created = True
        elif record.user_id != user_id:
            # The device now belongs to whoever just signed in on it
            record.user_id = user_id
            record.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(record)
    except IntegrityError:
        # Another request saved the same token a moment earlier
        db.rollback()
        record = db.query(PushToken).filter(PushToken.token == payload.token).first()
        if record is None:
            logger.exception("Integrity error registering push token")
            raise HTTPException(
                status_code=502, detail="Could not register the device."
            )
        created = False
    except SQLAlchemyError:
        db.rollback()
        logger.exception("Failed to register push token")
        raise HTTPException(status_code=502, detail="Could not register the device.")

    if created:
        response.status_code = status.HTTP_201_CREATED
    return record
