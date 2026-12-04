from sqlalchemy import BigInteger, Column, Date, DateTime, ForeignKey, func

from app.core.database import Base


class NotificationLog(Base):
    __tablename__ = "notification_log"

    id = Column(BigInteger, primary_key=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    commute_id = Column(BigInteger, ForeignKey("commutes.id"), nullable=False)
    notify_date = Column(Date, nullable=False)
