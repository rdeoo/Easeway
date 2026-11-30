from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routers import commutes, maps, places, trips, devices

app = FastAPI(title="Easeway API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(commutes.router)
app.include_router(maps.router)
app.include_router(places.router)
app.include_router(trips.router)
app.include_router(devices.router)


@app.get("/health")
def health_check():
    return {"status": "ok"}
