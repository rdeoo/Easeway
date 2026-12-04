# Easeway Sprint 3 session handoff

Easeway helps users decide when to leave for a recurring commute. The demo connects saved routes and arrival buffers to Google Routes, historical or ML travel predictions, remote departure reminders, and completed-trip logging. This handoff describes the implementation at commit `842b6d7` and records the checks completed during the session. It is intended for a reviewer or another coding assistant working from this repository.

## Where to start

- Read the root and frontend agent instructions before editing. The root file and Sprint plan describe some earlier designs. The current manifest uses **Expo SDK 58**, and **Log commute** has replaced Start/Finish. [Root AGENTS.md](AGENTS.md) · [Frontend AGENTS.md](easeway-frontend/AGENTS.md) · [Sprint 3 task plan](SPRINT_3_TASKS.md)
- Compare `f1f24ab` (the Sprint 3 starting point) with `d9fa6d1` (the main implementation and demo artifacts) and `842b6d7` (Firebase files removed from the current Git tree). Use `git diff --stat f1f24ab..842b6d7` for a summary. Older diffs can contain Firebase configuration values. Keep them out of review output.
- Scott’s saved-commute UI and Tim’s FastAPI estimates, reminders, trip endpoint, and training pipeline were reused. The backend diff adds an endpoint regression test and the trained demo artifacts. The feature logic changes are in the frontend.
- Treat this as context for review. Follow the current user’s approvals for live Maps calls, test alerts, seeding, retraining, credential changes, and Git operations. Use only an authorized demo account. The local backend can still write to a remote Supabase database.

## What was implemented

| Area | Current behavior | Start reading here |
| --- | --- | --- |
| Android development build | Expo SDK 57 was upgraded to 58. The demo uses a local custom development client on a Pixel 8 API 35 emulator with Google Play services and Android package `com.easeway.demo`. Expo Go was used for the initial connectivity and saved-commute checks. | [package.json](easeway-frontend/package.json), [app.json](easeway-frontend/app.json), [eas.json](easeway-frontend/eas.json), [Android runbook](ANDROID_DEMO_RUNBOOK.md) |
| Remote push registration | The app registers after login or session restore, creates the Android channel before requesting permission, obtains an EAS-scoped Expo token, and posts it to `POST /devices/push-token` with the current session. Android emulator registration is supported. The iOS branch still requires a physical device and its native credentials. | [Root layout](easeway-frontend/src/app/_layout.tsx), [Push registration](easeway-frontend/src/services/push-registration.ts), [Device router](easeway-backend/app/routers/devices.py) |
| Notification presentation and taps | The native notification handler supports foreground presentation and Expo Router navigation from a valid numeric `data.commute_id`. It reads the last response for cold launch and waits for auth and router readiness. Tim’s existing test endpoint and scheduler send the remote notifications. | [Notification handler](easeway-frontend/src/components/DepartureNotifications.tsx), [Payload parsing](easeway-frontend/src/utils/notification-route.ts), [Test reminder endpoint](easeway-backend/app/routers/dev.py), [Scheduler](easeway-backend/app/services/reminders.py) |
| Saved commutes | Add and Edit share the travel-mode picker. Supabase Auth and the existing user-scoped FastAPI CRUD endpoints handle saved routes, days, arrival time, mode, and buffer. | [Add and Edit](easeway-frontend/src/app/commutes/add.tsx), [Commute service](easeway-frontend/src/services/commutes.ts), [Commute router](easeway-backend/app/routers/commutes.py) |
| Details | Recommended departure is prominent. Cards show the scheduled arrival, buffer, Google ETA, saved baseline, and any personalized prediction. The route, travel mode, repeat days, and Log commute action are below. The old developer traffic button is absent from normal UI. | [Commute details](easeway-frontend/src/app/commutes/%5Bid%5D.tsx) |
| Home | All and Today prioritize remaining arrivals today. The next eligible commute has a compact Upcoming or Leave now status. Other cards can reveal departure on demand. Logged commutes appear under **Completed** for the rest of the Vancouver calendar day, using the device’s saved completion marker. | [Commute list](easeway-frontend/src/app/commutes/index.tsx), [Scheduling and sorting](easeway-frontend/src/utils/commute-time.ts), [Local trip storage](easeway-frontend/src/lib/trip-storage.ts) |
| Trip logging | A single form uses the native date and time pickers, shows duration before submission, handles overnight timing, posts actual timestamps and any matching pre-departure estimate, and confirms the saved trip ID. A successful save hides the action until the next Vancouver day. | [Trip recorder](easeway-frontend/src/components/TripRecorder.tsx), [Trip helpers](easeway-frontend/src/utils/trip-record.ts), [Trip router](easeway-backend/app/routers/trips.py) |

