# Easeway Android demo on Windows

Use this on the **same laptop and Pixel 8 virtual device** after travelling or rebooting. You have already verified both manual and automatic remote push. A normal shutdown preserves the installed Easeway development client, Firebase configuration, permissions, and usually the signed-in session. It stops the emulator, FastAPI, and Metro. **Start those three again. A rebuild is usually unnecessary.**

## 1. Start the emulator

Connect the laptop to the internet. In Android Studio → **Device Manager**, press ▶ beside your existing **Pixel 8 (API 35, Google Play)**. Wait for the Android home screen. Keep this virtual device and its data. Open the installed **Easeway development client** when directed below.

## 2. Terminal A — start FastAPI for the manual test

Open PowerShell and leave this terminal running so you can watch the registration and reminder requests:

```powershell
cd C:\Users\xnati\rohan-dev\Easeway-demo3\easeway-backend
$env:ENABLE_DEV_ENDPOINTS = "true"
$env:REMINDERS_ENABLED = "false"
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Open <http://127.0.0.1:8000/health> on Windows. Expect `{"status":"ok"}`. This verifies FastAPI is listening. Signing in and loading commutes will also check Supabase.

## 3. Terminal B — start the frontend

The native Android app is already installed. **Metro** serves its JavaScript during development. Metro was started for you during the original build session; after a reboot, start it yourself. Leave **both A and B** running.

```powershell
cd C:\Users\xnati\rohan-dev\Easeway-demo3\easeway-frontend
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Easeway\AndroidSdk"
$env:Path = "$env:ANDROID_HOME\platform-tools;$env:Path"
$env:EXPO_PUBLIC_API_URL = "http://10.0.2.2:8000"
adb devices -l
adb -e reverse tcp:8081 tcp:8081
npx.cmd expo start --dev-client --localhost --port 8081
```

Expect one emulator listed as `device`. Once Metro is ready, press **a** in Terminal B. Sign in on Easeway if prompted. Tap **Allow** if Android asks for notification permission. On later launches Android normally remembers that choice. Verify your saved commute list loads and look in Terminal A for **POST /devices/push-token → 201** (new token) or **200** (reused token).

If the development client opens to its launcher, leave Metro running and execute this from a third PowerShell window:

```powershell
adb -e reverse tcp:8081 tcp:8081
adb -e shell am start -a android.intent.action.VIEW -d 'exp+easeway-frontend://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A8081' com.easeway.demo
```

## 4. Demonstrate one manually triggered remote push

Press **Home** on the emulator to background Easeway; leave it running. Use the same confirmed demo account and one of its saved driving commutes. If you already have your demo token and commute ID, use **Authorize** at <http://127.0.0.1:8000/docs> and execute **POST /dev/commutes/{commute_id}/test-reminder** once.

Alternatively, the following command performs the same test in **Terminal C**. It prompts locally for the account, hides the password, lists only the account’s active commute IDs, and keeps the bearer token in memory. Entering an ID sends **one real reminder** to this account’s registered devices and uses a fresh Google estimate.

```powershell
cd C:\Users\xnati\rohan-dev\Easeway-demo3\easeway-backend
.\.venv\Scripts\python.exe -c "import getpass,httpx; from app.core.config import settings as s; email=input('Demo email: '); password=getpass.getpass('Demo password: '); auth=httpx.post(s.SUPABASE_URL.rstrip('/')+'/auth/v1/token',params={'grant_type':'password'},headers={'apikey':s.SUPABASE_PUBLISHABLE_KEY},json={'email':email,'password':password}); auth.raise_for_status(); api=httpx.Client(base_url='http://127.0.0.1:8000',headers={'Authorization':'Bearer '+auth.json()['access_token']},timeout=40); rows=api.get('/commutes',params={'is_active':'true'}); rows.raise_for_status(); print('Active commute IDs:',[row['id'] for row in rows.json()]); cid=int(input('Commute ID to send now: ')); result=api.post(f'/dev/commutes/{cid}/test-reminder'); print('HTTP',result.status_code); result.raise_for_status(); data=result.json(); print({k:data[k] for k in ('devices','sent','errors')})"
```

**Pass:** the emulator notification shade shows “Leave by …” for the selected commute. Show the actual notification. The response should normally report at least one device, `sent: true`, and no errors. A successful Expo ticket alone does not verify delivery. Label this first demonstration **manually triggered**.

## 5. Switch to automatic reminders

Leave the emulator and Metro running. In **Terminal A only**, press **Ctrl+C**. From the same backend directory:

```powershell
$env:ENABLE_DEV_ENDPOINTS = "false"
$env:REMINDERS_ENABLED = "true"
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

These flags are read at server startup. Run one scheduler against the demo database; coordinate with teammates if they are also running a backend.

