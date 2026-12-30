# Results After Everybody Left Implementation Plan

> **For agentic workers:** Implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 10 minutes after the operator confirmed that everybody left, each member sees whom they met, who chose whom and which impressions they received, and for 24 hours the contact of each mutual choice.

**Architecture:** The operator stores one time, `left_at`. The release is calculated from it, as every other time of the meetup day, so no timer opens the results. The day view gets the results, which are null before the release, and the contacts in them end after 24 hours. The settlement that runs before each request writes one neutral notification for each member.

**Tech Stack:** TypeScript, Node 24 (`node:sqlite`, `node:test`), Next.js 16, Expo 58. No new dependency.

**Spec:** `docs/specs/2026-12-29-meetup-day-flow-design.md`, sections "Release", "Rounds", "Operator page" and "Choice, impressions and note"

## Scope

One pull request. Its body says `Closes #9`.

| In this plan                                                   | Later                                                  |
| -------------------------------------------------------------- | ------------------------------------------------------ |
| Confirmation by the operator that everybody left               | Cupid (#8, #10)                                        |
| Who chose whom, for each conversation                          | A report about all received impressions (no issue yet) |
| Impressions of each person, and the contact of a mutual choice | The check on a physical phone (#11)                    |
| A notification in the app that the results are open            |                                                        |

`evening` does not change: a mutual pick still shows the contacts at once and without a time limit, as the design says.

## Decisions

Requested on 2026-12-30: the results open 10 minutes after everybody left, the operator confirms the exit, and without a confirmation they open 1 hour after the last round.
Also requested on 2026-12-30: each member sees all four relations (both chose, only the other, only the member, nobody), the impressions with their author, and the contact of a mutual choice for 24 hours after the release.
The details below are **(call)**:

- The release is `left_at + 10 minutes`, or `end + 60 minutes` without a confirmation. A confirmation can only make it earlier.
- The operator can confirm from the end of the last round until 50 minutes after it. A later one could not make the release earlier. It also could race with a request that already shows the results, because the two can run in different processes. It cannot be undone. A second confirmation returns the first one.
- Answers stop at the release, as before. A confirmation makes the deadline earlier, but nobody ever gets less than 10 minutes after it. The app says this before it happens.
- The confirmation raises the revision of the meetup, because everybody may see it.
- The end of the meetup does not change. Check-in, arrival penalties and the 30 days of a note still count from the last round.
- Results are on the day screen only. The "매칭" tab says that they are open and links to it.
- A member who paid but did not check in to a meetup with rounds has no answers and no results. Both clients tell them this, and offer no button to results.
- No answer looks the same as "여기까지 할게요". A member never learns that somebody did not answer.
- "만난 적 없는 분이에요" stays secret, as the design says. The other person sees it as no choice. The person who sent it does not have this conversation in the results, so the choice and the impressions of the other person are not released there.
- The results show the number, the birth-year band, the job group and the time of the connection, so that a member remembers who it was. They never show the introduction or the ideal type, which stay limited to the connection.
- The contact ends exactly 24 hours after the release: from that time the server returns no name and no phone number, and the app hides them also without a network. The relations, the impressions and the own notes stay.
- The form says before the send that the choice and the impressions are shown at the release. The old text said that nobody is told, and that is no longer true. Nobody has answered under the old text, because the schema change deletes old data.
- A choice counts only when both answers belong to the same connection, and that connection is not marked as wrong.
- Everybody who had a conversation gets the same notification, with or without a match. It has the time of the release. It is written by the first request after the release, because the server has no background job, and it is not a push.

### Change to the approved design

Task 5 changes these parts of the design, each with the date and as requested, not as **(call)**:

- `release = end of the rotation meetup + 10 minutes` becomes the rule above.
- "A person who was not chosen is not told so, before or after the release" now ends at the release. Only no answer and "만난 적 없는 분이에요" stay hidden.
- How impressions are shown was left to #8. They are shown with their author. #8 keeps the rules for Cupid.
- The contact has a limit of 24 hours.
- "Operator page", "App", "Data" and "Order of work" get the matching sentences.

## Global Constraints

- Rules live in `packages/domain`, take the current time as an argument, and do no I/O.
- Text for users is Korean in the existing tone. Code, comments and documents are English.
- Raise `SCHEMA_VERSION` to 6. There are no migrations.
- A change reads the time inside its transaction, after the body.
- Before the release, no answer of the server for a rotation meetup contains a name or a phone number of another member, a choice, or a hint that somebody answered. This includes the venue screen and the notifications.
- After the release, a member sees results only for the own conversations, and a contact only for a mutual choice and for less than 24 hours.
- Notes of the other person, and the fact that somebody answered "만난 적 없는 분이에요" or did not answer, are never returned.
- Before each commit, run `trunk fmt <changed files>` and `trunk check --no-fix <changed files>`.

## Review Focus

1. The operator forgets the confirmation: the results still open after 1 hour. (Tasks 1 and 2)
2. A member writes an answer when the operator confirms: the draft stays, and the new deadline is on the screen. (Task 4)
3. A member reads the form before the send: the text says what the other person will see. (Task 4)
4. A person says "만난 적 없는 분이에요" about somebody who chose them: neither of the two learns about the answer of the other. (Task 3)
5. The venue screen is closed after the last round: the operator finds the meetup again on `/admin` until the release. (Task 2)

## Files

| File                                                                                                                 | Responsibility                                   |
| -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `packages/domain/src/answers.ts`, `api.ts`, `content.ts`                                                             | Release rule, view types, client method, FAQ     |
| `apps/web/src/server/db.ts`, `check-in.ts`                                                                           | Schema version 6, new columns in `Day`, day view |
| `apps/web/src/server/venue.ts`, `router.ts`                                                                          | Confirmation, venue list and view, route         |
| `apps/web/src/server/answers.ts`                                                                                     | Deadline from the new release                    |
| `apps/web/src/server/results.ts` (new)                                                                               | Relations, impressions, contacts, notification   |
| `apps/web/src/server/service.ts`                                                                                     | Settlement, `MatchSession.result`                |
| `apps/web/src/components/VenueScreen.tsx`, `app/admin/page.tsx`                                                      | Button, confirmation, text                       |
| `apps/mobile/src/components/Results.tsx` (new), `Answers.tsx`                                                        | Contacts, text of the deadline                   |
| `apps/mobile/src/app/day/[scheduleId].tsx`, `(tabs)/matching.tsx`                                                    | Place of the results, way to them                |
| `apps/web/src/app/matching/page.tsx`                                                                                 | Text of the web site                             |
| `apps/web/test/results.test.ts` (new), `answers.test.ts`, `check-in.test.ts`, `packages/domain/test/answers.test.ts` | Tests                                            |

---

### Task 1: The release rule

**Interfaces, in `answers.ts` of the domain:**

- `RELEASE_MS = 10 * 60_000` stays, and `AUTO_RELEASE_MS = 60 * 60_000` is new.
- `releaseAt(endsAt: number, leftAt: number | null): number` replaces `releaseAt(endsAt)`: `leftAt + RELEASE_MS`, or `endsAt + AUTO_RELEASE_MS` for null.

**Schema, in `schedules`:** `left_at INTEGER`, and `results_announced INTEGER NOT NULL DEFAULT 0`. `Day` and `DAY_SQL` get `leftAt`.

`sendAnswer` and `answerState` use `releaseAt(meetupEnd(day), day.leftAt)`. `DayView.answers` gets `confirmed: boolean`, true when `leftAt` is not null.

- [ ] **Step 1:** Change the tests: `releaseAt(0, null)` is `3_600_000`, `releaseAt(0, 5)` is `600_005`, and `RELEASE` in `apps/web/test/answers.test.ts` becomes `END + AUTO_RELEASE_MS`. No assertion about the behavior around the release changes.
- [ ] **Step 2:** Run `pnpm test`. Expected: FAIL.
- [ ] **Step 3:** Implement, and run the command again. Expected: PASS.
- [ ] **Step 4:** Commit `feat(domain): open the results after everybody left`.

### Task 2: The operator confirms the exit

**Interfaces:**

- `confirmExit(db: Db, scheduleId: string, clock: () => number): VenueView` in `venue.ts`, in one transaction. It sets `left_at` and raises the revision of the meetup. When `left_at` exists, it returns the view and changes nothing, also after the release.
- It answers 409 `cannotConfirm` "마지막 라운드가 끝난 뒤 50분 안에만 퇴장을 확인할 수 있어요." when the rounds were never started, before the end, and from `endsAt + AUTO_RELEASE_MS - RELEASE_MS` on. A program without rounds gets the same answer.
- Route `POST /admin/venues/:id/exit`, for the operator only. Client: `confirmExit(scheduleId)` with `DAY_TIMEOUT`.
- `VenueView` gets `exit: { canConfirm: boolean; confirmed: boolean; released: boolean; releaseAt: number } | null`, only for started rounds from their end on. The server calculates `released`, because the clock of the computer at the venue can be wrong.
- `listVenues` keeps a meetup with started rounds until its release. The others leave at their end, as now. The query takes a row when `arrivals_settled = 0`, or when `started_at` is set and `results_announced = 0`.

**Venue screen**, below "모임이 끝났어요.":

- While `canConfirm`: "모두 나간 것을 확인하면 눌러 주세요. 누르지 않으면 {releaseAt}에 결과가 공개돼요." and the button "모두 퇴장했어요".
- The button opens a sheet "모두 퇴장했나요?" with "10분 뒤에 결과와 서로 고른 분의 연락처가 공개되고, 답변도 마감돼요. 되돌릴 수 없어요." and "퇴장 완료".
- When it is too late to confirm: "{releaseAt}에 결과가 공개돼요."
- After a confirmation: "퇴장을 확인했어요. {releaseAt}에 결과가 공개돼요." When `released` is true: "결과가 공개됐어요."
- It uses the same rule as `start` for an answer that is newer than a poll. Move that code to one function that both use.

`/admin` says "시작 30분 전부터 결과가 공개될 때까지 보여요."

- [ ] **Step 1:** In `apps/web/test/check-in.test.ts`, the test "the ready sample meetup can be tried at once" expects an empty venue list at `START + 90 * MINUTE`. The meetup ends at 60 minutes, so change it: still listed 1 ms before `START + 120 * MINUTE`, and not at it. Write tests in `apps/web/test/results.test.ts`:
  - 1 ms before the end the confirmation gives `cannotConfirm`, and at the end it works. 1 ms before 50 minutes after the end it works, and the release is 10 minutes later. At 50 minutes it gives `cannotConfirm`, and the release stays 60 minutes after the end.
  - A meetup that was never started, an `evening` meetup, and a request without the operator session are refused, and `left_at` and the revision of the meetup do not change. The settlement before the request can write its own records.
  - A second confirmation 5 minutes later returns the first `releaseAt`, and the revision does not change. It also returns it after the release.
  - After a confirmation, one person answers 1 ms before the release, and the other one, who has not answered, gets `answersClosed` at it. `exit.released` changes at the same time. At the release `answers` is null for both. `until`, `leftMs` and `confirmed` are compared directly before and after the confirmation, for both people.
  - `listVenues` has the meetup until 1 ms before the release, with and without a confirmation, and not at the release. An `evening` meetup leaves at its end.
  - Check-in stays closed after the end, and the arrival penalties and `notes.expires_at` do not change through a confirmation.
- [ ] **Step 2:** Run `pnpm --filter @hanbakwi/web test`. Expected: FAIL.
- [ ] **Step 3:** Implement, and run the command again. Expected: PASS.
- [ ] **Step 4:** Commit `feat(web): let the operator confirm that everybody left`.

### Task 3: Results on the server

**Interfaces, in `results.ts`:**

- `resultsOf(db: Db, user: User, day: Day, now: number): DayView["results"]`
- `CONTACT_MS = DAY` in `answers.ts` of the domain, and `type Relation = "both" | "me" | "none" | "them"`
- `relationOf(mine: Choice | null, theirs: Choice | null): Relation | null` in the same file. Only "yes" counts as chosen, and it is null when `mine` is `neverMet`.
- `DayView` gets `results`, null before the release, without a start, in a program without rounds, and for a member who did not check in:

  ```ts
  results: {
    contactsOpen: boolean;
    /** The release + 24 hours. */
    contactsUntil: number;
    people: Array<{
      birthBand: string;
      contact: { name: string; phone: string } | null;
      id: string;
      impressions: ImpressionId[];
      jobGroup: string;
      metAt: number;
      number: number;
      relation: Relation;
      round: number;
    }>;
  } | null;
  ```

- `people` has each connection of the member that is not marked as wrong and whose `relationOf` is not null, by round. `id` is the ID of the connection, `metAt` its start, and `impressions` those of the other person in the order of `IMPRESSIONS`. `contact` is null unless `relation` is `both` and `contactsOpen` is true.
- `announceResults(db: Db, now: number): void`, called by `settle`. As `settleArrivals`, it looks for due meetups first and writes in one transaction only when there is one. Due means started, `results_announced = 0`, and `now >= releaseAt(...)`. It marks the meetup, and calls `notify` once for each member with at least one connection that is not marked as wrong, with the time of the release and without a meetup ID.
- The text is "{title} 모임의 결과가 공개됐어요. 앱의 매칭에서 확인해 주세요."
- `MatchSession.result` gets the value `"open"`: a started rotation meetup from its release on. `later` stays for the time before it. `MatchSession` gets `checkedIn: boolean` for the member.

- [ ] **Step 1:** Write tests in `results.test.ts`:
  - In `packages/domain/test/answers.test.ts`, all combinations of `relationOf` with "yes", "no", `neverMet` and null.
  - Both chose "yes": 1 ms before the release `results` is null for both, and at the release each gets `both` with the contact. The same with a confirmation and without one.
  - The contact is there 1 ms before 24 hours after the release. At that time `contact` is null, `contactsOpen` is false, and the answer contains no name and no phone number. The relation and the impressions stay.
  - One "yes" and one "no": `me` for the first and `them` for the second, with the impressions of the other person for both, and no contact.
  - The complete day views of a person who chose "yes" are equal when the other one sent "no" without impressions, sent `neverMet`, or did not answer, apart from IDs.
  - A person who sent `neverMet` does not have the conversation in `people`, also when the other one chose "yes" and gave impressions.
  - One person ends the conversation early, both choose "yes", and the connection is marked as wrong in the same round: the conversation is in no result. In the next round the person who ended it connects the two again, and only the answers to that connection count.
  - A third member, a member without check-in, and the venue screen of the operator get no contact.
  - Before the release, `/days/day`, `/matches`, `/me`, `/orders` and the venue screen contain no name and no phone number of the partner, also when both answered. After the release only `/days/day` of the two people does, and only with a mutual choice.
  - No answer ever contains the note of the other person. The introduction and the ideal type are only in the profile of a connection that is running, and never in the results. The impressions are in no answer before the release, and after it only in the results of the person who received them.
  - The first request after the release writes one notification for each member with a conversation, with the time of the release. It is the same text with and without a match. A second request writes none. A member without a conversation, a member whose only connection was marked as wrong, a sample person, a meetup that was never started, and an `evening` meetup get none.
  - A tester alone in the ready meetup who chooses the samples number 1 and 2 gets `both` with a contact and one impression for number 1, and `me` for number 2.
  - `result` is `later` until 1 ms before the release and `open` at it. `checkedIn` is false for a member who paid and did not come.
- [ ] **Step 2:** Run the web tests. Expected: FAIL.
- [ ] **Step 3:** Implement, and run the command again. Expected: PASS.
- [ ] **Step 4:** Commit `feat(web): show the contacts of a mutual choice after the release`.

### Task 4: App

- [ ] **Step 1:** Add `Results.tsx` with one group for each relation, in this order, without empty groups: "서로 골랐어요" (`both`), "나를 고른 분" (`them`), "내가 고른 분" (`me`), "함께 이야기한 분" (`none`).
  - A row shows "여성 3번 · 90년대 초반 · 개발·데이터" and "저녁 7시 24분에 만났어요", from `formatTime(at: number): string`, which `time.ts` gets from the existing private `clock`. Pressing it opens the details, and it is closed at first, except in `both`.
  - The details show "상대가 남긴 첫인상" as text chips that cannot be pressed, or "남긴 첫인상이 없어요.", and "내 메모" when `day.notes` has one with the same ID.
  - A row in `both` with a contact shows the name and the phone number as selectable text, with "연락처는 {contactsUntil}까지 볼 수 있어요."
  - The app hides the contact when `contactsLeft(answer, now)` is 0, a pure function in `day-state.ts`: `contactsUntil - at` of the answer, minus `sinceSent`, never below 0. The screen uses it through `useLeft`, which also runs when the app becomes active. A test in `day-state.test.ts` covers an answer that is never replaced, a slow answer, and a phone that slept.
  - A row whose ID is in `day.sent` says "답을 보냈어요", because a member whose response was lost must still learn that the answer arrived.
  - With no contact time left and somebody in `both`, the top says "연락처를 볼 수 있는 24시간이 지났어요. 받은 첫인상은 계속 볼 수 있어요."
  - With an empty `people`: "보여 줄 대화가 없어요."
- [ ] **Step 2:** On the day screen in the phase `ended`, show `Results` when `day.results` is not null, in place of "결과는 준비 중이에요.". Before the release, show the time also to a member without a conversation, from `day.answers`: "운영자가 퇴장을 확인하면 10분 뒤에 결과를 볼 수 있어요. 확인이 없으면 {until}에 공개돼요.", or with `confirmed` "{until}에 결과를 볼 수 있어요." A program without rounds keeps its button, and a member who did not check in sees "참여한 대화가 없어서 결과가 없어요."
- [ ] **Step 3:** In `Answers`, replace the text of the deadline:
  - `confirmed: false`: "운영자가 퇴장을 확인하면 10분 뒤에 마감돼요. 확인이 없으면 {until}에 마감돼요. 답하지 않으면 선택하지 않은 것으로 처리돼요."
  - `confirmed: true`: "{until}에 마감돼요. 답하지 않으면 선택하지 않은 것으로 처리돼요."
  - In the confirmation before the send, replace the second sentence of "보낸 뒤에는 바꿀 수 없어요. 상대에게는 답했는지 알리지 않아요." with "결과가 공개되면 상대가 내 선택과 첫인상을 볼 수 있어요. 메모는 나만 볼 수 있어요." For "만난 적 없는 분이에요" it is "이렇게 답한 것은 상대에게 알리지 않아요."
  - Below the choices, the form says "결과가 공개되면 상대가 선택과 첫인상을 볼 수 있어요."
  - "보낸 답" after the release disappears when `results` is not null and nothing failed, because the results show the same conversations with the same mark. A conversation that was answered with "만난 적 없는 분이에요" stays there.
  - Show the text without its last sentence also in the open form, because the deadline can change while the member writes.
- [ ] **Step 4:** In the "매칭" tab: `later` after the end says "운영자가 퇴장을 확인하고 10분이 지나면 결과를 볼 수 있어요. 확인이 없으면 마지막 라운드가 끝나고 1시간 뒤에 공개돼요. 그때까지 답할 수 있어요." with "모임 화면 열기". `open` says "결과가 공개됐어요." with the button "결과 보기", which opens the day screen. Both appear in whichever tab the meetup is. While the tab has the focus and a `later` meetup of a checked-in member has started by its `startsAt`, it loads the matches again every 30 seconds, so that the button changes at the release. It stops when no such meetup is left. With `checkedIn: false`, both are replaced by "참여한 대화가 없어서 결과가 없어요." without a button.
- [ ] **Step 5:** Run `pnpm typecheck`. Expected: PASS. Commit `feat(mobile): show the results of a meetup with rounds`.

### Task 5: Copy and checks

- [ ] **Step 1:** Change the copy that this change makes wrong:
  - `content.ts`, FAQ "마음에 든 사람과는 어떻게 이어지나요?", second sentence: "다른 모임은 대화가 끝날 때마다 상대를 고르고, 운영자가 모두의 퇴장을 확인하고 10분이 지나면 누가 나를 골랐는지와 받은 첫인상을 볼 수 있어요. 확인이 없으면 마지막 라운드가 끝나고 1시간 뒤에 공개돼요. 서로 고른 분의 이름과 연락처는 24시간 동안 보여요."
  - `apps/web/src/app/matching/page.tsx`: `later` after the end "운영자가 퇴장을 확인하고 10분이 지나면 앱에서 결과를 볼 수 있어요. 확인이 없으면 마지막 라운드가 끝나고 1시간 뒤에 공개돼요.", the text of the app for `checkedIn: false`, `open` "결과가 공개됐어요. 앱에서 확인해 주세요.", and the sentence at the top of the tab, which names only the evening program
  - `README.md`: the rows "Answer", "Matching" and "Profile", the text about the venue screen, and the way to try the ready meetup
  - The design document, as "Change to the approved design" says
- [ ] **Step 2:** Run `pnpm typecheck`, `pnpm test`, `pnpm build`, the app bundle for iOS and Android as in `.github/workflows/ci.yml`, and `trunk check --all --no-fix --ci`. Expected: all exit with 0.
- [ ] **Step 3:** In browsers with a new database, two members and the operator:
  - Both members choose each other, and one of them also connects to a sample person who does not choose back.
  - After the last round, the venue screen offers the confirmation, and the members see the time 1 hour after the last round. Nobody confirms yet.
  - One conversation is still open. A member opens its form and types. The operator confirms. The draft stays, and the form shows the new deadline, 10 minutes after the confirmation.
  - Reload the venue screen from `/admin` before the release.
  - At the release, both see the other one under "서로 골랐어요" with the contact and the impressions, and the sample person is under "내가 고른 분" without a contact. Then each opens the "마이" tab, which loads the notifications again, and sees exactly one notification about the results, next to the older ones. Opening the tab again adds none.
- [ ] **Step 4:** Repeat the end without a confirmation, and confirm that the results open 1 hour after the last round. Move the times back by 24 hours, and confirm that the contact disappears and the rest stays.
- [ ] **Step 5:** Commit `docs: describe the release after everybody left`.
