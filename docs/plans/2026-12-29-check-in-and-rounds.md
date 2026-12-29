# Check-in and Rounds Implementation Plan

> **For agentic workers:** Implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A member checks in at the venue, the operator starts the rounds, and the server records late arrivals and no-shows.

**Architecture:** Pure rules in `packages/domain` calculate the check-in window, the round, the table and the end from the time. The server stores only facts: arrivals, failed codes, the start and the number of rounds. The app and the operator page ask for the state every 5 seconds, and nothing depends on a timer in the server.

**Tech Stack:** TypeScript, Node 24 (`node:sqlite`, `node:test`), Next.js 16, Expo 58. New dependencies: `uqr` in `apps/web` (QR code as SVG, no dependencies of its own) and `expo-camera` in `apps/mobile`.

**Spec:** `docs/specs/2026-12-29-meetup-day-flow-design.md`

## Scope

This is the first of two pull requests for issue #4, so its body says `Refs #4` and does not close it.

| In this plan                                                      | In the next plan                                     |
| ----------------------------------------------------------------- | ---------------------------------------------------- |
| Check-in by QR code or 6 digits, attempt limit, member numbers    | Personal QR code, connection by code or number       |
| Operator list, venue screen, start of the rounds                  | Access to the profile while connected, wrong numbers |
| Round, table and the expected number of the partner               | The end of the old picks for the rotation programs   |
| Late and no-show records, no cancellation after check-in          | The meetup of a new member moves to `evening`        |
| The new sample meetup, and check-in of sample people at the start | Copy about picks                                     |

Until the next plan, the old picks stay for every program, so a rotation meetup always has a result.

## Decisions

The spec leaves these open, or this plan needs a value **(call)**:

- The QR code contains the text `hanbakwi:check-in:<scheduleId>:<code>`. It is not a link, so another camera app does nothing with it.
- A person takes part in round `r` when the check-in time is not later than the start of round `r`.
- A wrong code counts as an attempt also when it does not have 6 digits. A refused attempt during the block does not extend the block.
- The order of the checks is: paid order, confirmed state, time window, existing check-in, attempt limit, code. A member who is already checked in therefore never gets an error for a code.
- The web site tells a member to check in with the app. It has no check-in itself.
- An `evening` meetup shows no member number.

## Global Constraints

- Rules live in `packages/domain`, take the current time as an argument, and do no I/O.
- Text for users is Korean in the existing tone. Code, comments and documents are English.
- Raise `SCHEMA_VERSION` to 3. There are no migrations.
- Check-in opens 30 minutes before `startsAt`. Late is more than 5 minutes after `startsAt`, never after the operator's start.
- The code has 6 digits, changes every 30 seconds, and the server accepts the current and the previous one.
- 5 wrong codes in 5 minutes block that member for that schedule.
- A round lasts 10 minutes. The number of rounds is the larger number of paid applicants of the two genders at the start.
- The check-in secret never leaves the server. No screen at the venue shows a name.
- Without `ADMIN_PASSWORD`, every new operator route answers 404.
- Ask for the camera permission only when the member presses the scan button. Typing works without it.
- Read the guide in `apps/web/node_modules/next/dist/docs/` before writing Next.js code (`apps/web/AGENTS.md`).
- Before each commit, run `trunk fmt <changed files>` and `trunk check --no-fix <changed files>`.

## Review Focus

1. The request body arrives slowly and a limit passes in the meantime: the server uses the time after the body. (Task 2)
2. The operator clicks the start twice, or two operator windows click it: one start, one set of numbers. (Task 4)
3. Nobody opens the app for days after the end: the penalties still get the correct times, and only once. (Task 3)
4. The phone has a wrong clock, or the answer is slow: the countdown is not longer than the round. (Task 6)
5. The camera reads the code of another meetup, or a code that is not ours: the app says so and uses no attempt. (Task 6)

## Files