## How departure estimates work

1. `build_estimate` selects the next future Vancouver arrival from the saved schedule. It uses the saved route duration and buffer to estimate when to ask Google about departure, with a floor of one minute in the future. Google Routes is queried with traffic awareness for driving.
2. The backend rounds Google’s route duration up to whole minutes. The predictor uses that ETA directly, adjusts it with the commute’s historical median ratio, or runs the trained Random Forest. It returns `arrival_at`, `leave_at`, `google_eta_minutes`, `predicted_minutes`, `source`, and `buffer_minutes`. The final calculation is **leave at = scheduled arrival − selected travel duration − saved buffer**.
3. Details, home, and the reminder sender use the backend recommendation when available. Home can compute a preliminary departure from the saved baseline and buffer before it has an estimate for that occurrence. The driving baseline was saved from a traffic-unaware Routes request during creation or a route/mode change.
4. The app’s shared cache is scoped to the authenticated user and commute ID. A cached estimate must match the occurrence’s `arrival_at` by instant. Opening details requests one fresh estimate. While focused and foregrounded, periodic requests are five minutes apart and limited to the departure window. The window opens up to twice the travel duration before departure, capped at one hour, and closes at arrival. The last valid same-occurrence result stays visible if a refresh fails. The home list reads this cache without fetching estimates for every row.
5. A prior focus rule could skip the first request when the cached result was under five minutes old. That left an old ratio prediction on screen after backend model training and restart, especially outside the periodic window. The first request now revalidates on focus, and a successful, current request replaces the cached result as a unit.

| Display label | Source |
| --- | --- |
| Saved estimate | Stored route baseline used before a successful refresh or when no same-occurrence response is available |
| Google Maps estimate | `source: google`, using Google’s ETA |
| Historical prediction | `source: ratio`, using the commute’s median actual-to-Google-ETA ratio |
| ML prediction | `source: model`, using the trained Random Forest |

The emulator and backend initially disagreed about Vancouver time because the Android time-zone data still applied the old winter clock change. The frontend scheduling helper applies Vancouver’s permanent UTC−7 rule from the March 2026 transition, with historical time-zone handling for older dates. Backend scheduling uses Python’s `America/Vancouver` time zone. Keep its time-zone data current. **Today** means the Vancouver arrival day, and a today occurrence can remain actionable after its departure time until arrival. [Frontend scheduling](easeway-frontend/src/utils/commute-time.ts) · [Backend departure math](easeway-backend/app/services/departure.py) · [Estimate service](easeway-backend/app/services/estimates.py) · [Frontend cache](easeway-frontend/src/context/CommuteContext.tsx)

## How completed trips feed personalization

- **Log commute** defaults to today in Vancouver. The date is the departure date. If the arrival clock time is earlier than the departure clock time, the form treats arrival as the next day. It sends timezone-aware timestamps and validates a duration of 1 minute through 24 hours. Tim’s API calculates `actual_minutes`. The app accepts success only after a matching `201` response.
- The app uses existing successful estimate requests to retain snapshots in account- and commute-scoped local storage. When logging, it selects the latest snapshot for the next scheduled arrival associated with the entered departure. The snapshot must have been received no later than the entered departure and within one hour before it. Its recommended departure must also be within an hour of the entered departure. Snapshots are eligible for up to 30 days and cleared on local edit/delete. The extra estimate fields are therefore available after closing or restarting the app on the same device.
- The payload sends `api_eta_minutes` from Google and `predicted_minutes` from the same recommendation. With no matching snapshot, a manual trip can still save with those fields blank. The app uses the original snapshot associated with a recoverable legacy draft where applicable. It avoids treating a fresh post-trip fetch or a traffic-unaware baseline as a departure-time Google ETA.
- Pending submissions are stored locally. An ambiguous response leaves an unconfirmed draft, which guards against retrying a POST that may already have committed. The backend currently has no trip-history read endpoint or idempotency key. A confirmed save clears the draft and records the day the log was submitted on that device. This drives **Trip logged today** and the home **Completed** section.
- The runtime predictor needs **10 completed trips for the same saved commute** with non-null actual duration and a positive Google ETA before it considers the ratio or ML path. With a usable shared model and valid features, it tries ML first. If the model is unavailable or inference fails, it tries the historical ratio. Adjusted predictions are clamped to roughly 0.5–2× the current Google ETA.
- Training requires valid departure timestamps, positive actual duration and Google ETA, and an actual-to-ETA ratio between **0.4 and 2.5**. Features are Vancouver weekday, departure hour, and Google ETA. The target is actual travel minutes. A newly qualifying trip can change the ratio when that path runs. ML training is offline, and the saved model is shared across qualifying commutes. Restart FastAPI after approved retraining because the model loader caches the artifact. [Prediction code](easeway-backend/app/services/prediction.py) · [Dataset cleaning](easeway-backend/app/ml/dataset.py) · [Trip schema](easeway-backend/app/schemas/trips.py)

