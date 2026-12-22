# Astro

A gamified, all-in-one productivity hub that runs in the browser. It combines tasks, habit streaks, a focus (Pomodoro) timer, mood tracking, and XP with leaderboards, and syncs everything through Firebase.

## Features
- **Tasks**: create, complete, and organise to-dos
- **Habits**: daily check-ins with streak tracking
- **Focus timer**: Pomodoro-style sessions
- **Mood tracking**: log how you feel over time
- **XP and leaderboards**: earn points for staying productive
- **Cloud sync**: Firebase Auth, Firestore, and Realtime Database

## Tech
Plain HTML/CSS/JavaScript, plus the Firebase JS SDK v12 (Auth, Firestore, Realtime Database, Analytics).

## Running locally
```bash
git clone https://github.com/aegisec71/Astro.git
cd Astro
npx serve .        # or any static file server
```
Then open `Astro.html`. To use your own backend, replace `firebaseConfig` in `Database_SDK.js` with your Firebase project's config.

> The Firebase web config is meant to be public. Access control comes from Firebase Security Rules, not from keeping the key secret.
