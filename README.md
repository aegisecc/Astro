# Astro

A gamified, all-in-one productivity hub. It combines tasks (list and kanban), habit streaks, a focus (Pomodoro) timer, mood tracking, finance and budgets, side-hustle time tracking, a vision board, notes, voice recordings, and XP with achievements. It ships as an installable **web app (PWA)** and as an **Android app**. Data syncs between devices through Firebase.

## Features
- **Tasks**: quick add, priorities, categories, due dates, list or kanban view
- **Habits**: daily check-ins, streaks, 7-day consistency chart
- **Focus timer**: Pomodoro / Deep Work / Quick Win sessions that earn XP
- **Finance** (KWD): income and expenses, category budgets, savings goals, charts
- **Side hustles**: per-project timer, hourly rate, earnings
- **Notes and recordings**: autosaving notes, voice recordings with live transcript (where the browser supports speech recognition)
- **XP, levels and achievements**
- **Astro AI** (optional): chat, smart suggestions, and expand/summarise for notes, powered by Claude
- **Sync**: Firebase email/password accounts. State syncs live across devices and keeps working offline
- **Offline mode**: try it with no account. Data stays on the device only

## Stack
Vite + vanilla JS, Chart.js, Firebase JS SDK (Auth + Firestore with an offline cache), `@anthropic-ai/sdk`, vite-plugin-pwa (Workbox), Capacitor 9 for Android.

```
index.html           app shell and markup
src/app.js           UI and app logic
src/cloud.js         Firebase auth + Firestore sync (last write wins, live updates)
src/ai.js            Claude API client (the user supplies their own key)
src/native.js        Capacitor bridges (share/export, Android back button)
firestore.rules      security rules: each user can only touch users/{their uid}
android/             Capacitor Android project
scripts/             icons, smoke tests
```

## Run locally
```bash
npm install
npm run dev            # http://localhost:5173, uses the astro-sync Firebase project
```

### Against the local Firebase emulators (no cloud needed)
The emulators need **JDK 25+** on PATH (`JAVA_HOME`).
```bash
npm run emulators                                   # terminal 1: auth :9099, firestore :8085
npm run build:emu && npx vite preview --port 4173   # terminal 2
npm run smoke                                       # end-to-end test with two "devices" in Edge
```

## Build
```bash
npm run build                 # PWA in dist/
npm run android:debug         # android/app/build/outputs/apk/debug  (id dev.astro.app.debug)
npm run android:release       # signed APK with android/keystore/ (gitignored)
```
The release keystore lives at `android/keystore/` and is **not** in git. Keep a backup. Updates to an installed app must be signed with the same key.

To test the debug APK on a phone against the emulators, build the web app with `--mode emulator` first. The debug build only allows cleartext traffic to `127.0.0.1`. Then:
```bash
adb reverse tcp:9099 tcp:9099 && adb reverse tcp:8085 tcp:8085
adb forward tcp:9333 localabstract:webview_devtools_remote_$(adb shell pidof dev.astro.app.debug)
node scripts/phone-smoke.mjs
```

## Firebase setup (one time, in the console for `astro-sync`)
1. **Authentication → Sign-in method → Email/Password → Enable.**
2. **Firestore Database → Create database** (production mode), then publish the rules from `firestore.rules`. You can paste them into the Rules tab or run `npx firebase deploy --only firestore:rules`.
3. To host the PWA on Firebase: `npx firebase login`, then `npm run build && npx firebase deploy --only hosting`. It is served at `https://astro-sync.web.app`, which is already an authorised auth domain. For any other domain, add it under Authentication → Settings → Authorized domains.

The Firebase web config in `src/firebase-config.js` is meant to be public. Access control comes from the security rules and Auth, not from keeping the config secret. To use a different project, set `VITE_FIREBASE_*` in `.env.local`.

## Astro AI
Open **Settings** and paste a Claude API key from console.anthropic.com. The key is stored in that device's localStorage only. It is never synced, and the app sends it only to `api.anthropic.com`. Without a key, the dashboard shows built-in suggestions and the chat explains how to turn AI on. Model: `claude-opus-5-5` at low effort.