### Training evidence from this session

| Commute | Data | Google MAE | Ratio MAE | Forest MAE | Result |
| --- | --- | ---: | ---: | ---: | --- |
| 19 | 45 usable simulated trips, reported by the user | 2.22 min | 0.46 min | 0.58 min | Historical ratio selected. The demo user does not have access to the owning account. |
| 37 | 80 simulated trips, 64 train and 16 test in the committed report | 1.00 min | 0.88 min | 0.78 min | Random Forest selected and saved. |

The trainer uses the oldest 80% for training and the newest 20% for testing, then saves a model only when it beats the historical ratio. A winner is refit on all usable rows before it is saved. Commute 37’s user-reported Swagger result after restarting FastAPI showed `source: model`, Google **7 min**, prediction **9 min**, buffer **5 min**, and departure **11:46 p.m.** for a midnight arrival. Those values document a specific run. Future Google ETAs and departure times can vary. Describe the training data as **simulated**. [Training report](easeway-backend/models/training_report.json) · [Training code](easeway-backend/scripts/train_model.py)

Tim’s `seed_trips` appends rows directly to the database by numeric ID, with seeded variation by weekday, rush hour, noise, and occasional incidents. Verify the ID using authenticated `GET /commutes` from the authorized account before seeding. The following commands are for an approved new demo commute only. Set `$demoCommuteId` and `$baselineMinutes` before running them from `easeway-backend`.

```powershell
.\.venv\Scripts\python.exe -m scripts.seed_trips --commute-id $demoCommuteId --base-minutes $baselineMinutes --weeks 16 --seed 42
.\.venv\Scripts\python.exe -m scripts.build_dataset --commute-id $demoCommuteId --min-trips 30
.\.venv\Scripts\python.exe -m scripts.train_model --commute-id $demoCommuteId
```

The seeder supports destructive reset flags, and the trainer can overwrite the report or remove the shared artifact when the ratio wins. Preserve those files and obtain approval before rerunning training. For a read-only evaluation of the existing data, reuse `evaluate` and `time_ordered_split` in memory. [Seeder](easeway-backend/scripts/seed_trips.py) · [Dataset preview](easeway-backend/scripts/build_dataset.py)

## Run the Android demo on Windows

Use the [Android demo runbook](ANDROID_DEMO_RUNBOOK.md) for SDK paths, the optional native rebuild, and switching between manual and automatic push. Its older rehearsal notes about Start/Finish or commute 19 should be read in light of the current logging flow and demo account described above.

The backend expects `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_DB_URL`, and `GOOGLE_MAPS_API_KEY` in its environment. The frontend expects `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and `EXPO_PUBLIC_API_URL`. Use `http://10.0.2.2:8000` for the Android emulator. Keep the database URL, Maps key, and private FCM service-account material out of frontend variables and review artifacts.

With the existing development build installed, start the Pixel 8 emulator. Run FastAPI from `easeway-backend` and Metro from `easeway-frontend` in separate terminals.

