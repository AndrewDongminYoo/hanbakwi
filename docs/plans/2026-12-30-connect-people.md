# Connect Two People Implementation Plan

> **For agentic workers:** Implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Two people at one table connect by QR code or number, see each other's profile until the round or the connection ends, and can undo a wrong number.

**Architecture:** A connection is one row with its round. Its end is calculated from the time, so no timer closes it. `GET /days/:id` returns the profile of the partner as part of the state, so each poll checks the access again. The server counts the changes of a meetup day, and the app never replaces a state with an older one. Pure functions in `packages/domain` decide which answer counts and when the profile is visible, so tests can cover them without a phone.

**Tech Stack:** TypeScript, Node 24 (`node:sqlite`, `node:test`), Next.js 16, Expo 58. `apps/mobile` gets `uqr`, which `apps/web` already uses. Nothing else is new.

**Spec:** `docs/specs/2026-12-29-meetup-day-flow-design.md`, sections "Programs", "Connection", "Wrong number", "Privacy limit" and "Offline phones"

## Scope

This is the second of two pull requests for issue #4, and its body says `Closes #4`.

| In this plan                                                    | Later                                                   |
| --------------------------------------------------------------- | ------------------------------------------------------- |
| Connection by personal QR code or number, early end, wrong mark | Topics, choice, impressions and notes (#5)              |
| Profile of the partner while connected                          | The answer "만난 적 없는 분이에요" after the round (#5) |
| The end of the old picks for `classic`, `restart` and `theme`   | Results and contacts for these programs (#9)            |
| The ended meetup of a new member moves to `evening`             | The check with two physical phones (#6)                 |

After this change, a rotation meetup has no result until #9. The app says so.
Picks that were already sent for a rotation meetup are not shown any more. The schema change deletes old data in any case.

## Decisions

The spec leaves these open, or this plan needs a value **(call)**:

- The personal QR code contains `hanbakwi:person:<value>`, with a random value of 32 hexadecimal characters for each check-in. Requests and answers carry the value alone.
- The partner's profile is part of the day view. `GET /profiles/:id` stays for the own card only, because the app never gets the user ID of a partner.
- A schedule has a `revision` that grows with each check-in, start, connection, end and wrong mark, in the same transaction.
- "대화 마치기" asks for a confirmation. "다른 분이에요" does not, because the profile must disappear at once.
- The three wrong typed numbers count for the person who typed them, no matter who marked the connection.
- The app hides the profile also when it is only inactive, so that the app switcher does not show it.
- The four sample people of the ready meetup get a profile. The other sample people get none.

### Change to the approved design

The design allows "다른 분이에요" only while two people are connected.
Then one mistake can cost another person the round: A types the number of B, notices it and presses "대화 마치기" instead.
B may never have seen the connection, but B's partner can no longer connect to B in this round, and B cannot undo it.

This plan therefore also allows the wrong mark after an early end, by either person, until the round ends.
The round screen offers it as "방금 연결은 다른 분이었어요".
The two people still cannot connect to each other again in this round, because otherwise the mark would reopen the profile of a person who ended the conversation.
In a later round, only the person who ended it can connect them again. The other one gets 409 `partnerFirst`.
Task 6 adds this to the section "Wrong number" of the design.

## Global Constraints

- Rules live in `packages/domain`, take the current time as an argument, and do no I/O.
- Text for users is Korean in the existing tone. Code, comments and documents are English.
- Raise `SCHEMA_VERSION` to 4. There are no migrations.
- A change reads the time inside its transaction, after the body.
- The database, not only the code, prevents a second valid connection of a pair in a meetup, and of a person in a round. A connection that is marked as wrong is not valid.
- No answer of a rotation meetup contains a name, a phone number, or a user ID of another person.
- The phone never stores the profile. It shows it for at most 10 seconds after the last request that succeeded was sent, and never after the end of the round. A timer for the exact moment hides it, not the clock that updates the countdown.
- Typing a number works without camera permission.
- Before each commit, run `trunk fmt <changed files>` and `trunk check --no-fix <changed files>`.

## Review Focus

1. Both people scan or type at the same moment: one connection, and both get it without an error. (Task 2)
2. The first answer is lost, the partner marks the connection as wrong, and the app repeats the request: the profile stays closed. (Task 2)
3. The answer to a connection arrives after a poll that already showed its end: the profile does not come back. (Tasks 1 and 5)
4. The round changes while a number is half typed, or while the confirmation is open: the number never goes to the new round. (Task 5)
5. A phone goes offline directly after the check-in: its QR code stays on the screen, and the other person can scan it. (Task 5)

## Files

| File                                                                                  | Responsibility                                            |
| ------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `packages/domain/src/day-state.ts` (new)                                              | Which answer counts, and when the profile is visible      |
| `packages/domain/src/connections.ts` (new)                                            | QR text, end of a connection                              |
| `packages/domain/src/api.ts`, `index.ts`, `rounds.ts`                                 | View types, client methods, parser                        |
| `apps/web/src/server/db.ts`, `seed.ts`                                                | Schema version 4, sample profiles, meetup of a new member |
| `apps/web/src/server/connections.ts` (new)                                            | Connect, end, mark as wrong, view of the connection       |
| `apps/web/src/server/check-in.ts`, `router.ts`                                        | Day view, routes                                          |
| `apps/web/src/server/service.ts`                                                      | The end of the old picks for rotation programs            |
| `apps/mobile/src/components/PersonQr.tsx` (new), `CodeScanner.tsx`                    | Own QR code, scanner for both kinds of code               |
| `apps/mobile/src/components/Partner.tsx` (new)                                        | Connect form and connected screen                         |
| `apps/mobile/src/app/day/[scheduleId].tsx`, `lib/usePoll.ts`, `(tabs)/matching.tsx`   | Round screen, freshness of the state, result text         |
| `packages/domain/test/connections.test.ts`, `apps/web/test/connections.test.ts` (new) | Tests                                                     |
| `README.md`, `content.ts`, `apps/web/src/app/page.tsx`, `matching/page.tsx`           | Copy                                                      |

---

### Task 1: Domain rules

**Interfaces, in `connections.ts`:**

- `personText(value: string): string` and `parsePersonText(text: string): string | null`
- `MAX_WRONG_NUMBERS = 3`
- `connectionEnd(c: { round: number; endedAt: number | null }, startedAt: number): number`, the earlier of the early end and the end of its round

**Interfaces, in `day-state.ts`:**

- `PROFILE_FRESH_MS = 10_000`
- `interface DayState { answer: { data: DayView; receivedAt: Moment; sentAt: Moment } | null; failedAt: Moment | null; closing: string | null; pausedAt: Moment | null }`
- `answered(state: DayState, answer): DayState` takes an answer when its `revision` is higher than the shown one, or when it is equal and its server time `at` is not earlier. Otherwise it returns the state unchanged. The order of the requests does not matter, because the server can handle them in another order. It clears `failedAt` when the failure was sent earlier, and `closing` when the answer has another connection or none.
- `failed(state: DayState, sentAt: Moment): DayState` keeps the newest failure by the time when the request was sent.
- `closingConnection(state: DayState, id: string): DayState`
- `paused(state: DayState, at: Moment): DayState`, called when the app stops being active and again when it becomes active
- `profileLeft(state: DayState, active: boolean, now: Moment): number`, the milliseconds until the profile must disappear, or 0. It is 0 when the app is not active, no connection exists, this connection is closing, a request failed that was sent after the shown one, or the shown one was sent before `pausedAt`. Otherwise it is the smaller of the time left in the round and the rest of the 10 seconds. Both count from `sentAt` with `elapsed`, at `now` or at `receivedAt`, whichever is later.

- [x] **Step 1:** Write `connections.test.ts`: `parsePersonText` returns null for a check-in text, a value of 31 characters and trailing text; the end is the early end, or exactly `startedAt + round * 10 minutes`.
- [x] **Step 2:** Write `day-state.test.ts` with whole sequences, because `apps/mobile` has no test runner:
  - A slow answer: 3 seconds are left in the answer, and it took 4 seconds. The profile is never visible.
  - The other person ends the connection: the next answer has no connection, and the profile is gone.
  - A failed request hides it, an older failure does not, and the next success shows it again.
  - 9,999 ms after the last successful request was sent it is visible, and at 10,000 ms it is not, also when only the wall clock moved.
  - The answer to `connect` arrives after an answer with a higher revision that has no connection: nothing changes.
  - A poll that was sent after a check-in, but answered before it, does not bring the check-in form back.
  - `closingConnection` hides it at once. A poll with the same connection keeps it hidden, and an answer with a new connection shows the new one.
  - An inactive app shows nothing. After it becomes active, the old answer and a late answer to a request from before the pause show nothing, and the first new answer shows the profile.
  - Two polls with the same revision arrive in the wrong order: the round does not go back.
- [x] **Step 3:** Run `pnpm --filter @hanbakwi/domain test`. Expected: FAIL.
- [x] **Step 4:** Implement, and run the command again. Expected: PASS.
- [x] **Step 5:** Commit `feat(domain): add the connection rules`.

### Task 2: Connections on the server

**Interfaces:**

- Schema: `check_ins.card TEXT NOT NULL UNIQUE DEFAULT (lower(hex(randomblob(16))))`
- Schema: `schedules.revision INTEGER NOT NULL DEFAULT 0`. `checkIn`, `startRounds` and each change below raise it, but a request that changes nothing does not.
- Schema: `check_ins` also gets `UNIQUE (schedule_id, user_id, gender)`, as the target of the foreign keys below.
- Schema: every column of `connections` is `NOT NULL`, except `ended_at` and `wrong_at`, because a foreign key and a unique index accept a null.
- Schema: `connections (id TEXT PRIMARY KEY, schedule_id, round INTEGER, man_id, man TEXT NOT NULL DEFAULT 'male' CHECK (man = 'male'), woman_id, woman TEXT NOT NULL DEFAULT 'female' CHECK (woman = 'female'), made_by, method CHECK (method IN ('number','scan')), at INTEGER, ended_at INTEGER, wrong_at INTEGER)`. The foreign keys `(schedule_id, man_id, man)` and `(schedule_id, woman_id, woman)` refer to `check_ins (schedule_id, user_id, gender)`, so the database refuses swapped people and people who did not check in.
- Schema: three unique indexes `WHERE wrong_at IS NULL`: `(schedule_id, man_id, woman_id)`, `(schedule_id, round, man_id)`, `(schedule_id, round, woman_id)`
- `interface ConnectInput { round: number; last: string | null; target: { card: string } | { number: number } }`
- `connect(db: Db, user: User, scheduleId: string, input: ConnectInput, clock: () => number): DayView`
- `endConnection(db: Db, user: User, scheduleId: string, connectionId: string, clock: () => number): DayView`
- `markWrong(...)` with the same parameters as `endConnection`
- The newest connection is the one with the highest `rowid`, because two rows can have the same time.
- `DayView` gets:
  - `revision: number` and `at: number`, the time of the server for this answer
  - `card: string | null`, the value of the own QR code, null before the check-in and in a program without rounds
  - `connect: { last: string | null; canType: boolean } | null`, null when the member cannot connect now: not in a round, connected, or had a valid connection in this round
  - `ended: { id: string; number: number } | null`, the valid connection of this round that ended early. It has no profile.
  - `connection: { id: string; byMe: boolean; method: "number" | "scan"; number: number; profile: ProfileCard } | null`, only for a connection that is not over
- Routes: `POST /days/:id/connections`, `POST /days/:id/connections/:connectionId/end` and `.../wrong`. Client: `connect`, `endConnection`, `markWrong`, each with the timeout of the other day requests.
- `GET /days/:id` reads the clock again after the settlement, directly before it decides about the profile.
- The new routes answer 404 without a paid order, before any other check.
- `endConnection` and `markWrong` answer 404 when the member is not part of the connection. The same action again returns 200 and changes nothing, also after the round. A wrong mark after an early end works until the round ends. Every other request for a connection that is over returns 409 `connectionOver` "이미 끝난 연결이에요."

`connect` checks in this order, in one transaction:

1. The member is checked in, the rounds run, and the member takes part in the current round. Otherwise 409 `notInRound`.
2. `input.round` is the current round. Otherwise 409 `roundChanged`.
3. The target is checked in to this meetup with a `paid` order, has the other gender, and is not the member. Otherwise 404 `personNotFound`.
4. The member and the target are already connected to each other: return the state. `last` is not checked.
5. `input.last` is the ID of the newest connection of the member in this round, wrong ones included, or both are null. Otherwise 409 `outdated`.
6. The target takes part in the current round. Otherwise 409 `personNotInRound`.
7. For a number: the member made fewer than 3 connections by number that were marked as wrong in this meetup. Otherwise 409 `typingBlocked`.
8. The member and the target had no connection in this round that ended early, also not one that was marked as wrong later. Otherwise 409 `connectionOver`.
9. The member had no valid connection in this round (409 `alreadyConnected`), the target had none (409 `personBusy`), and the pair had none in this meetup (409 `alreadyMet`).

Messages: `roundChanged` "라운드가 바뀌었어요. 새 라운드의 상대와 연결해 주세요.", `personNotFound` "그 번호나 코드를 찾을 수 없어요. 상대의 화면을 다시 확인해 주세요.", `personNotInRound` "상대가 아직 이번 라운드에 참여하지 않아요.", `personBusy` "상대가 이번 라운드에 이미 다른 분과 연결됐어요.", `alreadyMet` "이미 이야기한 분이에요.", `typingBlocked` "번호를 여러 번 잘못 입력해서, 이제 QR 코드로만 연결할 수 있어요.", `outdated` "연결 상태가 바뀌었어요. 화면을 확인하고 다시 시도해 주세요."

- [x] **Step 1:** Write `connections.test.ts` in `apps/web/test` with one test for each group:
  - By number and by code: both people get the connection, the profile of the other, `byMe` and the method.
  - The second person repeats it at once: 200 with the same ID, also with an old `last`.
  - The same gender, the own code, an unknown number, a code of another meetup, a person without check-in, and a late person, and a person whose order is no longer paid.
  - A person who is connected, a person whose connection ended early, and a pair that met in an earlier round after a wrong table.
  - The previous round is refused and leaves both free. A round of the future is refused.
  - Early end: the profile disappears for both, and neither can connect again in this round. Both can in the next one.
  - Wrong mark: the profile disappears for both, a new request that names the wrong connection works, also to the same person. A repeated request that names the connection before it, or null, is refused, also when the first request only returned a connection of the other person.
  - After an early end, either person can mark it as wrong in the same round. Both are free then, and a third person can connect to them. After the round it returns 409.
  - The same end or mark twice returns 200, also when the round changed in between. An end after a wrong mark returns 409.
  - A wrong mark and a new connection in the same millisecond: `last` is the new one.
  - A late end or wrong mark of round 1 does not change the connection of round 2. A person outside the connection gets 404.
  - Three wrong typed numbers block typing, but not a scan and not a connection that the other person makes.
  - The profile is in the answer 1 ms before the end of the round and not at the end.
  - A body that arrives after the end of the round is refused. A `GET` whose settlement ends after the round has no profile.
  - Each change raises `revision` once, and a repeated request does not.
  - The three unique indexes refuse direct inserts, and accept them when the first row is marked as wrong. The database refuses a man as `woman_id`, a person without check-in, and a null.
  - While connected, no answer contains the name, the phone number or the user ID of the partner.
- [x] **Step 2:** Run `pnpm --filter @hanbakwi/web test`. Expected: FAIL.
- [x] **Step 3:** Implement. Choose `man_id` and `woman_id` by gender. Read the partner's profile with `loadProfile` and `toProfileCard`.
- [x] **Step 4:** Run the command again. Expected: PASS.
- [x] **Step 5:** Commit `feat(web): connect two people for one round`.

### Task 3: Sample data

- [x] **Step 1:** Change the tests first: the meetup of a new member is `m07` (`evening`), has just ended and gives no penalty; the test "each recipient condition" in `admin.test.ts` starts it at `START - 2.5 * HOUR`; the four sample people of the ready meetup have a profile that passes `profileError`; one tester connects to sample number 2 by typing.
- [x] **Step 2:** Run the web tests. Expected: FAIL.
- [x] **Step 3:** Implement. The demo meetup starts 3.5 hours before now, because `evening` lasts 150 minutes and it must have ended an hour ago.
- [x] **Step 4:** Run the command again. Expected: PASS.
- [x] **Step 5:** Commit `feat(web): move the meetup of a new member to the evening program`.

### Task 4: The end of the old picks for rotation programs

- `MatchSession` gets `result: "later" | "none" | "picks"`: `picks` for `evening`, `none` for a rotation meetup that ended without a start, and `later` for every other rotation meetup.
- For a rotation meetup, `people` is always empty, `submitted` is false, and `phase` does not change. `POST /matches/:id/picks` answers 409 `noPicks` "이 모임은 대화가 끝날 때 상대를 골라요.", writes nothing and notifies nobody.
- The order by member number and the filter for absent people in `matchSession` have no use any more. Remove them, and their tests.

- [x] **Step 1:** Write tests: the three values of `result`; a rotation meetup after its end gives no people and refuses picks; picks that are inserted directly for both sides show no contact and no notification; `evening` keeps the 24 hours, the limit of 3 and the contacts for a mutual pick, without a check-in as a condition.
- [x] **Step 2:** Run the web tests. Expected: FAIL.
- [x] **Step 3:** Implement, and run the command again. Expected: PASS.
- [x] **Step 4:** Commit `feat(web): end the old picks for meetups with rounds`.

### Task 5: App

- [x] **Step 1:** Run `pnpm --filter @hanbakwi/mobile add uqr@0.1.3`. Add `PersonQr.tsx`: `encode()` gives the modules, and each row draws one `View` for each run of dark modules. It has a white border of 4 modules, in every color scheme, and the label "내 QR 코드".
- [x] **Step 2:** Show the own number and `PersonQr` in one box above everything else, in every phase from the check-in to the end of the meetup. The box does not depend on the round or on the network.
- [x] **Step 3:** Change `CodeScanner` to take `read: (text: string) => string | null`, which returns a problem text or null when it accepted the code, and the two texts for the hint and for a missing camera. Keep one request for each code. For a person, the hint is "상대의 화면에 있는 QR 코드를 비춰 주세요.", and the text for a missing camera names the number only when the member can type.
- [x] **Step 4:** Replace the state of `usePoll` with `DayState` and its functions. Every answer, also the one to a change, goes through `answered`. After a refused or failed change, the app asks for the state at once. A timer with `profileLeft` hides the profile at the exact moment.
- [x] **Step 5:** Add the connect form to the round screen: "상대 QR 코드 찍기" and a number field.
  - The form keeps `round` and `last` from the moment of the scan or of the first digit. When one of them changes, it clears the field and closes the confirmation.
  - A number other than `round.partner` opens "표에 있는 번호는 N번이에요. 그래도 M번과 연결할까요?". Without a partner in the plan, the text is "이번 라운드는 쉬는 차례예요. M번과 연결할까요?".
  - After a network failure, the app first asks for the state. When there is still no connection, "다시 시도하기" sends the same request with the same `round` and `last`. The app never repeats a request that the server refused.
  - With `canType: false`, the field disappears and the text says that a scan still works.
  - When `connect` and `connection` are null in a round, the screen says "이번 라운드의 대화는 끝났어요." and offers "방금 연결은 다른 분이었어요" for `ended`.
- [x] **Step 6:** Add the connected screen: `ProfileCard`, the number of the partner, how the connection was made, the time left, "대화 마치기" with a confirmation, and "다른 분이에요". Both hide the profile before the request is sent. When the request fails, the profile stays hidden and the same action can be sent again. When `profileLeft` is 0 for another reason, the screen shows "연결을 확인하고 있어요." in place of the profile.
- [x] **Step 7:** At the end of a rotation meetup, show "결과는 준비 중이에요." and no button to the picks. In the "매칭" tab, a past meetup shows the same text for `later`, and "모임이 시작되지 않아서 결과가 없어요." for `none`.
- [x] **Step 8:** Run `pnpm typecheck` and commit `feat(mobile): connect to a person and show the profile`.

### Task 6: Copy and checks

- [x] **Step 1:** Change the copy that this change makes wrong:
  - `content.ts`, FAQ "마음에 든 사람과는 어떻게 이어지나요?": "저녁 식탁 모임은 끝나고 24시간 안에 최대 3명을 고르고, 서로 고르면 이름과 연락처가 공개돼요. 다른 모임은 대화가 끝날 때 고르는 방식으로 준비하고 있어요."
  - `apps/web/src/app/page.tsx`, third step: "앱으로 체크인하고 상대와 연결하면, 이야기하는 동안 서로의 프로필을 볼 수 있어요."
  - `apps/web/src/app/matching/page.tsx`: the texts for `later` and `none`
  - `README.md`: the rows "Matching" and "Profile", the paragraph below the table, the sentence about the meetup of a new member, and how to connect in the ready meetup
  - The design document, section "Wrong number": the wrong mark after an early end, with the date of the change
- [x] **Step 2:** Run `pnpm typecheck`, `pnpm test`, `pnpm build`, the app bundle for iOS and Android, and `trunk check --all --no-fix`. Expected: all exit with 0.
- [x] **Step 3:** In browsers with a new database, two members check in and the operator starts. Then: connect by number, compare both profiles, mark it as wrong, connect again, end it, and confirm that a new connection is refused. In the next round, connect, cut the network of one phone, and confirm that its profile disappears within 10 seconds and returns. Let the round end and confirm that both profiles disappear. Decode the personal QR code from a screenshot, also on a phone that lost the network directly after the check-in.
- [x] **Step 4:** With one new member and camera permission refused, complete the ready meetup alone: type the check-in code, connect to the two sample people by number in two of the three rounds, see the rest in the other one, and reach the end.
- [x] **Step 5:** Commit `docs: describe connections and the end of the old picks`.

A scan between two phones needs two physical phones. Issue #6 owns that check.
