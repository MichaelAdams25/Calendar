# Android version: to-do list

A to-do list for building the Calendar as an Android app **in a separate project**,
so nothing here can break the Windows version. Tick items off (`[x]`) as they get done.
iPhone is not planned; a short note on it is at the end.

The idea in one line: the page (`src/renderer/`) is plain web code that only talks
to the PC through `window.calendarApi`, so an Android app can wrap that same page
(for example with **Capacitor**) and provide its own `calendarApi`.

---

## 0. Ground rules (keep the desktop version safe)

- [ ] Build the Android app in its **own folder and its own Git repository**, not inside this one.
- [ ] Take the page code from here by copying `src/renderer/` (or, later, a shared package or Git submodule). Never edit the desktop files from the Android project.
- [ ] Changes that both versions need go into this project first, are tested on Windows, and are then copied over.
- [ ] Treat `window.calendarApi` (defined in `src/preload.js`) as the **contract** between the page and the device. Only add to it; never rename or remove a part the desktop uses.
- [ ] Keep new desktop-only features behind `calendarApi`, and have the page carry on without them when they're missing (`if (api) ...`), as it already does.

## 1. Set up the new project

- [ ] Pick the wrapper. **Capacitor** is the recommended choice: it uses web code like ours and has plugins for notifications, storage and sign-in.
- [ ] Create the project, add the Android platform, and get the unchanged page showing in the Android emulator.
- [ ] Write a `calendarApi` for Android (one JavaScript file loaded before the page's scripts) that provides each part listed in section 2.
- [ ] Choose the app id (for example `com.calendarproject.calendar`), name, icon (from `src/assets/icon.png`) and the lowest Android version to support.

## 2. Rewrite `calendarApi` for the phone

Every part the page uses today, and what it needs on Android:

| Part | What it does on Windows | Android plan |
|---|---|---|
| `loadData` / `saveData` | One JSON file in `%APPDATA%\Calendar`, saved safely with a `.bak` | [ ] Save the same JSON in the app's private storage (Capacitor Filesystem or Preferences); keep the "write a temp file, then replace" safety and a backup |
| `notify`, `onReminderOpen`, `onCreateTask` | Windows notifications, the tray menu | [ ] Local notifications (see section 3); no tray. "Create Task" can become an app shortcut (long-press the icon) |
| `onClockResync` | Re-checks after sleep or unlock | [ ] Fire it when the app comes back to the foreground |
| `weather.get` | Main process asks Open-Meteo, caches for an hour | [ ] Call Open-Meteo straight from the page or with native HTTP; keep the one-hour cache and the rounded coordinates |
| `art.list` / `art.openFolder` / `onChanged` | Pictures from the `artwork` folder | [ ] Ship the placeholder pictures with the app, plus "Choose pictures" from the phone's gallery (copied into app storage) |
| `google.*` | Sign-in, sync and sending to-dos (`src/google/`) | [ ] See section 4 |
| `suggestions.*` | Reads helper files from a folder | [ ] Leave out at first (the page already copes without it). Could later read from a shared or synced folder |
| `helpers.*`, `emailHelper.*` | Finds Claude Code / Codex on the PC; email check | [ ] **Desktop only.** Leave out; the page hides these when they're missing. Don't put email reading on the phone without a fresh review of the read-only safeguards |

## 3. Reminders and Focus mode (the biggest behaviour change)

On Windows, a page that is always running checks reminders every 30 seconds. Android
stops apps that aren't on screen, so reminders have to be **scheduled ahead of time**.

- [ ] Work out each reminder's fire time in advance (the code in `reminders.js` already calculates them) and schedule them as Android local notifications.
- [ ] Re-schedule whenever to-dos change, and after the phone restarts.
- [ ] Handle Android 12+ "exact alarm" permission and Android 13+ notification permission (ask politely, explain why).
- [ ] Snooze and "Open day" as notification actions.
- [ ] Combined notices: one grouped notification rather than many.
- [ ] Focus mode nudges every 5 minutes, the break reminder and the check-in: schedule them as a series of notifications, cancelled when "In Progress" or "Yes, it's done" is tapped. Keep the wording friendly (see `focusMode.js`); test with the person it's for.

## 4. Google Calendar on Android

- [ ] Create an **Android** OAuth client in the same Google Cloud project (it uses the app id and its signing key fingerprint; the desktop "Desktop app" client can't be reused).
- [ ] Sign in with a native Google sign-in plugin or the system browser (Custom Tabs) with PKCE, the same idea as `src/google/auth.js`.
- [ ] Store tokens with the Android Keystore (instead of Windows DPAPI).
- [ ] Reuse the sync and sending logic in `src/google/sync.js` and `push.js` (they use plain `fetch`), or move them into shared code.
- [ ] Decide whether the phone also sends to-dos to the "To-dos (Calendar app)" calendar, or only the PC does, so they don't both send the same changes.
- [ ] Google's consent screen must leave "Testing" mode (where sign-ins expire after 7 days) before other people use the app.

## 5. Keeping the PC and the phone in step (the largest piece of work)

Today each device keeps its own `calendar-data.json`. Using both means syncing it.

- [ ] Choose where the shared copy lives. Options to compare:
  - Google Drive's hidden app folder (the user already signs in with Google; no server to run)
  - A small server of our own (more work and cost; most control)
  - Google Calendar alone (it can't hold everything: categories, sub-tasks, focus progress)
- [ ] Give every change a time and a device, and merge to-do by to-do (not whole-file "last one wins"), so ticking on the phone and editing on the PC don't overwrite each other.
- [ ] Add the same sync to the Windows version (behind `calendarApi`, as an option that starts switched off).
- [ ] Decide which settings sync (categories, colours) and which stay per device (opacity, text size, banner).

## 6. Touch and small-screen layout

The page was designed for a mouse and a wide window. Things to change for a phone
(as CSS and code that only switch on for touch or narrow screens, so the desktop look stays the same):

- [ ] **Hover-only buttons** (edit, delete, sub-task +, week-tile +): make them always visible or reachable with a tap or long-press.
- [ ] **Double-click to rename** (4 places in `todos.js`): add a tap-friendly way, such as a rename option in the task window.
- [ ] **Day cards fanned out like playing cards**: on a phone, show one card at a time with swipe left and right (the mouse wheel and arrow keys don't exist).
- [ ] **Keyboard shortcuts** (N, T, E, arrows, Ctrl+Enter, Esc): add on-screen equivalents where needed; map Esc to the Back button.
- [ ] **`window.confirm` dialogs** (7 places): fine in a wrapper, but nicer as in-app dialogs.
- [ ] One-Page, Month and Year views: check them at phone width (they already have narrow-window layouts to start from).
- [ ] Text size 150% and large Android font settings; touch targets at least 48 px.
- [ ] Pop-out mini calendar and colour picker: make sure they fit on screen.

## 7. Phone-specific extras (nice to have)

- [ ] Home-screen widget with today's to-dos.
- [ ] Share to the app ("Create Task" from text shared by another app).
- [ ] Use the phone's location for sunrise, sunset and weather, as an option (with permission), next to the typed-in place.
- [ ] Dark/light following the phone's theme.

## 8. Releasing on Google Play

- [ ] App signing key (keep it backed up), and the Google Play developer account.
- [ ] Privacy policy and the Play "Data safety" form: location (only typed in or with permission; coordinates sent to Open-Meteo), Google Calendar access, nothing sold or shared.
- [ ] Google's OAuth verification for the calendar scopes, if the app is used beyond a small test group.
- [ ] Internal test track first, then wider.

## 9. Testing

- [ ] The pure code files can already be tested in Node without a browser: `holidays.js`, `sky.js`, `stars.js`, `places.js`. Keep them that way, and add more like them.
- [ ] Test reminders with the phone asleep, after a restart, and with battery saver on.
- [ ] Test sync with both devices editing the same to-do while offline.

---

## Already done in this project to make this easier

- The page only reaches the PC through `window.calendarApi` (context isolation on, no Node in the page).
- The page carries on when parts of `calendarApi` are missing (artwork, suggestions, AI helpers, weather).
- Holidays, the sun, moon and season maths, the constellations and the city list work offline with no dependencies.
- Weather and Google go through `calendarApi`, so the phone can supply its own versions.
- Data is one JSON file with a version number and one-time upgrades (`MIGRATIONS` in `store.js`), which a sync system can build on.

## iPhone (not planned, for reference)

Capacitor can also build for iPhone from the same code. It would need a Mac with
Xcode, an Apple developer account, an iOS OAuth client, and Apple's own
notification limits (at most 64 scheduled at a time). Everything in sections 2-6
applies in the same way.
