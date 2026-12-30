# Topics, Answers and Private Notes Implementation Plan

> **For agentic workers:** Implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Two connected people see conversation topics, and after the conversation each of them sends one choice, up to 3 first impressions and a private note.

**Architecture:** An answer is one row for each connection and author, and a note is a separate row with its own end time. The day view gives a member the own conversations and the own notes, and nothing about the answer of the other person. Each member gets an own revision that is added to the revision of the meetup, so that an answer is not visible to anybody else as a change.

**Tech Stack:** TypeScript, Node 24 (`node:sqlite`, `node:test`), Next.js 16, Expo 58. No new dependency.

**Spec:** `docs/specs/2026-12-29-meetup-day-flow-design.md`, sections "Wrong number", "Offline phones", "Choice, impressions and note", "Release" and "Sample data"

## Scope

One pull request. Its body says `Closes #5`.

| In this plan                                           | Later                                                       |
| ------------------------------------------------------ | ----------------------------------------------------------- |
| Topics while connected                                 | Contacts for a mutual choice, 10 minutes after the end (#9) |
| Choice, impressions, note, and "만난 적 없는 분이에요" | How impressions are shown, and Cupid (#8)                   |
| Deletion of a note by its author, and after 30 days    | The check with two physical phones (#6)                     |
| Answers of the sample people                           |                                                             |

After this change a rotation meetup still has no result. The app says so.

## Decisions

The spec leaves these open, or this plan needs a value **(call)**:

- There are 12 topics. Both people see the same 3, chosen by the round, so the topics repeat after 4 rounds. They contain nothing about the partner, so they stay when the profile is hidden.
- A second answer for the same connection is always refused with 409 `alreadyAnswered`, also when it is identical. The app does not need more: after a failed request it asks for the state, and the state says whether the answer arrived.
- The day view says only _that_ the member answered, not what. The own note is in the list of notes.
- "만난 적 없는 분이에요" is one of the three choices. It has no impressions and no note.
- The form always offers "만난 적 없는 분이에요", also during the round after an early end. It closes only the own form and tells nobody. "방금 연결은 다른 분이었어요" is another action: it frees both people for this round.
- A draft lives in the memory of the open screen. It survives a new round, but not a restart of the app, because a private note must not be stored on the phone.
- When the result of a send is unknown, the form stays locked to what was sent, and the only action is to send the same again. Otherwise a member could change the draft, and the screen would say "답을 보냈어요" about the first version.
- The day screen itself shows no choice, impression, draft or note, because the member shows it to the next partner, who scans the QR code on it. The form and the notes open in a `Sheet` when the member presses a button, and never by themselves.
- The answer of a sample person is written when the connection is made. No timer exists that could write it later, and nothing returns it before #9.

### The revision must not reveal an answer

`DayView.revision` is the counter of the whole meetup, and every member receives it.
The spec says that the server does not tell whether the other person answered.
With two people in a meetup, a higher counter after the end would tell exactly that.

Therefore `check_ins` gets an own `revision`. An answer and the deletion of a note raise only that one, in the same transaction.
The view returns `schedules.revision + check_ins.revision` of the member who asks.
Both only grow, so `answered()` in `day-state.ts` works without a change.

### Change to the approved design

The design says that a connection marked as wrong shows no form.
Since 2026-12-30 a mark is also possible after an early end, until the round ends, so an answer can already exist.
The design does not say what happens to it. This plan uses this rule:

> A wrong mark cancels the conversation for both.
> Open forms disappear, and nobody can answer for this connection any more.
> An answer that was already sent stays in the database but never counts: it gives no mutual choice, and its impressions are never released.
> The note stays with its author, who can still read and delete it.

Reasons:

- The mark says "I did not meet this person", as "만난 적 없는 분이에요" does after the round. That answer already prevents a mutual choice and the release of the impressions. The mark therefore takes no result from the other person that they could still get.
- To refuse the mark after an answer would tell the marking person that the other one answered, and a mistyped number could again cost a person the round.
- To delete the answer is not necessary, and to delete the note would let one person delete the private text of another.

One effect remains: a person who has not answered yet cannot write a note about this conversation after the mark.

Task 5 adds this rule to the section "Wrong number" of the design.

## Global Constraints

- Rules live in `packages/domain`, take the current time as an argument, and do no I/O.
- Text for users is Korean in the existing tone. Code, comments and documents are English.
- Raise `SCHEMA_VERSION` to 5. There are no migrations.
- A change reads the time inside its transaction, after the body.
- At most 3 impressions for one person. A note has up to 200 characters, counted in code points after trimming.
- A note expires 30 days after the end of the meetup. From that time no request returns it, and the next request deletes it.
- Release = end of the rotation meetup + 10 minutes. From that exact time the server refuses answers.
- No answer of the server to anybody contains the choice, the impressions or the note of another person, or tells that they exist. This includes the operator page, the revision and the notifications.
- Before each commit, run `trunk fmt <changed files>` and `trunk check --no-fix <changed files>`.

## Review Focus

1. The other person answers: the view of the member is identical before and after it, also the revision. (Task 2)
2. The answer arrives, but its response is lost: the member sees that it was sent, and a retry creates no second answer and no second note. (Tasks 2 and 4)
3. A poll that was answered before the answer was saved arrives later: the form does not come back. (Task 2)
4. The next round starts while a note is half typed: the text stays, and the form tells the new table. (Task 4)
5. A person marks the connection as wrong after the other one answered: the mark works and gives no hint, and the note stays with its author only. (Task 2)

## Files

| File                                                                           | Responsibility                                              |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| `packages/domain/src/answers.ts` (new)                                         | Impressions, limits, check of an answer, release time       |
| `packages/domain/src/content.ts`, `profile.ts`, `api.ts`, `index.ts`           | Topics, shared text cleaning, view types and client methods |
| `apps/web/src/server/db.ts`                                                    | Schema version 5                                            |
| `apps/web/src/server/answers.ts` (new)                                         | Send an answer, own conversations, own notes, deletion      |
| `apps/web/src/server/connections.ts`, `check-in.ts`, `service.ts`, `router.ts` | Sample answers, day view, settlement, routes                |
| `apps/mobile/src/components/Answers.tsx` (new)                                 | List of conversations, form, own notes                      |
| `apps/mobile/src/components/Partner.tsx`, `app/day/[scheduleId].tsx`           | Topics, place of the list on the day screen                 |
| `apps/mobile/src/app/(tabs)/matching.tsx`                                      | Way back to the day screen after the end                    |
| `packages/domain/test/answers.test.ts`, `apps/web/test/answers.test.ts` (new)  | Tests                                                       |
| `README.md`, `content.ts`, the design document                                 | Copy                                                        |

---

### Task 1: Domain rules

**Interfaces, in `answers.ts`:**

- `IMPRESSIONS`, a constant list of `{ id, text }` in this order:

  | ID            | Text                   |
  | ------------- | ---------------------- |
  | `comfortable` | 대화가 편했어요        |
  | `listener`    | 이야기를 잘 들어줬어요 |
  | `humor`       | 유머가 있었어요        |
  | `considerate` | 배려가 느껴졌어요      |
  | `taste`       | 취향이 잘 맞았어요     |
  | `bright`      | 밝고 활기찼어요        |

- `type ImpressionId`, `MAX_IMPRESSIONS = 3`, `NOTE_LIMIT = 200`, `NOTE_KEEP_MS = 30 * DAY`, `RELEASE_MS = 10 * 60_000`
- `type Choice = "neverMet" | "no" | "yes"`
- `interface AnswerInput { choice: Choice; impressions: ImpressionId[]; note: string }`
- `releaseAt(endsAt: number): number`
- `answerError(input: { choice: string; impressions: readonly string[]; note: string }): string | null`

`answerError` returns, in this order:

1. An unknown choice, an unknown or repeated impression, or a `neverMet` with an impression or a note that is not empty: "답을 다시 확인해 주세요."
2. More than 3 impressions: "첫인상은 3개까지 고를 수 있어요."
3. A note over the limit: "메모는 200자까지 쓸 수 있어요."

**Other interfaces:**

- `profile.ts`: rename the private `clean` to `cleanText` and export it. A note uses it too.
- `content.ts`: `TOPICS`, and `topicsFor(round: number): readonly string[]`, which returns the 3 entries from `((round - 1) * 3) % 12`.

The topics, in this order:

1. 요즘 쉬는 날에는 주로 뭘 하세요?
2. 다시 가고 싶은 여행지가 있어요?
3. 최근에 크게 웃었던 일은 뭐예요?
4. 자주 가는 동네나 단골 가게가 있어요?
5. 요즘 자주 듣는 노래는 뭐예요?
6. 새로 배워 보고 싶은 게 있어요?
7. 하루 중에 가장 좋아하는 시간은 언제예요?
8. 추천하고 싶은 영화나 드라마가 있어요?
9. 갑자기 일주일을 쉬게 되면 뭘 하고 싶으세요?
10. 가장 좋아하는 음식은 뭐예요?
11. 친구들은 본인을 어떤 사람이라고 말해요?
12. 스트레스를 받으면 어떻게 푸세요?

- [ ] **Step 1:** Write `packages/domain/test/answers.test.ts`:
  - 3 impressions pass, 4 give the second message, and an unknown or a repeated one gives the first message.
  - A note of 200 emoji passes, 201 characters fail, and 200 characters with spaces around them pass.
  - `neverMet` passes alone, and fails with an impression or a note. `no` passes with both.
  - `releaseAt(0)` is `600_000`.
  - `topicsFor(1)` to `topicsFor(4)` give all 12 topics once, and `topicsFor(5)` equals `topicsFor(1)`.
- [ ] **Step 2:** Run `pnpm --filter @hanbakwi/domain test`. Expected: FAIL.
- [ ] **Step 3:** Implement, and run the command again. Expected: PASS.
- [ ] **Step 4:** Commit `feat(domain): add the rules for answers and topics`.

### Task 2: Answers and notes on the server

**Schema:**

```sql
-- in check_ins
revision INTEGER NOT NULL DEFAULT 0
CREATE TABLE answers (
  connection_id TEXT NOT NULL REFERENCES connections(id), author_id TEXT NOT NULL REFERENCES users(id),
  choice TEXT NOT NULL CHECK (choice IN ('neverMet','no','yes')), impressions TEXT NOT NULL,
  PRIMARY KEY (connection_id, author_id)
);
CREATE TABLE notes (
  connection_id TEXT NOT NULL REFERENCES connections(id), author_id TEXT NOT NULL REFERENCES users(id),
  text TEXT NOT NULL, expires_at INTEGER NOT NULL,
  PRIMARY KEY (connection_id, author_id)
);
CREATE INDEX notes_expiry ON notes (expires_at);
```

`impressions` is a JSON list of IDs. `expires_at` is `meetupEnd(day) + NOTE_KEEP_MS`, which cannot change after the start.

**`DayView` gets:**

- `answers: { leftMs: number; until: number; talks: Array<{ answered: boolean; id: string; number: number; round: number }> } | null`. `until` is the release, and `leftMs` the time until then. It is null before the start, in a program without rounds, without a check-in, and from the release on. `talks` has every connection of the member that is over and not marked as wrong, by round.
- `notes: Array<{ id: string; number: number; round: number; text: string }>`, only the own ones with `expires_at > now`, by round. `id` is the ID of the connection. It also has the notes of connections that were marked as wrong.
- `revision` becomes the sum from "The revision must not reveal an answer".

**Interfaces, in `apps/web/src/server/answers.ts`:**

- `sendAnswer(db: Db, user: User, scheduleId: string, connectionId: string, input: AnswerInput, clock: () => number): DayView`
- `deleteNote(db: Db, user: User, scheduleId: string, connectionId: string, clock: () => number): DayView` deletes the own note only. Without one it returns the state and changes nothing, so it never tells whether the other person has a note.
- `answerState(db: Db, user: User, day: Day, now: number): Pick<DayView, "answers" | "notes">`, called by `dayView`
- `deleteExpiredNotes(db: Db, now: number): void`, called by `settle`. It looks for an expired note first and writes only when there is one, as `settleArrivals` does.

`connections.ts` gets `memberConnection(db, user, scheduleId, id): Connection`, which throws the 404 that `change` throws today. `change` and `sendAnswer` use it.

**Routes:** `POST /days/:id/connections/:connectionId/answer` and `DELETE /days/:id/notes/:connectionId`. Client: `sendAnswer(scheduleId, connectionId, input)` and `deleteNote(scheduleId, connectionId)`, both with `DAY_TIMEOUT`. The router limits the raw note to 2000 UTF-16 units, as for a profile, and `answerError` checks the real limit.

`sendAnswer` checks in this order. Everything after step 1 is in one transaction:

1. `answerError`: 400 `answerInput` with its message.
2. A paid order, then a connection of the member in this meetup. Otherwise 404.
3. No answer of the member for it yet. Otherwise 409 `alreadyAnswered` "이미 보낸 답은 바꿀 수 없어요."
4. Not marked as wrong. Otherwise 409 `connectionWrong` "취소된 연결이라 답을 보낼 수 없어요."
5. The connection is over: `now >= connectionEnd(...)`. Otherwise 409 `stillTalking` "대화가 끝난 뒤에 답할 수 있어요."
6. `now < releaseAt(meetupEnd(day))`. Otherwise 409 `answersClosed` "답할 수 있는 시간이 끝났어요."

It then writes the answer, writes the cleaned note when it is not empty, and raises the revision of the member. It notifies nobody.

- [ ] **Step 1:** Move `running` and its types from `connections.test.ts` to `apps/web/test/meetup.ts`, which then imports `app` and `START` as values. Run the web tests. Expected: PASS. No existing test needs another change in this plan.
- [ ] **Step 2:** Write `apps/web/test/answers.test.ts` with one test for each group:
  - After an early end and after the end of a round, both people have the conversation in `talks`. Each answers separately, and `answered` changes only for the author.
  - An answer while connected gives `stillTalking`. Answers to two older rounds work during the third one.
  - 1 ms before the release an answer works, and at the release it gives `answersClosed`, `answers` is null and `notes` stays. A request whose body arrives after the release is refused.
  - A second answer gives `alreadyAnswered`, and the first choice and note stay. After the note was deleted, a repeated answer does not bring it back.
  - The refused inputs of Task 1 give 400, and so do a missing note, a number as choice, and impressions that are not a list. Nothing is written.
  - A person outside the connection and a person without an order get 404.
  - **The other person learns nothing.** With the same clock, the complete `GET /days/day` answer of the partner is deeply equal before and after an answer, a `neverMet` and the deletion of a note. The same holds for `/matches`, `/me`, `/orders` and the venue screen of the operator.
  - The note text appears in no answer to the partner, a third member or the operator, also after the release and after a wrong mark. The author gets it.
  - The deletion by the partner returns 200 and leaves the note of the author. The deletion by the author removes the row from the database, and a second one returns 200 with the same revision.
  - 1 ms before 30 days after the end the author gets the note. At that time no request returns it, and the next request of anybody removes the row. A `GET` whose settlement ran before the limit and whose view is made after it has no note. A session also lasts 30 days, so the author signs in again with `join` before the limit, and the test checks status 200 on both sides of it.
  - An answer raises the revision of the author by 1, so that an older poll cannot bring the form back.
  - A wrong mark after an early end works when the partner answered, and its response equals the one without an answer, apart from the random IDs. Afterwards the conversation is in no `talks`, a new answer gives `connectionWrong`, and the note stays with its author.
  - The database refuses a second answer and a second note of an author for a connection.
- [ ] **Step 3:** Run `pnpm --filter @hanbakwi/web test`. Expected: FAIL.
- [ ] **Step 4:** Implement, and run the command again. Expected: PASS.
- [ ] **Step 5:** Commit `feat(web): save one answer and a private note for each conversation`.

### Task 3: Answers of the sample people

- `connect` writes the answer of the target when the target is a sample person (`users.npc = 1`): an odd member number gives `yes` with `["comfortable"]`, and an even one gives `no` without impressions.

- [ ] **Step 1:** Write tests in `answers.test.ts` with the ready meetup: the number 1 or 3 gives the first answer and the number 2 the second one, the view of the member does not contain it, and after a wrong mark a new connection to the same person has an own answer.
- [ ] **Step 2:** Run the web tests. Expected: FAIL.
- [ ] **Step 3:** Implement, and run the command again. Expected: PASS.
- [ ] **Step 4:** Commit `feat(web): let the sample people answer`.

### Task 4: App

- [ ] **Step 1:** In `Connected`, show "이런 이야기는 어때요?" with `topicsFor(round.current)` below the place of the profile, also while the profile is hidden. `Connected` gets the parameter `round: DayRound`, and the day screen gives it `day.round`.
- [ ] **Step 2:** Add `Answers.tsx` with `Answers({ answers, day, onSend })`. It shows one row for each entry of `talks`, newest first, as "2라운드 · 여성 3번".
  - With an empty `talks` it shows nothing, also no heading.
  - An answered row says "답을 보냈어요".
  - An open row has the button "답하기", which opens the form in a `Sheet`. The title of the sheet names the conversation, as "1라운드 · 여성 3번에 대한 답", also in the confirmation. The draft is state of the row and not of the content of the sheet, because a closed `Modal` unmounts its children. Closing the sheet keeps the draft.
  - When a round runs while the form is open, the form shows "지금은 {current}라운드예요. {table}번 테이블에서 만나요." at the top, so that the member does not miss the next round.
  - The heading is "대화는 어땠어요?", with "{until}까지 답할 수 있어요. 답하지 않으면 선택하지 않은 것으로 처리돼요."
- [ ] **Step 3:** Add the form:
  - Choice, required, one of: "다시 만나고 싶어요", "여기까지 할게요", "만난 적 없는 분이에요". The last one hides the impressions and the note, and sends `impressions: []` and `note: ""`, also when the draft has some.
  - Impressions as `Chip`s with "첫인상 (최대 3개)". At 3, the others are disabled. `Chip` gets an optional `disabled`.
  - The note with "나만 보는 메모", a counter in code points, and "나만 볼 수 있고, 모임이 끝나고 30일 뒤에 지워져요."
  - "답 보내기" replaces the form in the same sheet with "답을 보낼까요?" and "보낸 뒤에는 바꿀 수 없어요. 상대에게는 답했는지 알리지 않아요."
  - While a request runs, every field is locked. After a network failure they stay locked, and "다시 시도하기" sends the same input again. After a refusal, the state decides whether the form stays.
  - `Answers` keeps the text of a refusal or a failure outside the form, so that it is still visible when the form disappears.
- [ ] **Step 4:** Add `Notes` with the own notes, or nothing without one. The day screen has only the button "내 메모 보기", in every phase. It opens a `Sheet` with the notes and "지우기", which asks in the same sheet "메모를 지울까요?" with "지운 메모는 되돌릴 수 없어요."
- [ ] **Step 5:** On the day screen, mount `Answers` at one fixed place below the round, in every phase and also while the round is unknown, so that a new round does not remove a draft. `Notes` is directly below it.
  - The countdown of the phone can be early, so it never closes a form and never stops a send. The forms disappear when the server returns `answers: null`, and the server alone decides whether an answer is in time.
  - `nextChange` returns `day.round?.remainingMs ?? day.answers?.leftMs ?? null`.
  - Send both changes with `act`.
- [ ] **Step 6:** In `Connect`, when `connect.last` is not null, say "방금 연결은 취소됐어요. 앞에 앉은 분과 다시 연결해 주세요.", because a form can have disappeared with it. In `Ended`, add "이미 보낸 답도 함께 취소돼요." to the text about the wrong person.
- [ ] **Step 7:** In the "매칭" tab, a meetup with `result: "later"` and `phase !== "upcoming"` gets the button "모임 화면 열기", because the forms and the notes are there. It appears in whichever tab the meetup is, because the tabs use the clock of the phone, and a slow clock must not hide the forms. The text is "대화가 끝날 때마다 답할 수 있고, 모임이 끝나고 10분이 지나면 마감돼요. 결과는 준비 중이에요."
- [ ] **Step 8:** Run `pnpm typecheck`. Expected: PASS. Commit `feat(mobile): answer after a conversation and keep a private note`.

### Task 5: Copy and checks

- [ ] **Step 1:** Change the copy that this change makes wrong:
  - `content.ts`, FAQ "마음에 든 사람과는 어떻게 이어지나요?", second sentence: "다른 모임은 대화가 끝날 때마다 상대를 고르고, 결과를 보여주는 기능은 준비하고 있어요."
  - `README.md`: a row "Answer" in the rules table, the row "Matching", the text about how to try the ready meetup, and which sample numbers choose the member
  - The design document: the rule from "Change to the approved design" in "Wrong number", with the date, and the own revision of a member in "Release"
- [ ] **Step 2:** Run `pnpm typecheck`, `pnpm test`, `pnpm build`, the app bundle for iOS and Android as in `.github/workflows/ci.yml`, and `trunk check --all --no-fix --ci`. Expected: all exit with 0.
- [ ] **Step 3:** In browsers with a new database and two members:
  - Connect, compare the 3 topics on both screens, and end the conversation early. Both members get the button "답하기".
  - One member answers with a note. The screen of the other one does not change.
  - In the same round, the other one marks this connection as wrong. The row of the first member disappears.
  - In the next round, connect again. The member who ended the conversation must do it. Type half a note after an early end, let the round end, and confirm that the text is still there, that the form names the new table, and that the day screen shows no text of a form or a note. Send this answer.
  - Cut the network and send. The fields are locked. Return and send again. Use the answer of the other member for this.
  - In the last round, each member connects to a sample person and does not answer yet.
  - After the end, open the day screen from the "매칭" tab, one member answers the last form, and the other one does not. See the note of the connection that was marked as wrong, and delete a note. At the release, the open form disappears.
- [ ] **Step 4:** With one new member and camera permission refused, complete the ready meetup alone, with an answer after each conversation.
- [ ] **Step 5:** Commit `docs: describe answers and private notes`.

## Verification record, 2026-12-30

Task 5, step 4 passed in a browser with a new database, one new member and camera access denied.
The stored times of the meetup were moved back between the rounds and after the end, so nobody waited for the real 10 minutes.
It was not run on a phone.

| Step              | Result                                                                                                                  |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Join and check in | The member joined and applied in the app. The scanner said that the camera is not available, and the typed code worked. |
| Round 1           | The scanner named the typed number as the other way. Number 1 connected, and the answer was sent after an early end.    |
| Round 2           | Number 2 connected. The answer was sent after the round ended, and the form named round 3.                              |
| Round 3           | The table gave this member a rest. Number 1 was refused with "이미 이야기한 분이에요.", so there was no third answer.   |
| After the end     | The "매칭" tab opened the day screen, which showed both answers as sent. Both notes were in "내 메모".                  |
| Release           | The list of conversations disappeared, and the button for the notes stayed.                                             |
| Database          | The member and the sample person each had one answer for each of the two conversations: `yes` for 1 and `no` for 2.     |

## Correction, 2026-12-30

`DayView` also has `sent: Array<{ id: string; number: number; round: number }>`, the conversations that the member answered, without those marked as wrong.
It stays after the release, when `answers` is null.
Before this change, an answer that arrived just before the release while its response was lost looked like a failure, because the state no longer said that it arrived.
From the release on, the day screen shows these conversations under "보낸 답", without a form and without the content of the answer.
The row "Release" of the verification record describes the screen before this change.
