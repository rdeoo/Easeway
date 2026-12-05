# Easeway

Easeway is a commute planning application developed by Team 16 for COMP 7082. It helps people with recurring schedules determine when to leave to arrive on time.

People commuting to work or school often need to check traffic manually and calculate when to leave. Traffic conditions change, and a standard route estimate may not reflect how long an individual's commute actually takes. Easeway combines recurring schedules, traffic estimates, arrival buffers, historical travel times and departure reminders to simplify this process. It focuses on planning a commute rather than providing turn-by-turn navigation.

## Features

- User registration and authentication through Supabase.
- Create, view, edit and delete recurring commutes with verified addresses, travel modes, arrival times, repeat days and arrival buffers.
- Google Places autocomplete and Google Routes travel estimates, including traffic-aware driving estimates.
- Recommended departure time calculated as arrival time − recommended travel time − buffer. Details refresh on opening and periodically near departure.
- Personalized predictions: Google ETA is used initially. After at least 10 qualifying completed trips for the same commute, Easeway tries the included Random Forest model, falls back to the historical median actual-to-ETA ratio if needed, and uses Google ETA if personalization fails.
- Automatic remote departure notifications and navigation to the associated commute when tapped (Android development build).
- Completed-trip logging using actual departure and arrival times, with matching estimate data when available, to support future personalization.
- All and Today views, upcoming commute prioritization and a device-local Completed section.

## Technology Stack

- `easeway-backend/`: Python, FastAPI, SQLAlchemy, APScheduler and scikit-learn.
- `easeway-frontend/`: TypeScript, Expo SDK 58, React Native 0.88.1 and Expo Router.
- Supabase Auth and PostgreSQL; Google Maps Routes API and Places API (New).
- Expo Push Service and Firebase Cloud Messaging (FCM) for Android notifications.
- GitHub Actions for automated tests and coverage reports.

## Requirements

- Python 3.12 and Node.js 24 with npm (recommended versions used in CI).
- A Supabase account, and a configured Supabase project with email/password authentication and the application's database tables.
- A Google Maps API Demo key, or a billable Google Maps API key with **Routes API** and **Places API** enabled.
- Internet access.

No team credentials, service accounts, database access or demo accounts are provided. Create your own service projects and use your own credentials below. The new database starts empty.

Start with the web browser. Expo Go is optional for mobile testing. Android Studio and Firebase are needed only for live remote notification testing.

## First-Time Service Setup

Complete both steps before launching any version of the app. Firebase and Expo accounts are only needed for Android notification testing (Option 3).

### 1. Supabase

