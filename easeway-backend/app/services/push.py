import logging
from dataclasses import dataclass, field

import httpx

logger = logging.getLogger(__name__)

EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"


@dataclass
class PushResult:
    ok: bool  # the request reached Expo and was accepted
    errors: list[str] = field(default_factory=list)
    dead_tokens: list[str] = field(
        default_factory=list
    )  # tokens Expo says no longer exist


def send_push(
    tokens: list[str], title: str, body: str, data: dict | None = None
) -> PushResult:
    messages = [
        {
            "to": token,
            "title": title,
            "body": body,
            "sound": "default",
            "data": data or {},
        }
        for token in tokens
    ]
    try:
        response = httpx.post(
            EXPO_PUSH_URL,
            json=messages,
            headers={"Accept": "application/json", "Content-Type": "application/json"},
            timeout=10,
        )
        response.raise_for_status()
        tickets = response.json()["data"]
    except (httpx.HTTPError, ValueError, KeyError):
        logger.exception("Expo push request failed")
        return PushResult(ok=False, errors=["request_failed"])

    errors, dead = [], []
    for token, ticket in zip(tokens, tickets):
        if ticket.get("status") == "ok":
            continue
        error = (ticket.get("details") or {}).get("error") or ticket.get(
            "message", "unknown"
        )
        errors.append(error)
        if error == "DeviceNotRegistered":
            dead.append(token)
    return PushResult(ok=True, errors=errors, dead_tokens=dead)