1. On Easeway, save a **new active driving commute** for today's **Vancouver** weekday. Choose a short route (roughly 2–4 minutes), a 0–1 minute buffer, and an arrival about five minutes ahead. Using a new commute avoids a previous rehearsal's daily notification log.
2. If checking timing in Swagger, authorize and call **GET /commutes/{id}/estimate** once. Use its actual `leave_at`. At the scheduler tick, arrival must still be in the future, today, and within three hours. The allowed send window is **10 minutes before through 5 minutes after departure**. A long route with arrival five minutes away can already be outside that window.
3. Press **Home** and wait through the next one-minute scheduler check. **Pass:** the notification appears without making a test-reminder request. Pull down the shade and show it. Reopening the same commute does not generate another automatic alert for that date.

A fresh commute typically reports `source: google`. To demonstrate history-based personalization, use the **specific existing commute** with qualifying trips and verify its returned `source` is `ratio` or `model`.

## Does school Wi-Fi change anything?

**Keep the same addresses at school.** On this Android Studio emulator, `10.0.2.2` reaches the Windows host's loopback interface. Metro uses localhost through ADB reverse. Neither depends on your home Wi-Fi IP, and there is no need to turn off Windows Firewall.

**Internet access still matters.** Supabase handles sign-in and database access, Google provides Places and Routes, the backend sends through Expo, and the emulator receives through Firebase Cloud Messaging. Complete any campus captive portal, check internet access in the emulator, and run the manual push once on arrival. Campus filtering can allow the local app and even login while blocking database traffic or push delivery. If the same steps work on a permitted phone hotspot, use that connection for the demo; the local addresses stay the same. Keep a recording from a successful rehearsal.

## Rebuild only if needed

On a fresh checkout, set `FIREBASE_ANDROID_CONFIG` to the full path of the
`google-services.json` downloaded for `com.easeway.demo` from Firebase. The
build commands below copy it to the two ignored locations used by Expo and
Gradle. On this laptop you can keep using the local copies already in place.

Use this if the app was removed or you changed native dependencies or configuration. Android Studio should already have the emulator running. Stop Metro in Terminal B first. These settings reproduce the successful **local** debug build on this laptop. The Easeway SDK directory uses Ninja 1.12.1 to avoid the Windows Worklets path-length error; the build used Platform 37, Build Tools 37.0.0, NDK 27.1.12297006, CMake 3.22.1, and Android Studio's bundled Java.

```powershell
cd C:\Users\xnati\rohan-dev\Easeway-demo3\easeway-frontend
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Easeway\AndroidSdk"
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$env:JAVA_HOME = "$env:ProgramFiles\Android\Android Studio\jbr"
$env:Path = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:Path"
$env:EXPO_PUBLIC_API_URL = "http://10.0.2.2:8000"
adb devices -l
if ($env:FIREBASE_ANDROID_CONFIG) {
    Copy-Item -LiteralPath $env:FIREBASE_ANDROID_CONFIG -Destination .\google-services.json -ErrorAction Stop
    Copy-Item -LiteralPath .\google-services.json -Destination .\android\app\google-services.json -ErrorAction Stop
}
npx.cmd expo run:android --device emulator-5554 --no-bundler
```

Use the serial shown by ADB if it differs. This command builds and installs the client. Follow **step 3** to start Metro. Keep the existing frontend and backend env files, Firebase client configuration, installed packages, virtual environment, and SDK tools on the laptop. There is no EAS cloud build or credential upload in the restart procedure.

## Quick diagnosis at the fair

| Symptom | First check |
|---|---|
| App says it cannot reach Metro | In a spare terminal run `curl.exe --noproxy '*' http://127.0.0.1:8081/status`. Expect `packager-status:running`. Check `adb -e reverse --list` for port 8081 and use the launcher command in step 3. |
| App opens but commutes will not load | Open `http://10.0.2.2:8000/health` in the emulator browser. If it succeeds, check Terminal A for the authenticated commute request and test Supabase connectivity. |
| Test endpoint missing or returns 404 | Check whether the route appears in `/docs`. If missing, restart Terminal A in manual mode. If present, check the commute ID belongs to the signed-in test account. |
| Test endpoint returns 409 | No device is registered for this account. Check Android Settings → Apps → Easeway → Notifications, reopen the custom app, and watch for the registration POST. |
| Manual push works but automatic push does not | Check the automatic flags, saved weekday, future arrival, actual departure window, and whether that commute already received its reminder today. |
| Port 8000 or 8081 is busy | Check the existing server's terminal before starting another. For a fresh switch, stop your previous process with Ctrl+C in its own terminal. |

After the demo, press **Ctrl+C** in terminals A and B to stop the reminder worker and Metro, then close the emulator normally.

## Sprint 3 acceptance rehearsal (existing development client)

The remaining changes are JavaScript/TypeScript. Use steps 1–3 above after reboot; reload the development client if Metro was already running. Your earlier live test established sign-in, account-scoped commutes, permission, token registration (201), and receipt of both manual and automatic remote pushes. Check the following **new behavior** separately.

**Billing checkpoint:** opening commute details requests a fresh Google route. While focused, the detail screen can request again at roughly five-minute intervals near departure. Creating a route, triggering the test endpoint, and enabling the scheduler can also call Google. Use your approved demo account, budget and one scheduler. Browsing the home list and switching All/Today do not fetch individual estimates. Leave the live estimate for commute 19 until the billing decision.

