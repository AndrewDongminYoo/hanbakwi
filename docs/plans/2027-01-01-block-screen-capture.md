# Block Screen Capture During a Meetup Implementation Plan

> **For agentic workers:** Implement this plan task-by-task; `/pr-loop <this file>` takes it from brief to PR. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** While a meetup of the member is in progress, a screenshot or a screen recording does not show the app.

**Architecture:** The server says in `GET /me` how long it is until the app must block captures. One component at the root of the app turns the protection of the system on at that time, and off when the server says that no meetup is in progress. No screen takes part in it.

**Tech Stack:** TypeScript, Expo 58. One new dependency in the app: `expo-screen-capture`.

**Spec:** this plan, and `docs/specs/2026-12-29-meetup-day-flow-design.md`, section about access to the profile

## Scope

One pull request. The whole app is protected from the time when the check-in opens, 30 minutes before the start, until the end of the meetup. This counts for a confirmed meetup that the member paid for, with or without rounds, also before the member checks in. No schema change.

A first version protected only the meetup screen and the list "진행 중". It turned the protection on and off with each change of the screen, and this left gaps during animations, back gestures and open sheets. One protection for the whole time has no such changes.

## What the system can do

- **Android:** the window gets `FLAG_SECURE`. The system refuses a screenshot, a recording shows black, and the overview of recent apps shows no content. A `Modal` of React Native copies the flag when it opens.
- **iOS:** the window moves into the layer of a secure text field, so a screenshot is empty. While the screen is recorded or mirrored, the app itself shows black.
- **Browser preview:** nothing is possible there, so the component does nothing.
- A photo with another device stays possible.

## Decisions

- **The protection never hides or delays content.** If the system refuses it, the app tries again every second and works as usual. The member needs the meetup screen for the table and the partner.
- **It starts without the network and ends with it.** The app starts it by its own timer. It ends only after an answer of the server, because the operator can start late and move the end. A phone without a network can therefore stay protected after the end, until it is connected again.
- **After a payment during the last 30 minutes, the protection starts with the next load of the member.** If the load directly after the payment fails, this is at most 35 seconds later, or as soon as the server answers again. Nothing needs protection before: the profile of a partner appears only after the check-in and a connection in a round, and both need the server.
- **During a meetup, the results of earlier meetups cannot be captured either.** They can after it.
- **The app does nothing with a screenshot that is allowed.** But on Android 14 and later the package always registers a callback, so the system tells the member that the app detected the screenshot. The package has no switch for this.
- **A sheet that is open when the protection starts or ends on Android keeps its state until it closes.** Before the check-in opens there is no profile to protect.
- **No new text on the screen.** Android tells the member itself. On iOS the picture is empty.
- **`android.permission.READ_MEDIA_IMAGES` is blocked in `app.json`.** The package adds it only to detect screenshots, and Google Play restricts it. `DETECT_SCREEN_CAPTURE` must stay, because the callback needs it.

## Global Constraints

- Rules live in `packages/domain` and do no I/O.
- Code, comments and documents are English.
- The package has native code. An app that was built before this change stops with an error when it loads the new JavaScript, so every phone needs a new development build.
- Before each commit, run `trunk fmt <changed files>` and `trunk check --no-fix <changed files>`.

## Review Focus

1. The operator starts late, so the end moves while the app is open: the protection stays on. (Tasks 1 and 2)
2. The app is open and idle, or the phone is offline, when the check-in opens: the protection starts. (Task 2)
3. The first try fails on iOS: a retry follows, and the app stays usable. (Task 2)
4. The member signs out during a meetup: the protection ends, also when a try is still running. (Task 2)
5. The meetup ends while any screen is open: captures work again within about 35 seconds. (Task 2)

---

### Task 1: The time on the server

**Interfaces:**

- `Me` gets `captureBlockInMs: number | null`: milliseconds until the app must block captures, 0 while a meetup is in progress, and null without one.
- `check-in.ts`: `captureBlockIn(db: Db, user: User, now: number): number | null`. It reads the confirmed schedules with a paid order of the member through `DAY_SQL`, drops those with `now >= meetupEnd(day)`, and returns the smallest `max(0, startsAt - CHECK_IN_OPENS_MS - now)`.

