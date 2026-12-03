# Easeway

Easeway is a mobile-first web app that creates personalized commute schedules.

This directory contains the **FastAPI backend**.

## Tech Stack

- **Backend:** Python, FastAPI, Uvicorn, SQLAlchemy
- **Database:** Supabase Postgres (accessed with SQLAlchemy); Supabase Auth for bearer tokens

## Project Structure

```
.
├── app/
│   ├── main.py          # FastAPI app entry point
│   ├── core/            # Config and settings
│   ├── models/          # Database models
│   ├── schemas/         # Pydantic schemas
│   ├── routers/         # API routes
│   └── services/        # Business logic (e.g. Google Maps wrapper)
├── tests/               # Unit tests
│   ├── test_commutes.py # Commute creation + travel estimate
│   ├── test_maps.py     # Routes logic testing
│   └── test_places.py   # Places logic testing
├── requirements.txt     # Pip requirements
├── .env.example         # Example dotenv file (make a local copy named .env with actual info)
└── README.md            # This file
```

## Getting Started

1. Clone the repository

```bash
git clone <repo-url>
cd easeway-backend
```

2. Create and activate a virtual environment (Python 3.10+)

```bash
python3 -m venv .venv
source .venv/bin/activate # Windows PowerShell: .venv\Scripts\Activate.ps1
```

3. Install dependencies

```bash
pip install -r requirements.txt
```

4. Configure the local environment

```bash
cp .env.example .env
```

If you already have `.env`, edit it instead of overwriting it.

`SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` are the Supabase **API** settings,
used to verify users' bearer tokens. `SUPABASE_DB_URL` is the separate Supabase
**Postgres connection string** the backend uses to store commutes. Copy it from
Supabase Dashboard -> Connect -> Session pooler, change the scheme to
`postgresql+psycopg2://`, replace
`YOUR_SUPABASE_DB_PASSWORD` with the database password (URL-encode special
characters), and keep `?sslmode=require`. The session pooler on port 5432
supports IPv4, including WSL NAT networking. Its username includes the project
reference (`postgres.<project-ref>`); this differs from the direct connection's
`postgres` username.

To use the Maps service, set a real `GOOGLE_MAPS_API_KEY` with the Google
Routes API enabled. The location search endpoints also require **Places API
(New)** enabled for that key's Google Cloud project, with billing configured.
Keep the key server-side and restrict it to the required APIs. Never commit `.env`.

5. Database schema

The `commutes` table lives in Supabase and is managed from the Supabase
dashboard (SQL Editor / Table Editor); the backend does not create or migrate
tables. Its columns must match `app/models/commute.py`, including the nullable
`estimated_duration_seconds` integer column.

6. Run the server (from this directory so `.env` is found)

```bash
uvicorn app.main:app --reload
```

7. Test the API

Open http://127.0.0.1:8000/docs, or check:

```bash
curl http://127.0.0.1:8000/health
curl -H "Authorization: Bearer $TOKEN" http://127.0.0.1:8000/commutes
```

Get `$TOKEN` with `get_token.py` (see below). The commute request returns the
user's saved commutes (`[]` for a new user). Unlike `/health`, it verifies the
Supabase database connection and table setup.

`POST /commutes` requests a single driving/travel estimate from the Google Routes
API with `TRAFFIC_UNAWARE` routing after the request is validated, and saves it as
`estimated_duration_seconds`. If no estimate can be obtained, the commute is not
saved and the endpoint returns HTTP 502. Updating a commute's origin,
destination or travel mode refreshes the estimate the same way.

8. Unit tests (Routes wrapper tests do not require a live API key or database):

```bash
python -m unittest discover -s tests -v
```

### Location autocomplete and verification

The backend exposes two Google Places endpoints:

- `GET /places/autocomplete?query=BCIT&session_token=<uuid>` returns a list of
  `{ "place_id": "...", "description": "..." }` suggestions. Queries must contain
  at least two non-whitespace characters and be at most 200 characters long.
- `GET /places/details?place_id=<id>&session_token=<uuid>` resolves a selected
  suggestion to `{ "place_id": "...", "address": "...", "location":
  { "latitude": 0.0, "longitude": 0.0 } }`. A location is only returned if Google
  supplies an address and valid coordinates for the requested place ID.

Generate a UUID for each search session, reuse it for that session's autocomplete
requests and selected place's details request, then start a new session. Debounce
autocomplete requests in the client and display Google Maps attribution
alongside suggestions, per Google's Places API policies.

Invalid request parameters return HTTP 422. Unresolvable locations, upstream
failures, configuration errors, and malformed Google responses return HTTP 502
with a descriptive `detail`; they never return a verified-looking fallback.
Tests mock Google and require neither a live API key nor a database.

The frontend debounces location searches, verifies the selected places and
disables Save until both selections are valid. Editing either input invalidates
that selection. `POST /commutes` accepts their canonical addresses; it validates
the payload and computes one route estimate, rather than performing a second
Places details request. There is no separate frontend `/maps/estimate` call
during creation.
Commute endpoints and `/maps/estimate` require Supabase authentication.
Before exposing the billable Places proxy publicly, add authentication and
request rate limits to the Places endpoints.

### Commute screen: live traffic

`POST /maps/estimate` with `"traffic_aware": true` returns Google's
traffic-aware driving duration. The frontend commute screen only calls it
automatically from `min(2 × estimated_duration_seconds, 1 hour)` before the
recommended departure until departure, refreshing every 5 minutes. A temporary
developer button on the commute screen can call it at any time.

