# Document Verification Implementation Plan

> **For agentic workers:** Implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A member uploads a sample document for the job, the education or the marital status, an operator reads and decides it, and everybody who sees the fact can tell whether it was checked.

**Architecture:** A submission is one row that holds a copy of the file only while it is open. The mark is a time on the member, set by an approval and cleared by a change of the value. Each date of a meetup lists its required checks, and one rule in `packages/domain` decides for the application, the waitlist, an offer and the check-in.

**Tech Stack:** TypeScript, Node 24 (`node:sqlite`, `node:test`), Next.js 16, Expo 58. New: `expo-document-picker`, because nothing installed opens the file chooser of the system. `expo-file-system` becomes a direct dependency. It is installed today through `expo`.

**Spec:** `docs/specs/2027-01-01-document-verification-design.md`

## Scope

One pull request. Its body says `Closes #14`. The check on a physical phone stays in #15.

## Decisions

The design leaves these open **(call)**:

- Every sample is a PNG in `apps/web/public/samples`. An image works in the browser of the operator, in the app and on paper without a viewer. A script draws them once, and the files are committed. The script does not run in the build, because other fonts would change the bytes.
- The list of samples in `packages/domain` has the ID, the title, the MD5 and the SHA-256. On a phone the app compares the MD5, which `expo-file-system` calculates. This only stops mistakes. The server compares the SHA-256.
- A sample is in the list for the app and the server, but the list does not say what it proves. The title on the sample page does.
- The file goes as the raw body of a POST with `application/octet-stream`. Browsers cannot send this type across sites without a CORS check, as for JSON. Multipart needs a parser and brings the name of the file.
- The size limit is 1 MiB.
- A withdrawal closes the row with the result `withdrawn`. It is not shown to anybody.
- The results, the attendee list and every other place get `jobChecked` next to `jobGroup`.

## Global Constraints

- Rules live in `packages/domain`, take the current time as an argument, and do no I/O.
- Text for users is Korean in the existing tone. Code, comments and documents are English.
- Raise `SCHEMA_VERSION` to 9. There are no migrations.
- A change reads the time inside its transaction, after the body.
- The marks are "인증 완료" and "본인 입력". A missing check of the marital status is "혼인 여부 미확인".
- No answer for another member depends on a submission, a rejection or its reason, and none has the exact job.
- No log and no error has the content or the name of a file.
- No answer for the operator has the name, the phone number or the ID of a member.
- Before each commit, run `trunk fmt <changed files>` and `trunk check --no-fix <changed files>`.

## Review Focus

1. A slow upload arrives after the member changed the value: the submission has the value at the time of the transaction, and no mark appears for another value. (Task 3)
2. The response to an upload is lost, and the member sends again: one open submission. (Task 3)
3. Two operator pages decide the same submission: the second one is refused and changes nothing. (Task 4)
4. A body without a length, or with a false one, is longer than the limit: the server stops reading at the limit. (Task 3)
5. A member is approved, then pays, then changes the job before a meetup that requires it: the change is refused and names the reason. (Task 2)

## Files

