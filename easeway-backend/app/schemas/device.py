import re
from datetime import datetime

from pydantic import BaseModel, field_validator

# Expo accepts both prefixes for push tokens
TOKEN_PATTERN = re.compile(r"(ExponentPushToken|ExpoPushToken)\[[^\[\]\s]+\]")


class PushTokenCreate(BaseModel):
    token: str

    @field_validator("token")
    @classmethod
    def valid_format(cls, value: str) -> str:
        value = value.strip()
        if len(value) > 200 or not TOKEN_PATTERN.fullmatch(value):
            raise ValueError("token must look like ExponentPushToken[...]")
        return value


class PushTokenRead(BaseModel):
    id: int
    token: str
    created_at: datetime

    model_config = {"from_attributes": True}