| File                                                                                                             | Responsibility                                              |
| ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `packages/domain/src/rounds.ts` (new)                                                                            | Window, end, rounds, table plan, QR text                    |
| `packages/domain/src/api.ts`, `index.ts`                                                                         | View types, client methods, export                          |
| `apps/web/src/server/db.ts`                                                                                      | Schema version 3                                            |
| `apps/web/src/server/check-in.ts` (new)                                                                          | Code, check-in, state of one member, arrival penalties      |
| `apps/web/src/server/venue.ts` (new)                                                                             | Operator list, venue state, start                           |
| `apps/web/src/server/router.ts`, `app/api/[...path]/route.ts`                                                    | Clock, routes                                               |
| `apps/web/src/server/service.ts`                                                                                 | End of a session, order view, refusal to cancel, settlement |
| `apps/web/src/server/seed.ts`                                                                                    | The new sample meetup                                       |
| `apps/web/src/app/admin/page.tsx`, `admin/venue/[scheduleId]/page.tsx` (new), `components/VenueScreen.tsx` (new) | Operator pages                                              |
| `apps/mobile/src/app/day/[scheduleId].tsx` (new), `components/CodeScanner.tsx` (new), `lib/usePoll.ts` (new)     | Check-in and rounds in the app                              |
| `apps/mobile/src/app/(tabs)/matching.tsx`, `_layout.tsx`, `app.json`                                             | Entry, title, camera text                                   |
| `packages/domain/test/rounds.test.ts`, `apps/web/test/check-in.test.ts` (new)                                    | Tests                                                       |
| `README.md`, `packages/domain/src/content.ts`, `apps/web/src/app/matching/page.tsx`                              | Copy                                                        |

---

### Task 1: Domain rules

**Interfaces, all in `rounds.ts`:**

- `ROUND_MS = 600_000`, `CHECK_IN_OPENS_MS = 1_800_000`, `CODE_MS = 30_000`
- `hasRounds(programId: ProgramId): boolean`, false only for `evening`
- `interface Running { startedAt: number | null; rounds: number | null }`
- `meetupEnd(m: { programId: ProgramId; startsAt: number; durationMinutes: number } & Running): number`
- `checkInOpen(startsAt: number, endsAt: number, now: number): boolean`, with the end excluded
- `roundAt(startedAt: number, rounds: number, now: number): { round: number; endsAt: number } | null`
- `firstRound(checkedInAt: number, startedAt: number): number`
- `tableOf(gender: Gender, number: number, round: number, rounds: number): number`
- `partnerNumber(gender: Gender, number: number, round: number, rounds: number): number`, the number of the other gender at the same table, whether or not that person exists
- `checkInText(scheduleId: string, code: string): string` and `parseCheckInText(text: string): { scheduleId: string; code: string } | null`

- [ ] **Step 1:** Write `rounds.test.ts` with these cases:
  - The window is closed 1 ms before it opens, open at 30 minutes before the start, and closed at the end.
  - `meetupEnd` for `evening`, for a rotation meetup that is not started, and for one that is started with 6 and with 12 rounds.
  - `roundAt` at the start, 1 ms before and exactly at 10 minutes, and at the end of the last round (null).
  - `firstRound` for a check-in before the start (1), exactly at the start (1), 1 ms after it (2), and exactly at the start of round 2 (2).
  - The table of the spec for 3 men and 2 women, as literal values.
  - For 6 and 6, 7 and 6, 6 and 7, and 12 and 12: each pair meets exactly once, and no table has two men in one round.
  - `parseCheckInText` returns null for another prefix, a code of 5 digits, and trailing text.
- [ ] **Step 2:** Run `pnpm --filter @hanbakwi/domain test`. Expected: FAIL, because the module does not exist.
- [ ] **Step 3:** Implement `rounds.ts` with the two formulas of the spec section "Tables and rests".
- [ ] **Step 4:** Run the command again. Expected: PASS.
- [ ] **Step 5:** Commit `feat(domain): add the check-in and round rules`.

### Task 2: Check-in on the server

**Interfaces:**