| File                                                                                                                                                                                   | Responsibility                                                |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `packages/domain/src/checks.ts` (new), `samples.ts` (new), `booking.ts`, `types.ts`, `profile.ts`, `api.ts`, `content.ts`                                                              | Facts, states, rule, list of samples, types, client, copy     |
| `apps/web/scripts/make-samples.ts` (new), `apps/web/public/samples/*.png` (new)                                                                                                        | The sample documents                                          |
| `apps/web/src/server/db.ts`, `seed.ts`                                                                                                                                                 | Schema 9, checks of the sample people, required checks        |
| `apps/web/src/server/checks.ts` (new)                                                                                                                                                  | Facts, submission, decision, end after 7 days, reading a copy |
| `apps/web/src/server/router.ts`                                                                                                                                                        | Routes, the raw body, a file as the answer                    |
| `service.ts`, `offers.ts`, `check-in.ts`, `connections.ts`, `cupids.ts`, `results.ts`, `profiles.ts` in `apps/web/src/server`                                                          | The rule in each place, the marks                             |
| `apps/web/src/app/admin/checks/page.tsx` (new), `components/CheckReview.tsx` (new), `admin/page.tsx`                                                                                   | Review by the operator                                        |
| `apps/web/src/app/samples/page.tsx` (new), `components/SchedulePanel.tsx`, other places with a job group                                                                               | Sample page, block, marks                                     |
| `apps/mobile/src/app/checks.tsx` (new), `lib/pickSample.ts` and `.web.ts` (new), `components/CheckMark.tsx` (new), `(tabs)/my.tsx`, `apply/`, `meetup/`, other places with a job group | Submission, states, marks                                     |
| `packages/domain/test/checks.test.ts` (new), `apps/web/test/checks.test.ts` (new), `apps/web/test/app.ts`                                                                              | Tests                                                         |
| `README.md`, `content.ts`                                                                                                                                                              | Copy                                                          |

---

### Task 1: Domain rules and samples

**Interfaces, in `checks.ts`:**

- `type Fact = "education" | "job" | "marital"`, `FACTS`, `FACT_NAMES` (직장, 학력, 혼인 여부)
- `EDUCATIONS = ["고졸", "전문대졸", "대졸", "대학원졸"] as const`, `type Education`
- `CHECK_REVIEW_MS = 7 * DAY`, `UPLOAD_LIMIT = 1024 * 1024`
- `type RejectReason = "married" | "mismatch" | "unreadable" | "wrongType"`, `REJECT_TEXTS`, with the texts of the design
- `type CheckState = "checked" | "empty" | "ended" | "entered" | "rejected" | "review"`
- `checkState(input: { checkedAt: number | null; hasValue: boolean; latest: Submission | null }, now: number): CheckState`. `Submission` is `{ decidedAt: number | null; result: "approved" | "ended" | "rejected" | "withdrawn" | null; sentAt: number }`. An open one is `ended` from exactly 7 days. `latest` is the newest submission since the value was last changed, so an old reason does not come back when the member returns to an old value.
- `type Found = { fact: "education"; level: Education } | { fact: "job"; jobGroup: string; title: string } | { fact: "marital"; married: boolean }`
- `approvalError(value: string | null, found: Found): string | null`
- `missingChecks(required: readonly Fact[], checked: ReadonlySet<Fact>): Fact[]`

In `samples.ts`: `interface Sample { id: string; title: string; md5: string; sha256: string }`, `SAMPLES`, `sampleById`, `sampleOfCode(text: string): Sample | null`. The QR code has the text `hanbakwi-sample:<id>`.

In `types.ts` and `booking.ts`: `Schedule.requiredChecks: readonly Fact[]`. The context of `blockReason` gets `checked: ReadonlySet<Fact>`, and `BlockReason` gets `"checkRequired"`. It comes after `age` and before `soldOut`, so the waitlist needs the check too. Its message is "필수 인증을 마치면 신청할 수 있어요."

In `profile.ts`: `ProfileCard` gets `jobChecked: boolean`, `education: { checked: boolean; level: Education } | null` and `maritalChecked: boolean`. `toProfileCard` takes them from the member.

- [ ] **Step 1:** Write `make-samples.ts`. It renders HTML in the installed Chrome without a window, one PNG for each sample: 8 jobs, 4 educations, `family-single`, `family-married` and `blurred`. Each has "견본 · 실제 서류가 아니에요", a fictional person and institution, and the QR code from `uqr`. None has a resident registration number or the layout of a real document. The two family relation certificates say "가족관계증명서 견본" and show a row "배우자". Look at every picture, and keep each below 300 KB.
- [ ] **Step 2:** Write `packages/domain/test/checks.test.ts`:
  - `checkState` for each state, 1 ms before 7 days and at 7 days, with a withdrawn submission, and with a mark.
  - `approvalError` for an equal and a different value of each fact, for `married: true`, for an empty title and for one with 31 characters.
  - `missingChecks` for no, one and two required facts.
  - `blockReason` is `checkRequired` for an open and for a full date, and `age` wins over it.
  - `sampleOfCode` for a known ID, an unknown ID and the code of a check-in.
