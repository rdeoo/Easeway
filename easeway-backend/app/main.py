import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.core.config import settings
from app.services.reminders import start_scheduler, stop_scheduler

from app.routers import commutes, maps, places, trips, devices

logging.basicConfig(level=logging.INFO)


@asynccontextmanager
async def lifespan(app: FastAPI):
    if settings.REMINDERS_ENABLED:
        start_scheduler()
    yield
    stop_scheduler()


app = FastAPI(title="Easeway API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

if settings.ENABLE_DEV_ENDPOINTS:
    from app.routers import dev

    app.include_router(dev.router)

app.include_router(commutes.router)
app.include_router(maps.router)
app.include_router(places.router)
app.include_router(trips.router)
app.include_router(devices.router)


@app.get("/health")
def health_check():
    return {"status": "ok"}