- [ ] **Step 1:** Write `apps/web/test/capture.test.ts` with `meetup()` from `test/meetup.ts`:
  - "the app blocks captures from the check-in until the end": null without an order. With one, the exact rest 1 ms before the check-in opens, 0 at that time and after a check-in, 0 at 1 ms before the end, and null at the end.
  - "a late start of the operator moves the end": after a late start, it is still 0 at the planned end, and null at the new one.
  - "only a confirmed and paid meetup counts": null for an open schedule and for a cancelled order.
  - "the next of two meetups counts": the rest until the earlier one, and after its end the rest until the later one.
  - "a meetup without rounds counts too", with an evening program.
- [ ] **Step 2:** Run `pnpm --filter @hanbakwi/web test`. Expected: the new tests fail. Implement, and run it again. Expected: PASS.
- [ ] **Step 3:** Commit `feat: tell the app when a meetup is in progress`.

### Task 2: The protection in the app

- [ ] **Step 1:** Run `pnpm exec expo install expo-screen-capture` in `apps/mobile`. Add `"blockedPermissions": ["android.permission.READ_MEDIA_IMAGES"]` to `android` in `app.json`.
- [ ] **Step 2:** Add `apps/mobile/src/components/CaptureBlock.tsx`, which renders nothing. `_layout.tsx` renders it next to `PushTap`, only when the platform is not `web`.
  - `on` is true when `captureBlockInMs` is 0, or when `elapsed()` since the app sent the request is at least that long. The session keeps this time as `askedAt`, so a slow answer does not start the protection too late or interrupt it. A timer checks this, and each return of the app checks it again, because the timers of a sleeping Android phone stand still. It becomes false only through a new answer about the member, or without a member.
  - While `on` is true, it calls `preventScreenCaptureAsync` with its own key. After an error, it writes `console.warn` and tries again after 1 second. When `on` ends or the component unmounts, it stops the timer, starts no further try, and calls `allowScreenCaptureAsync`. A try that fails after that must not start again.
  - While a member is signed in and the app is active, also when `on` is false, it calls `refresh(true)` when `askedAt` is 35 seconds old, but not before 2 seconds after an answer or a return of the app, and 5 seconds after each error. The age counts a sleep, also one between a request and its answer. An open tab loads the member at once at a return and every 30 seconds, and its answer starts the time of this loop again, so normally only one of them sends a request. The meetup screen and the orders do not load the member, so one failed load could else leave the app without protection.
- [ ] **Step 3:** Run `pnpm typecheck`. Expected: PASS. Commit `feat(mobile): block screen capture during a meetup`.

### Task 3: Documents

- [ ] **Step 1:** In the design, replace "A screenshot or a photo of the screen cannot be prevented." with the date and the new limit.
- [ ] **Step 2:** In `README.md`, add a short section before "Push notifications": what is blocked and when, the message of Android 14 about allowed screenshots, that the browser preview cannot block it, and that an older development build must be built again. In `apps/mobile`, first run `pnpm exec expo prebuild --no-clean`, because an existing native folder does not get the blocked permission, and then `pnpm exec expo run:android --device` or `pnpm exec expo run:ios --device`.
- [ ] **Step 3:** Add the names of the tools in this plan to `.cspell/custom-dictionary.txt`. Commit `docs: describe the blocked screen capture`.

### Task 4: Checks

- [ ] **Step 1:** Run `pnpm typecheck`, `pnpm test`, `pnpm build`, the app bundle for iOS and Android as in `.github/workflows/ci.yml`, and `trunk check --all --no-fix --ci`. Expected: all exit with 0.
- [ ] **Step 2:** Make a development build for one Android emulator, when no other heavy job runs. Take each picture with `adb exec-out screencap -p`:
  - Without a meetup, the home tab is visible.
  - After the check-in opens, every tab, the meetup screen and an open sheet are black.
  - After the end, the open screen is visible again within about 30 seconds.
  - Open the meetup screen, go offline, and return after the check-in opens. It is black without a visit to a tab.
  - `aapt2 dump permissions` of the build does not list `READ_MEDIA_IMAGES`.
- [ ] **Step 3:** A picture from `simctl` does not show whether iOS protects a screen, so this needs a physical iPhone: a screenshot and a recording during a round, also with an open sheet, and a screenshot after the end. Add this check to #6, and say in the pull request that it was not done. No step tests the retry, because the app has no test runner. The pull request says this too.