- [ ] **Step 3:** Run `pnpm --filter @hanbakwi/domain test`. Expected: FAIL. Implement, and run it again. Expected: PASS.
- [ ] **Step 4:** Commit `feat(domain): add the rules for document checks`.

### Task 2: Facts, marks and required checks on the server

**Schema:**

```sql
-- in users
education TEXT, job_title TEXT,
job_checked_at INTEGER, education_checked_at INTEGER, marital_checked_at INTEGER,
CHECK (education IS NOT NULL OR education_checked_at IS NULL),
CHECK ((job_title IS NULL) = (job_checked_at IS NULL))
-- in schedules
required_checks TEXT NOT NULL DEFAULT '["marital"]'
```

**Interfaces:**

- `checkedFacts(db: Db, userId: string): ReadonlySet<Fact>` in `checks.ts`
- `saveFacts(db: Db, user: User, input: { education: Education | null; jobGroup: string }, clock: () => number): MyChecks`. A changed value clears its mark and the exact job, withdraws an open submission, sets `outdated` on the submissions of this fact, and removes the member from the waitlist of each date that requires the fact. It answers 409 `factInUse` while a paid order of a meetup that is not over requires the fact.
- `ScheduleView` gets `missingChecks: Fact[]` (empty for a visitor) and `requiredChecks: Fact[]`.
- `POST /facts`

- [ ] **Step 1:** In `test/app.ts`, `join` gives the new member the check of the marital status in the database, and `join(n, gender, birthDate, { checked: false })` does not. All existing tests keep their meaning.
- [ ] **Step 2:** Write tests in `checks.test.ts`:
  - A new date without a list requires the marital status. Each date of the sample data requires it, except `ready` and the one of a new member. The other dates of `m07` require it.
  - Without the check, an application, the waitlist and a check-in answer 409 `checkRequired`, and the draft of an offer does not have the member. With it, all work. `ready` works without it.
  - A date that requires two facts refuses a member with one of them.
  - A refused check-in does not count as a wrong code.
  - A changed job or education clears the mark and the exact job, and the old value does not bring them back. The same value changes nothing.
  - A changed job removes the member from the waitlist of a date that requires the job, and not from the others. A seat that becomes free sends this member no notification.
  - `factInUse` before and during the meetup, and no error after its end or after a cancellation.
  - The attendee list, the results, the picks, a connection and a received Cupid have the marks. Only the last two have the education and the marital status. No answer contains the exact job.
- [ ] **Step 3:** Run `pnpm --filter @hanbakwi/web test`. Expected: FAIL. Implement: the schema, the seed (every sample person has the marital status; the job is checked for an even index, and the education is entered for every second and checked for every fourth), the rule in the four places, and the marks. Expected: PASS.
- [ ] **Step 4:** Commit `feat: require checks for a meetup and show what was checked`.

### Task 3: Submission

**Schema:**

```sql
CREATE TABLE submissions (
  id TEXT NOT NULL PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
  fact TEXT NOT NULL CHECK (fact IN ('education','job','marital')), value TEXT,
  copy BLOB, sent_at INTEGER NOT NULL,
  result TEXT CHECK (result IN ('approved','ended','rejected','withdrawn')),
  reason TEXT CHECK (reason IN ('married','mismatch','unreadable','wrongType')), decided_at INTEGER,
  outdated INTEGER NOT NULL DEFAULT 0,
  CHECK ((result IS NULL) = (copy IS NOT NULL)), CHECK ((result IS NULL) = (decided_at IS NULL)),
  CHECK ((reason IS NOT NULL) = (result IS 'rejected'))
);
CREATE UNIQUE INDEX one_open_submission ON submissions (user_id, fact) WHERE result IS NULL;
```