### Personalized travel time model

The backend can adjust Google's ETA using a commute's completed trips
(`commute_trips`). `app/services/prediction.py` picks one source:

| Source | When | Prediction |
| --- | --- | --- |
| `google` | Fewer than 10 completed trips for the commute, or any error | Google's ETA unchanged |
| `ratio` | 10+ trips and no model file | Google ETA × median of (actual ÷ Google ETA) for this commute |
| `model` | 10+ trips and `models/travel_time.joblib` exists | Random forest prediction |

Predictions are always held between 0.5× and 2× Google's ETA.

The model's features are `day_of_week` (0 = Sunday), `departure_hour` (local
time) and `api_eta_minutes`; the target is `actual_minutes`. They are defined
once in `app/ml/dataset.py` and shared by training and prediction.

Run these from `easeway-backend/`. They read from (and `seed_trips` writes to)
the database in `SUPABASE_DB_URL`, so use a development project.

1. Add trips. Real trips come from `POST /commute-trips`; for a demo, seed
   simulated ones (about 45 per commute):

   ```bash
   python -m scripts.seed_trips --commute-id <id>
   ```

2. Optionally preview the cleaned dataset (add `--out data/training.csv` to save it):

   ```bash
   python -m scripts.build_dataset
   ```

3. Train (needs at least 30 usable trips across all commutes by default;
   `--commute-id` trains on one commute):

   ```bash
   python -m scripts.train_model
   ```

   The newest 20% of trips are held out to compare Google's ETA, the median
   ratio and the model. `models/travel_time.joblib` is saved only if the model
   beats the ratio; otherwise any older model file is removed and the ratio is
   used. Scores are written to `models/training_report.json`.

4. Restart the server. The model is loaded once per process.

Seeded trips follow the patterns invented in `scripts/seed_trips.py`, so a
model trained on them is for demos only.

#### Using it from the frontend

`GET /commutes/{id}/estimate` (authenticated) returns the recommendation:

```json
{
  "commute_id": 1,
  "arrival_at": "2026-12-03T09:00:00-07:00",
  "leave_at": "2026-12-03T08:20:00-07:00",
  "google_eta_minutes": 30,
  "predicted_minutes": 35,
  "source": "model",
  "buffer_minutes": 5
}
```

`leave_at` is the next scheduled arrival minus `predicted_minutes` and the
buffer. `source` tells the client whether the time is personalized (`model` or
`ratio`) or plain Google (`google`). Each call makes one billable Google Routes
request; a Routes failure returns HTTP 502. The departure reminder service uses
the same estimate.

**Current status:** the frontend does not call this endpoint yet. The commute
screen still computes departure locally (`src/utils/commute-time.ts`) from the
saved estimate and `POST /maps/estimate`. Showing the personalized time needs
a client function in `src/services/commutes.ts` and a change to
`src/app/commutes/[id].tsx`.

#### Demo

The commute screen does not show the prediction yet, so the demo runs through
`/docs`. The only place it reaches the phone is the departure reminder.

**Before the demo**

1. Point `.env` at a development Supabase project. To show the reminder on a
   phone, also set `ENABLE_DEV_ENDPOINTS=true`.
2. Sign in on the app as a demo user and create two commutes: **A** (will get
   trip history) and **B** (no trips).
3. Seed trips for A only:

   ```bash
   python -m scripts.seed_trips --commute-id <A>
   ```

4. Rehearse `python -m scripts.train_model` once. It only saves a model if the
   model beats the ratio, so check which result you get. Then delete
   `models/travel_time.joblib` so the demo starts without a model.
5. Start `uvicorn app.main:app`, get a token with `get_token.py`, and click
   Authorize in `/docs`.

**Live**

| Step | Action | What it shows |
| --- | --- | --- |
| 1 | `GET /commutes/{B}/estimate` | `source: "google"`; `predicted_minutes` equals `google_eta_minutes`. No history, no personalization. |
| 2 | `GET /commutes/{A}/estimate` | `source: "ratio"`; `predicted_minutes` is above Google's ETA because this user's trips run slower. |
| 3 | `python -m scripts.train_model` | Mean error in minutes for Google, the ratio and the model on the newest trips. |
| 4 | Restart `uvicorn` | The model is loaded once per process; `--reload` does not watch `.joblib` files. |
| 5 | `GET /commutes/{A}/estimate` | `source: "model"` (or `"ratio"` if the model did not win in step 3). |
| 6 (optional) | `POST /dev/commutes/{A}/test-reminder` | A push notification with the personalized leave time. Needs a physical phone signed in to the app so its push token is registered. |

**Notes**

- Say that the trips are simulated by `scripts/seed_trips.py`, with patterns
  built in (Monday and Friday run longer; rush hour is worse than Google
  expects). It is not real personalization.
- If the model does not beat the ratio, that is a valid result: the app keeps
  using the ratio.
- Don't show the commute screen next to these results. It computes its own
  departure time and will show a different one.
- Each `/estimate` and `/test-reminder` call is a billable Google Routes request.

### Setup Test User For Backend Testing

Do this once

1. Copy `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` from `.env.example` into your `.env`
2. Create a test user on Supabase: Dashboard -> Authentication -> Users -> Add user -> Create new user (Auto Confirm User ticked)

From easeway-backend:

```bash
python get_token.py signup me@example.com a-test-password   # first time only
python get_token.py me@example.com a-test-password          # every time after
```

In /docs, click Authorize and paste the token. The tokens expire so just rerun the script.