1. Create a project at [supabase.com/dashboard](https://supabase.com/dashboard). Save the database password.
2. In the project's **Connect** dialog, copy the project URL and publishable key. Under database connections, select **Session pooler** (port 5432) and copy its connection string. See [Supabase connection instructions](https://supabase.com/docs/guides/database/connecting-to-postgres).
3. Under Authentication, enable email/password sign-up. For a private test project, you may disable **Confirm email** to register immediately; otherwise, confirm the email before signing in.
4. In **SQL Editor → New query**, run the [database setup SQL](#database-setup) at the end of this README once. This creates the five application-schema tables (four are used by the current backend); FastAPI does not create or migrate them.

### 2. Google Maps

1. Create a project in [Google Cloud Console](https://console.cloud.google.com/) and enable billing.
2. Under **APIs & Services → Library**, enable **Routes API** and **Places API (New)**.
3. Under **APIs & Services → Credentials**, create an API key. Restrict it to those two APIs and, where practical, the backend's IP address. Set appropriate quotas and budget alerts to manage costs. See [Google Maps setup](https://developers.google.com/maps/get-started).
4. Use this key only in the backend `.env` file.

## Environment Variables

Never commit environment files or private service credentials.

### Backend: `easeway-backend/.env`

Copy `.env.example` to `.env` and replace every `YOUR_...` placeholder with your own project values.

| Variable | Required | Description |
| --- | --- | --- |
| `GOOGLE_MAPS_API_KEY` | Yes | Google Maps key (backend only). |
| `SUPABASE_DB_URL` | Yes | Supabase session pooler connection string. Use `postgresql+psycopg2://`, URL-encode the password and retain `?sslmode=require`. |
| `SUPABASE_URL` | Yes | Supabase project URL. |
| `SUPABASE_PUBLISHABLE_KEY` | Yes | Supabase publishable key. |
| `REMINDERS_ENABLED` | No | Enables automatic reminders (default `true`). Set `false` for ordinary review. |
| `ENABLE_DEV_ENDPOINTS` | No | Enables the manual reminder test endpoint (default `false`). |

Example (replace each placeholder with your own values):

```dotenv
GOOGLE_MAPS_API_KEY=YOUR_GOOGLE_MAPS_API_KEY
SUPABASE_DB_URL=postgresql+psycopg2://postgres.YOUR_PROJECT_REF:YOUR_ENCODED_PASSWORD@YOUR_POOLER_HOST:5432/postgres?sslmode=require
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
REMINDERS_ENABLED=false
ENABLE_DEV_ENDPOINTS=false
```

Copy the actual pooler host and username from Supabase rather than guessing them. The password is your database password, not your Supabase account password. Use the publishable key, not the secret or service-role key.

### Frontend: `easeway-frontend/.env.local`

Copy `.env.example` to `.env.local`. Use the same Supabase project as the backend. Do not put database credentials or the Google Maps key in the frontend.

| Variable | Description |
| --- | --- |
| `EXPO_PUBLIC_API_URL` | Backend URL (see below). |
| `EXPO_PUBLIC_SUPABASE_URL` | Supabase project URL. |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key. |

| Running on | `EXPO_PUBLIC_API_URL` |
| --- | --- |
| Web | `http://127.0.0.1:8000` |
| Expo Go on a phone | `http://<computer-LAN-IP>:8000` |
| Android emulator | `http://10.0.2.2:8000` |

Example for web:

```dotenv
EXPO_PUBLIC_API_URL=http://127.0.0.1:8000
EXPO_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
```

Restart Expo after changing `.env.local`. Restart FastAPI after changing `.env`.

## Setup and Launch

Clone the repository or open the submitted project folder. Use two terminals, starting in the repository root. On Windows, use `npm.cmd` and `npx.cmd` if PowerShell blocks the corresponding script shims.

### Backend (terminal 1)

First-time setup on macOS/Linux:

```bash
cd easeway-backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cp .env.example .env
```

Windows PowerShell equivalent:

```powershell
cd easeway-backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Copy the environment file only on first setup; do not overwrite an existing configuration. Fill it in and set `REMINDERS_ENABLED=false` and `ENABLE_DEV_ENDPOINTS=false` for ordinary review. Start the backend:

```bash
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Leave the terminal running. Check [health](http://127.0.0.1:8000/health) for `{"status":"ok"}` and [API documentation](http://127.0.0.1:8000/docs) for Swagger.

### Frontend (terminal 2)

```bash
cd easeway-frontend
npm ci
cp .env.example .env.local
```

On Windows use `Copy-Item .env.example .env.local` instead of `cp`. Copy only once and fill in the environment variables.

#### Option 1 — Web (recommended)

Set `EXPO_PUBLIC_API_URL=http://127.0.0.1:8000` and run:

```bash
npx expo start --web
```

Register a new account/sign in and test the core application features. Confirm your email if required by Supabase. An empty commute list is expected on first sign-in. Remote notifications are not supported on web.

#### Option 2 — Expo Go

1. Install an Expo Go version compatible with SDK 58 on your phone.
2. Connect the phone and computer to the same accessible network. Find the computer's LAN IP (`ipconfig` on Windows), and set `EXPO_PUBLIC_API_URL=http://<computer-LAN-IP>:8000`. Allow access to port 8000 only on a trusted local network if prompted by the firewall.
3. Stop the previous Expo process and run:

```bash
npx expo start --go --lan
```

Scan the QR code in Expo Go (Android) or the phone camera (iOS). If the app cannot connect, try opening the backend `/health` URL using the LAN IP on the phone. Remote push registration is disabled in Expo Go.

#### Option 3 — Android Studio (live notifications)

Complete this section only if testing remote notifications. Create your own Firebase and Expo/EAS projects; do not use the team's existing Expo project ID. Keep the submitted Android package name `com.easeway.demo`.

**1. Install Android Studio and create an emulator**

- Install [Android Studio](https://developer.android.com/studio). In SDK Manager, install Android SDK Platform 37, Build Tools 37.0.0, Platform-Tools, Android Emulator, NDK 27.1.12297006 and CMake 3.22.1 (the demo build configuration).
- In Device Manager, create and start a Pixel 8 virtual device using an API 35 **Google Play** system image. The emulator's API level is separate from the build SDK version.
- Set up the Android SDK and Java environment. For a standard Windows installation, run the following in the frontend PowerShell terminal; adjust paths if installed elsewhere:

```powershell
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$env:JAVA_HOME = "$env:ProgramFiles\Android\Android Studio\jbr"
$env:Path = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:Path"
adb devices -l
```

For other operating systems see [Expo's local Android setup guide](https://docs.expo.dev/get-started/set-up-your-environment/?buildEnv=local&device=simulated&mode=development-build&platform=android). Confirm the emulator is listed as `device`.

**2. Configure Firebase and Expo**

1. Create a project at [Firebase Console](https://console.firebase.google.com/). Add an Android app with the package name `com.easeway.demo` (no SHA fingerprint is needed for this basic FCM setup). Download its `google-services.json` and copy it to both paths:
   - `easeway-frontend/google-services.json`
   - `easeway-frontend/android/app/google-services.json`
2. Create an account at [expo.dev](https://expo.dev/). In `easeway-frontend/app.json`, remove the existing `expo.owner` and `expo.extra.eas.projectId` entries (keep the rest of the configuration and valid JSON). The existing `android.googleServicesFile` and notification plugin are already configured.
3. From `easeway-frontend`, run:

```bash
npx eas-cli@latest login
npx eas-cli@latest init
npx eas-cli@latest project:info
```

Select your own account and create or link a project when prompted. Confirm `app.json` now contains your own EAS project ID and, if present, your own account as the owner.

4. In your Firebase project, open **Project settings → Cloud Messaging** and ensure FCM V1 is enabled. Under **Project settings → Service accounts**, generate a private service account key (or create a dedicated service account with the Firebase Cloud Messaging API Admin role in Google Cloud). Follow [Expo's FCM credential guide](https://docs.expo.dev/push-notifications/fcm-credentials/).
5. In your Expo project's dashboard, open **Credentials → Android**, add/select the application identifier `com.easeway.demo`, then under **Service credentials → FCM V1 service account key**, upload that private JSON key. The Firebase client file and FCM credential must belong to the same Firebase project. Keep the private key outside the repository; it is not `google-services.json` and is not needed in FastAPI. Leave Expo's optional push access-token security disabled for this local review because the submitted backend does not send an Expo access token.

No EAS cloud build is required; the following step builds the app locally.

**3. Build and launch the app**

Set `EXPO_PUBLIC_API_URL=http://10.0.2.2:8000` in `.env.local`. With the emulator running, stop the previous Expo process. From `easeway-frontend`:

```bash
npx expo run:android --device --no-bundler
```

Select the running emulator. This installs the custom development client. Then run:

```bash
adb -e reverse tcp:8081 tcp:8081
npx expo start --dev-client --localhost --port 8081
```

Press `a` to open the app, sign in and allow notifications. Check the backend terminal for `POST /devices/push-token` returning 200 or 201.

If Windows encounters a native Worklets path-length build error, use a short project/SDK path and Ninja 1.12.1 as in the team's successful demo build.

## Test Live Notifications

Use the Android development client and an account registered in your own Supabase project. Keep Metro and FastAPI running. The scheduler checks all active commutes in your database and can incur Google API usage; leave it disabled except when testing automatic reminders.

### Manual notification

1. Set `ENABLE_DEV_ENDPOINTS=true` and `REMINDERS_ENABLED=false` in the backend `.env`, then restart FastAPI.
2. Create a disposable driving commute in the app. Press Home to background the app.
3. In another terminal, from `easeway-backend` with its virtual environment activated, obtain an access token for the same account (password entry is hidden):

```bash
python -c "import getpass,runpy,sys; sys.argv=['get_token.py',input('Email: '),getpass.getpass('Password: ')]; runpy.run_path('get_token.py')"
```

4. In [Swagger](http://127.0.0.1:8000/docs), click **Authorize** and paste the token. Use `GET /commutes` to find the owned commute ID. Execute `POST /dev/commutes/{commute_id}/test-reminder` once.
5. Verify that the notification actually appears in the emulator's notification shade. Tap it to open the commute. Keep the token private.

### Automatic notification

1. Set `ENABLE_DEV_ENDPOINTS=false` and `REMINDERS_ENABLED=true`, then restart FastAPI. Run only one scheduler against your test database.
2. Create a new active driving commute for today's Vancouver weekday, with a short route (2–4 minutes), a 0–1 minute buffer and an arrival about five minutes ahead. Check that its recommended departure is within the send window (10 minutes before to 5 minutes after departure, with arrival still in the future).
3. Background the app and wait for the next one-minute scheduler check. Verify receipt without calling the manual endpoint. The scheduler sends at most one accepted reminder per commute/date; use a new commute for another automatic test.
4. After testing, disable reminders and restart or stop the backend.

## Optional: Test Personalized Predictions

A fresh commute has no historical data. To demonstrate personalization without recording ten real trips, create a disposable driving commute, find its ID using the authenticated `GET /commutes` endpoint (see the manual notification token instructions above; the Android build is not required), then run from the backend virtual environment:

```bash
python -m scripts.seed_trips --commute-id YOUR_COMMUTE_ID
```

Replace `YOUR_COMMUTE_ID` with the numeric ID. The script generates simulated completed trips. Reopen that commute and check its prediction source. No additional model training is required to try the included model. Simulated trips are for demonstration, not proof of real-world prediction accuracy.

## Restarting the Project

After first-time setup, activate the backend virtual environment and run the Uvicorn command above. Start Expo using the command for your selected platform. For Android, first start the existing emulator and repeat the ADB reverse and Metro commands; rebuilding is unnecessary unless native configuration changes or the installed app is removed.

## Tests

Run from the respective directories:

```bash
# easeway-backend (virtual environment activated)
python -m unittest discover -s tests -t . -v          # unit tests
python -m unittest discover -s tests_functional -v    # functional (endpoint) tests

# easeway-frontend
npm test
```

Keep `-t .` on the unit test command: it loads `tests/__init__.py`, which sets fake settings so the tests never read your real `.env`. Functional tests send requests to the API endpoints with Google, Supabase and the database mocked. GitHub Actions runs the suites on pull requests into `development` or `main`, on pushes to `main` and on manual dispatch, and uploads backend coverage. Manual notification testing uses live services and is separate from CI.

## Known Limitations

- Local execution only; no automated production deployment.
- Remote notifications are not available in web or Expo Go; iOS remote notifications were not configured for this project.
- Fresh database provisioning is manual. Places endpoints do not yet implement authentication or rate limiting.
- The `profiles` table exists in the database but is not used by the current application; user identity and name are handled through Supabase Auth and its user metadata.
- The included ML model was evaluated using simulated trips; training is offline. A new commute uses Google until sufficient qualifying history is available.
- Cycling can fail in the live estimate endpoint because of a travel-mode naming mismatch. Use driving commutes for the review.
- Daily schedules use Vancouver time. Completed indicators are device-local; there is no dedicated trip-history retrieval endpoint.


## Database Setup

Run this once in the SQL Editor of your **new, empty Supabase project**. This setup schema is based on the submitted SQLAlchemy models and the existing Supabase schema diagram, not an exported production migration. No team data or accounts are included. Supabase manages `auth.users` automatically. All application data is accessed through FastAPI using its server-side PostgreSQL connection; RLS blocks direct client access to these tables. The diagram truncates one unused trip column name; `recommended_departure_time` is assumed below. Defaults, foreign-key deletion behavior and security policies have not been verified against a schema export.

```sql
create table public.profiles (
  id bigint generated by default as identity primary key,
  created_at timestamptz not null default now(),
  full_name text not null
);

create table public.commutes (
  id bigint generated by default as identity primary key,
  user_id uuid not null references auth.users(id),
  name text not null,
  origin_address text not null,
  destination_address text not null,
  arrival_time time not null,
  days_of_week bigint[] not null,
  arrival_buffer_minutes bigint,
  travel_mode text not null default 'drive',
  estimated_duration_seconds integer,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz
);

create table public.commute_trips (
  id bigint generated by default as identity primary key,
  created_at timestamptz not null default now(),
  commute_id bigint not null references public.commutes(id),
  api_eta_minutes bigint,
  predicted_minutes bigint,
  actual_minutes bigint,
  recommended_departure_time timestamptz, -- assumed name; not used by the backend
  departure_time timestamptz,
  arrival_time timestamptz,
  status text not null
);

create table public.push_tokens (
  id bigint generated by default as identity primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  user_id uuid not null references auth.users(id),
  token text not null unique
);

create table public.notification_log (
  id bigint generated by default as identity primary key,
  created_at timestamptz not null default now(),
  commute_id bigint not null references public.commutes(id),
  notify_date date not null,
  unique (commute_id, notify_date)
);

alter table public.profiles enable row level security;
alter table public.commutes enable row level security;
alter table public.commute_trips enable row level security;
alter table public.push_tokens enable row level security;
alter table public.notification_log enable row level security;
```

Check that all five tables appear in Table Editor. After starting the app, register and save a commute to verify the database connection. The `/health` endpoint alone does not verify the database.