**Interfaces:**

- `MyChecks`: `{ at: number; education: Education | null; facts: Array<{ checkedAt: number | null; endsAt: number | null; fact: Fact; reason: RejectReason | null; state: CheckState; submissionId: string | null }>; jobGroup: string; jobTitle: string | null }`. `submissionId` is set only while it is open.
- `submit(db: Db, user: User, fact: Fact, sample: Sample, clock: () => number): MyChecks`, `withdraw(db, user, id, clock): MyChecks`, which changes only this submission of the member, `ownCopy(db, user, id, now): Uint8Array`
- `endSubmissions(db: Db, now: number): void`, called by `settle`. It writes the notification with the time of the end.
- `GET /checks`, `POST /checks/:fact/file`, `POST /checks/:fact/code` with `{ code }`, `DELETE /checks/submissions/:id`, `GET /checks/files/:id`
- In the router, a route can ask for the raw body. Then the order is: the type, the session, the declared length, the body with a running count, the time. 401 `signInRequired`, 413 `fileTooLarge`, 400 `notSample`.

- [ ] **Step 1:** Write tests:
  - Each fact by a file and by a code. A job and an education without a value answer 409 `noValue`. A fact with the mark answers 409 `checked`.
  - A repeated submission returns the open one. Two different samples for one fact keep the first.
  - No session, 1 MiB + 1 byte with a true, a false and no length, a file that is not a sample, and a sample with one changed byte. After each, `submissions` is empty.
  - An unknown code, and a JSON body at the route for a file.
  - The own copy is readable. Another member, a visitor and an unknown ID get the same 404 or 401. After a withdrawal, a change of the value, and at exactly 7 days, it is 404 and the row has no copy. 1 ms before, it is readable.
  - A late withdrawal of a first submission does not change a second one that is open.
  - After a rejection for one value, a change to another and back gives "entered" without a reason.
  - The end writes one notification, also with two requests.
  - Another member gets equal answers for an entered, an open, a rejected and an ended fact. Compare the whole answer with `anonymous`.
  - Nothing is written to the console for a refused file.
- [ ] **Step 2:** Run the tests. Expected: FAIL. Implement. Expected: PASS.
- [ ] **Step 3:** Commit `feat: submit a sample document for a check`.

### Task 4: Review by the operator

**Interfaces:**

- `AdminCheck`: `{ fact: Fact; id: string; lastReason: RejectReason | null; rejections: number; sentAt: number; value: string | null }`
- `listSubmissions(db, now): AdminCheck[]`, oldest first. `rejections` counts those of the same member, fact and value.
- `approve(db, id, found: Found, clock): AdminCheck[]`, `reject(db, id, reason: RejectReason, found: Found | null, clock): AdminCheck[]`. The list is the answer. 409 `decided` for one that is not open, 409 `notProved` with the text of `approvalError`, and 400 for `found` of another fact.
- `married` needs the marital status and `found.married`. With `found.married`, no other reason is possible.
- `GET /admin/checks`, `GET /admin/checks/:id/file`, `POST /admin/checks/:id/approve`, `POST /admin/checks/:id/reject`

- [ ] **Step 1:** Write tests:
  - An approval of each fact sets the mark, the exact job, a notification and no copy. Each reason gives the state, the text and no copy.
  - `notProved` changes nothing. `married` opens no meetup, and a later approval does.
  - A decision after a decision, a withdrawal, a change of the value and the end answers 409.
  - Without the cookie of the operator, and with a member token, each route answers 401. Without `ADMIN_PASSWORD`, it answers 404.
  - The list has no name, phone number or ID of a member. Search the JSON for all three.
  - The second submission of the same value shows one rejection and its reason. One with a new value shows none.