- `handle(request, db, clock: () => number, sendPush?)`. `route.ts` passes `Date.now`. `Context.now` is read after the body.
- Schema: `schedules` gets `check_in_secret TEXT NOT NULL DEFAULT (lower(hex(randomblob(32))))`, `started_at INTEGER`, `rounds INTEGER`, `arrivals_settled INTEGER NOT NULL DEFAULT 0`.
- Schema: `check_ins (schedule_id, user_id, gender, at, number)` with the primary key `(schedule_id, user_id)` and `UNIQUE (schedule_id, gender, number)`. `number` is null for `evening`.
- Schema: `check_in_failures (schedule_id, user_id, at)`.
- `checkInCode(secret: string, now: number): string`, an HMAC-SHA256 of the 30-second step, reduced to 6 digits with leading zeros.
- `checkIn(db: Db, user: User, scheduleId: string, code: string, now: number): DayView`
- `dayView(db: Db, user: User, scheduleId: string, now: number): DayView`
- `interface DayView { scheduleId; title; startsAt; endsAt; venue; hasRounds; phase: "early" | "checkIn" | "waiting" | "round" | "ended" | "notStarted"; checkedInAt: number | null; late: boolean; number: number | null; gender: Gender; round: { current: number; total: number; remainingMs: number; table: number; partner: number | null } | null; firstRound: number | null }`
- `partner` is null when that number was not given or that person does not take part yet. The member then rests.
- Routes: `GET /days/:id`, `POST /days/:id/check-in` with `{ code }`. Client: `day(id)`, `checkIn(id, code)`.
- Error codes: 404 `notFound` without a paid order, 409 `checkInClosed`, 400 `checkInCode`, 429 `tooManyAttempts`.

- [ ] **Step 1:** Write `check-in.test.ts`: current, previous, older and wrong codes; opening and closing times; a second check-in that keeps the first time and number; another schedule's code; no order; a cancelled order; numbers 1, 2 for each gender separately; no number for `evening`; the 5th wrong code is stored and the 6th attempt is refused also with the correct code; success again after 5 minutes; a body that arrives after the window closed; and no answer of any route contains the secret.
- [ ] **Step 2:** Run `pnpm --filter @hanbakwi/web test`. Expected: FAIL.
- [ ] **Step 3:** Implement. Check and store in one transaction. For a wrong code, commit the failure first and then throw.
- [ ] **Step 4:** Run the command again. Expected: PASS, with the existing tests adapted only to `clock`.
- [ ] **Step 5:** Commit `feat(web): let members check in with a changing code`.

### Task 3: Late, no-show and cancellation

**Interfaces:**

- `settleArrivals(db: Db, now: number): void`, called by `settle` before its early return.
- `matchSession` returns `meetupEnd(...)` as `endsAt`.

- [ ] **Step 1:** Add tests: an arrival at exactly 5 minutes has no record, and 1 ms later has `late` with the check-in time; a person without check-in gets `noShow` with the end time; ten later requests add nothing; a request three days later gives the same times; a rotation meetup that was never started writes nothing; an `evening` meetup without any check-in gives everybody a no-show; sample people and the ended meetup of a new member get nothing; after check-in, `POST /orders/:id/cancel` answers 409 `checkedIn`, and the order view has `cancel: null` and `cancelWarning: null`; the picks of a started meetup open at the calculated end.
- [ ] **Step 2:** Run the web tests. Expected: FAIL.
- [ ] **Step 3:** Implement. Set `arrivals_settled` in the same transaction as the records, also when nothing is written. `addDemoSession` creates its meetup with the mark already set.
- [ ] **Step 4:** Run the command again. Expected: PASS.
- [ ] **Step 5:** Commit `feat(web): record late arrivals and no-shows`.

### Task 4: Start of the rounds and sample data

**Interfaces:**

- `listVenues(db: Db, now: number): VenueItem[]`, confirmed meetups from 30 minutes before the start until their end
- `venueView(db: Db, scheduleId: string, now: number): VenueView`
- `startRounds(db: Db, scheduleId: string, now: number): VenueView`
- `interface VenueView { scheduleId; title; startsAt; endsAt; hasRounds; code: string; codeEndsInMs: number; present: PerGender<number>; paid: PerGender<number>; startedAt: number | null; canStart: boolean; plan: { rounds: number; endsAt: number } | null; round: { current: number; total: number; remainingMs: number } | null }`
- Routes: `GET /admin/venues/:id`, `POST /admin/venues/:id/start`. Client: `venue(id)`, `startRounds(id)`.
- Sample meetup `m19`: `classic`, title "성수 바로 시작 클래식", confirmed, starts 30 minutes after the data is created, 2 sample men, 2 sample women, no age limit.

