# Easeway

Easeway tells people with fixed arrival times when to leave for their recurring
commutes.

- `easeway-backend/`: FastAPI API (Python). See [its README](easeway-backend/README.md).
- `easeway-frontend/`: Expo / React Native app (TypeScript). See [its README](easeway-frontend/README.md).

## Requirements

- Python 3.10+
- Node 22.18+
- A Supabase project (Auth and Postgres)
- A Google Maps API key with the **Routes API** and **Places API (New)** enabled

## Environment Variables

Never commit `.env` or `.env.local`.

### Backend: `easeway-backend/.env`

Copy `easeway-backend/.env.example` to `.env`.

| Variable | Required | Description |
| --- | --- | --- |
| `GOOGLE_MAPS_API_KEY` | Yes | Google key for Routes and Places. Backend only. |
| `SUPABASE_DB_URL` | Yes | Postgres connection string from Supabase Dashboard → Connect → Session pooler. Change the scheme to `postgresql+psycopg2://`, URL-encode the password and keep `?sslmode=require`. |
| `SUPABASE_URL` | Yes | Supabase project API URL, used to verify users' tokens. |
| `SUPABASE_PUBLISHABLE_KEY` | Yes | Supabase publishable key, used to verify users' tokens. |
| `REMINDERS_ENABLED` | No (default `true`) | Runs the departure reminder scheduler. Set `false` to turn it off locally. |
| `ENABLE_DEV_ENDPOINTS` | No (default `false`) | Adds the `/dev` endpoints, such as the test reminder. Keep it off outside development. |

### Frontend: `easeway-frontend/.env.local`

Copy `easeway-frontend/.env.example` to `.env.local`. These values are built
into the app, so they must never include the database URL, a secret or
service-role key, or the Google key.

| Variable | Description |
| --- | --- |
| `EXPO_PUBLIC_API_URL` | Backend URL (see below). |
| `EXPO_PUBLIC_SUPABASE_URL` | Same Supabase project URL as the backend. |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Same Supabase publishable key as the backend. |

`EXPO_PUBLIC_API_URL` depends on where the app runs:

| Running on | Value |
| --- | --- |
| Web or iOS simulator | `http://127.0.0.1:8000` |
| Android emulator | `http://10.0.2.2:8000` |
| Physical phone | `http://<your computer's LAN IP>:8000` |

Restart Expo after changing `.env.local`.

## Setup and Launch

Use two terminals.

### Backend (terminal 1)

```bash
cd easeway-backend
python3 -m venv .venv
source .venv/bin/activate        # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
cp .env.example .env             # first time only, then fill it in
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

`--host 0.0.0.0` lets a phone on your network reach the API. Check it at
http://127.0.0.1:8000/health, and see the API docs at http://127.0.0.1:8000/docs.

The `commutes` and related tables are managed in the Supabase dashboard; the
backend does not create them. See the backend README for details.

### Frontend (terminal 2)

```bash
cd easeway-frontend
npm install
cp .env.example .env.local       # first time only, then fill it in
npx expo start
```

From the Expo prompt, press `w` for web, `a` for Android, `i` for iOS, or scan
the QR code with a phone.

## Notes

- On WSL2, a phone can't reach the backend by default. Use WSL mirrored
  networking or forward port 8000 from Windows, and use the Windows machine's
  LAN IP.
- After pulling, rerun `pip install -r requirements.txt` and `npm install` if
  the dependency files changed.
- Tests: in `easeway-backend/`, `python -m unittest discover -s tests -t . -v`
  (unit) and `python -m unittest discover -s tests_functional -v` (functional);
  in `easeway-frontend/`, `npm test`.