- [ ] **Step 2:** Run the tests. Expected: FAIL. Implement. Expected: PASS.
- [ ] **Step 3:** Build the page `/admin/checks`: the list, the picture, a form for what the document shows, "승인하기" and "반려하기", each with a confirmation inside the page. `/admin` links to it with the number of open ones. A 409 loads the list again.
- [ ] **Step 4:** Commit `feat(web): review submitted documents as the operator`.

### Task 5: Web site for members

- [ ] **Step 1:** Add `/samples`: the pictures with their titles, a download for each, and the text that they are samples and that a real document must not be uploaded.
- [ ] **Step 2:** Show the mark next to each job group. In `SchedulePanel.tsx`, show the required checks, the text for a date without the marital status, and for `checkRequired` the missing checks and "앱에서 인증할 수 있어요."
- [ ] **Step 3:** Change the text under the attendee list and the FAQ: the people follow the refresh at 20:00, the job group and the mark are current. Add a question about both marks.
- [ ] **Step 4:** Run `pnpm typecheck && pnpm build`. Commit `feat(web): show required checks and marks`.

### Task 6: App

**Interfaces:**

- `pickSample(): Promise<{ kind: "canceled" } | { kind: "other" } | { kind: "sample"; upload: (fact: Fact, onProgress: (part: number) => void) => Promise<MyChecks> }>` in `lib/pickSample.ts` for phones, and `pickSample.web.ts` for the browser preview. Both delete the copy that the chooser made, also after an error.

- [ ] **Step 1:** Add the packages with `pnpm exec expo install expo-document-picker expo-file-system` in `apps/mobile`. Change the text of the camera permission, because it names only the check-in.
- [ ] **Step 2:** Build `checks.tsx`, opened from "마이" as "인증": the three facts with their states, a form for the job group and the education, and for each fact "파일 고르기", "견본 QR 찍기", "견본 받기", "제출한 서류 보기" and "제출 취소하기". The notice from the design stands before the choice. Use `CodeScanner`. An upload shows its progress, and after a failure "다시 올리기" sends the same file.
- [ ] **Step 3:** In `apply/` and `meetup/`, show the required and the missing checks in place of the payment, with a button to `checks`. Load the meetup again when the screen gets the focus.
- [ ] **Step 4:** Add `CheckMark`, and use it next to each job group and in `ProfileCard`.
- [ ] **Step 5:** Run `pnpm typecheck` and the export for iOS and Android as in CI. Commit `feat(mobile): submit a document and show the checks`.

### Task 7: Documents and a check of the whole flow

- [ ] **Step 1:** Update `README.md`: line 6, the operator page, how to try each result, which dates work without a check, the new development build, and the table of rules.
- [ ] **Step 2:** Run `pnpm test`, `pnpm typecheck`, `pnpm build` and `trunk check --all --no-fix --ci`.
- [ ] **Step 3:** In the browser preview of the app and the operator page, go through: an upload, a rejection, a second upload, an approval and an application. Then choose a file that is not a sample, and read the network log: no request.
- [ ] **Step 4:** Commit `docs: describe the document checks`.

## Not checked here

The native file chooser, the progress on a phone and the scan of a printed sample need a new development build. Issue #15 covers them.

## Corrections, 2027-01-02

- **No `expo-document-picker`.** The plan said that nothing installed opens the file chooser. `File.pickFileAsync` of `expo-file-system` does, and `File.digest` calculates a SHA-256. So `expo-file-system` is the only new direct dependency, and the list of samples has no MD5.
- **Only the copy of iOS is deleted.** Android gives the original file of the member, which must stay.
- **The change of a value is in the commit of Task 3.** It closes an open submission, so it needs that table.
- **No `CheckMark` component.** `jobLabel` in `packages/domain` gives the job group with its mark as one text.
- **An own document is read into memory.** An image with an address would stay in the disk cache of Android after the deletion.