- [ ] **Step 1:** Add tests: 401 without the operator session and 404 without the password for both routes; no start before `startsAt`, at `startsAt + duration`, for `evening`, or without a present person of each gender; a second start returns the first time; the number of rounds counts absent people; sample people are checked in at the start, get the next free numbers and take part in round 1; a late member gets the next number and joins the next round; with one real member of each gender, `m19` gives 3 rounds; the view contains no name; and the at-risk list still has only `m17` and `m18`.
- [ ] **Step 2:** Run the web tests. Expected: FAIL.
- [ ] **Step 3:** Implement. Present sample people count for the start condition before they are checked in.
- [ ] **Step 4:** Run the command again. Expected: PASS.
- [ ] **Step 5:** Commit `feat(web): let the operator start the rounds`.

### Task 5: Operator pages

- [ ] **Step 1:** Run `pnpm --filter @hanbakwi/web add uqr@0.1.3`.
- [ ] **Step 2:** Add the section "오늘의 모임" at the top of `/admin`, with a link to each venue screen and a text when there is none.
- [ ] **Step 3:** Add the venue page and `VenueScreen.tsx`: the QR code from `renderSVG(checkInText(...))`, the 6 digits, the seconds until the next code, and present and paid people of each gender. It asks for the state every 5 seconds and when the code ends. When a request fails, it hides the code after it expired and says that the connection is lost.
- [ ] **Step 4:** Add "첫 라운드 시작" with a `Sheet` that shows the people present, the rounds and the calculated end. After the start, show the round, the time left and the end. The QR code stays.
- [ ] **Step 5:** Commit `feat(web): add the venue screen for the operator`.

### Task 6: App

- [ ] **Step 1:** Run `pnpm --filter @hanbakwi/mobile exec expo install expo-camera`. Add its plugin to `app.json` with the Korean text "모임 장소의 체크인 QR 코드를 찍을 때 카메라를 사용해요." and without the microphone permission.
- [ ] **Step 2:** Add `usePoll(load, ms)`: it asks while the screen has focus and the app is active, keeps only the newest answer, and returns the data with `sentAt` from `performance.now()`. The countdown is `remainingMs - (performance.now() - sentAt)`, never below 0, and asks again at 0.
- [ ] **Step 3:** Add `day/[scheduleId].tsx` with one state for each `phase`: opening time, code field and scan button, waiting with the own number ("여성 3번"), the round with table, partner and time left, the rest with the next table, and the end. A late arrival says so.
- [ ] **Step 4:** Add `CodeScanner.tsx`. It asks for the permission when it opens, reads QR codes only, and uses `parseCheckInText`. For a refused permission or a broken camera, it says that the digits can be typed. It sends one request for each code that it reads.
- [ ] **Step 5:** In the "매칭" tab, add "체크인하기" or "모임 화면 열기" to a confirmed meetup from 30 minutes before the start until its end.
- [ ] **Step 6:** Commit `feat(mobile): add check-in and the round screen`.

### Task 7: Copy and checks

- [ ] **Step 1:** Change the README rows "No-show, late" and "Refund" (no cancellation after check-in), describe the venue page and `m19`, and say that an `evening` meetup without check-in gives a no-show to everybody who paid. Change the FAQ answer about late arrival in `content.ts`, and add the check-in sentence to the web matching page.
- [ ] **Step 2:** Run `pnpm typecheck`, `pnpm test`, `pnpm build`, the app bundle for iOS and Android, and `trunk check --all --no-fix`. Expected: all exit with 0.
- [ ] **Step 3:** With a new database, in the browser: sign up a man and a woman, apply to `m19`, check both in with typed digits, start the rounds as the operator, and compare the round, the tables and the time left on the three screens. Then check a wrong code and the refused cancellation.
- [ ] **Step 4:** Commit `docs: describe check-in and the venue screen`.

The camera needs a new development build and a physical phone. Issue #6 owns that check.