| Test | Action | Expected evidence |
|---|---|---|
| Auth and recurring CRUD | With an authorized test account, register/confirm email as required, sign in, and create a short driving commute for today with a nonzero buffer. Edit its name, weekdays or buffer. Relaunch and switch accounts. Delete only a disposable commute after its tests. | Changes persist. Other users cannot see the commute. A referenced trip may legitimately prevent deletion. |
| Recommendation and home | Open details, note source, Google minutes, recommended minutes, arrival, buffer, departure and update time. Return to All, switch to Today. | Both screens agree for that occurrence. Departure equals arrival minus recommended duration minus buffer once. Unopened rows may say Preliminary. A passed departure with a future arrival stays relevant. Today's elapsed rows follow upcoming rows. |
| Foreground / warm / cold taps | With the developer endpoint enabled, send a reminder for an owned commute while viewing the home screen. Tap its banner. Repeat from Android Home using the notification shade. For cold launch, leave a delivered notification in the shade, remove Easeway from Recents, then tap. Keep Metro running; Android **Force stop** can suppress notifications. | Banner appears in foreground. Each tap opens that saved commute once and fetches its current recommendation. Back should not reveal another copy from the same tap. A signed-out session must authenticate first. A removed or inaccessible commute should show an error and offer Back. |
| Start / Finish | Within ten minutes before recommended departure and before arrival, tap Start. Note the displayed departure-time snapshot. Background and reopen Easeway, or restart it. Wait at least 60 seconds from Start and tap Finish once. | Start survives restart and Finish remains available even after scheduled arrival. Backend logs POST /commute-trips **201**; the app displays actual minutes and trip ID. Editing/deleting an open trip is blocked. Use that ID for an authorized persistence check. |
| Manual / missed finish | Use Log completed trip for actual times, e.g. ISO date/time with Vancouver's offset for that date. Try a duration under one minute, then valid actual times. If tracking already started, use Enter actual finish time. | Invalid timestamps do not post. Manual records have no invented historical ETA; correcting Finish keeps Start's original snapshot. A confirmed save shows ID and actual minutes. Label any simulated inputs in the presentation. |
| Failure / isolation | Temporarily stop the backend after a successful estimate; refocus during the same occurrence. Restore it and refocus. Start a test trip, sign out, and switch accounts. For a controlled submit failure, use a disposable test trip. | Last usable same-occurrence estimate remains labelled with its last successful time and an error. Recovery displays fresh values. Active records are isolated by account. Ambiguous submissions retain both timestamps and prevent blind resubmission. Check persistence before clearing or logging again. |
| Traffic refresh | With an approved API budget, keep an eligible driving commute focused inside its window for over five minutes. Compare successful update times and the home card. | A new timestamp demonstrates refresh even when traffic minutes stay equal. Show changed minutes only if observed. Returning after the arrival uses the next occurrence. The backend sends at most one reminder per commute/date and caches leave time for ten minutes. |

### Seeded personalization and persistence

For the authorized commute **19**, the read-only count found **45 completed, 45 qualifying for inference, and 45 eligible for training**. At inspection there was no local `models/travel_time.joblib` or `models/training_report.json`. With this checkout, healthy history reads, and no model artifact, expect **Commute history (ratio)** for commute 19. Record the actual returned source during rehearsal. Compare it to **Google ETA (no personalization)** on a fresh commute with fewer than ten qualifying trips. For the same arrival and buffer, each minute by which prediction exceeds the Google ETA moves departure one minute earlier. Equal displayed durations are possible after rounding. Neither value demonstrates improved accuracy on its own.

For a permitted persistence check in Supabase, use only the ID returned for your own demo trip. Compare its `commute_id`, `departure_time`, `arrival_time`, `api_eta_minutes`, `predicted_minutes`, `actual_minutes`, and completed status with what the app submitted. No new trip was created as part of the automated tests. There is no trip-history API.

**Optional offline training, only after approval:** coordinate with Tim, preserve any existing model and report, and from `easeway-backend` run `.\.venv\Scripts\python.exe -m scripts.train_model --commute-id 19`. The default minimum is 30 cleaned rows. The script evaluates on the newest 20%, saves a shared Random Forest only if its error beats the ratio, and can remove a previous model. Review `models/training_report.json` and restart the backend to clear the model loader's cache. Saving another completed trip does not retrain that model. Disclose simulated history if applicable.

### Four-minute working-software walkthrough

1. **0:00–0:50:** Sign in on the emulator. Show a saved recurring driving commute, Today filtering, required arrival and buffer. Have a short unsent occurrence ready for the automatic reminder.
2. **0:50–1:40:** Show its recommendation, Google ETA, source and last update. Start tracking near departure; press Home. Show the real automatic reminder and tap back into that commute.
3. **1:40–2:40:** After at least one minute, finish and show the returned trip ID and actual minutes. Show the manual entry option. Return home to show the cached recommendation.
4. **2:40–4:00:** With approved billing, open the seeded account's commute 19. Compare its actual source and durations with the fresh commute. Explain offline training and the single daily reminder. Use a labelled rehearsal recording for timing-dependent refresh or push behavior if needed.