```powershell
# Terminal A, from easeway-backend. Use manual reminder mode.
$env:ENABLE_DEV_ENDPOINTS = "true"
$env:REMINDERS_ENABLED = "false"
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

```powershell
# Terminal B, from easeway-frontend, with adb on PATH.
$env:EXPO_PUBLIC_API_URL = "http://10.0.2.2:8000"
adb -e reverse tcp:8081 tcp:8081
npx.cmd expo start --dev-client --localhost --port 8081
```

Press **a** in Metro, sign in, and allow notifications. Windows Swagger runs at `http://127.0.0.1:8000/docs`. The emulator uses `10.0.2.2` to reach the same host port, and ADB reverse exposes Metro. Campus Wi-Fi does not change those local addresses. Internet access is still required for Supabase, Google Routes/Places, Expo Push, and FCM.

- **Manual push.** Authorize in Swagger and call `POST /dev/commutes/{id}/test-reminder` for an owned commute. Check the emulator for actual delivery and tap into the detail screen.
- **Automatic push.** Restart FastAPI with `ENABLE_DEV_ENDPOINTS=false` and `REMINDERS_ENABLED=true`. Run one scheduler for the demo database. Use a new active short driving commute due today in Vancouver with a small buffer. The scheduler checks every minute for today’s future arrivals within three hours and sends from 10 minutes before through 5 minutes after `leave_at`. It caches estimates for 10 minutes and records one alert per commute/date.
- **Android rebuild.** Supply the Firebase Android config for the existing Expo-linked project and `com.easeway.demo` in both ignored locations, `easeway-frontend/google-services.json` and `easeway-frontend/android/app/google-services.json`. The runbook uses `FIREBASE_ANDROID_CONFIG` as the path to the downloaded file. With the SDK and JDK configured, use `npx.cmd expo run:android --device emulator-5554 --no-bundler` and restart Metro. The existing EAS project and FCM V1 credential enable remote delivery. A cloud build and Apple Developer membership were unnecessary for this Android demo.

## Verification and limits

- The user confirmed signed-in saved commutes on the emulator, manual and automatic remote push delivery, a live model response in Swagger, and a completed-trip row in Supabase. Emulator checks during the session also covered Today ordering, departure disclosure, Add travel modes, Android date/time pickers, and the revised details cards.
- The automated suite covers push registration and tap payloads, authoritative estimate fields, the midnight ratio-to-model update, time-zone and sort cases, durable trip drafts and snapshots, and the trip POST with a database substitute. Live Supabase confirmation of a row **with both snapshot fields populated** remains a separate rehearsal check. Fully rechecking all push launch states on the final build also remains separate from the automated tests.
- To verify the learning loop, open an owned driving commute within an hour of departure and note the updated Google and predicted values. Record a departure after that update and a completed trip on the same device. In Supabase `commute_trips`, use the ID shown by the app to confirm `status`, both estimate fields, and the backend-calculated `actual_minutes`. Back on home, check **Completed**. Compare a fresh commute with a qualifying demo commute to demonstrate the source change.
- The recommendation endpoint omits the same-response `static_duration_seconds`, so the UI shows the saved baseline and current Google duration without claiming exact traffic delay. The estimate builder also passes saved cycling mode `bike` to a Maps wrapper that expects `bicycle`. The existing CRUD baseline path maps it correctly. Keep these as separate follow-ups requiring the owner’s approval.
- Reminder times can differ from the UI when estimates were refreshed at different times. The scheduler is same-day and does not re-alert for traffic changes. The app’s device-local completion markers do not change scheduler eligibility. The token endpoint has no deregistration route, and receipt polling is absent. Use controlled demo accounts, and distinguish a push ticket from on-screen delivery.
- The Firebase Android files are ignored and absent from the current Git tree. Earlier commits retain the Firebase client identifier key. The session verified that it differs from the backend Maps key. No key rotation or history rewrite was performed. The four local documentation patterns in `.gitignore` match both AGENTS files, `SPRINT_3_TASKS.md`, and `ANDROID_DEMO_RUNBOOK.md`. They remain tracked at the reference commit. The existing project READMEs and backend API reference remain available. [Frontend README](easeway-frontend/README.md) · [Backend README](easeway-backend/README.md) · [Backend API reference](easeway-backend/api_contract_readable.md)

### Local checks

From `easeway-frontend`:

```powershell
npm.cmd test
npx.cmd --no-install tsc --noEmit
npm.cmd run lint
```

From `easeway-backend`:

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

The handoff check passed **54 frontend tests**, **80 backend tests**, TypeScript, and lint.
