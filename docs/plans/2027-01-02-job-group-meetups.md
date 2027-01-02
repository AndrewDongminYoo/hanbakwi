# Job Group Meetups Implementation Plan

> **For agentic workers:** Implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A date of a meetup can be open only for members with a checked job of certain job groups, separately for men and women.

**Architecture:** A date has a list of job groups for each gender, or none. One function in `packages/domain` gives the checks that a date requires from a gender, and the block rule uses it together with the entered job group. Every place that reads the required checks of a date today reads this function instead.

**Tech Stack:** TypeScript, Node 24 (`node:sqlite`, `node:test`), Next.js 16, Expo 58. No new dependency.

**Spec:** `docs/specs/2027-01-02-job-group-meetups-design.md`

## Scope

One pull request. Its body says `Closes #35`.

## Decisions

The design leaves these open **(call)**:

- `JOB_GROUPS` stays a list of names, so the value in the database stays readable. The examples are in a second object with the same keys.
- `Viewer` gets the entered job group. It is the person in every rule about a date already.
- Triggers refuse an unknown job group, because a `CHECK` of SQLite cannot read the elements of a list.
- The two new sample meetups are added after the others, as the one for a try. The IDs of the existing dates stay, and existing tests name them.
- The new dates have their own sample people. Only about three of the 40 people of each gender are in one group, so the dates could not be filled from them.
- A member who does not fit gets no missing checks from the server, so no screen can ask for a document.

## Global Constraints

- Rules live in `packages/domain`, take the current time as an argument, and do no I/O.
- Text for users is Korean in the existing tone. Code, comments and documents are English.
- Raise `SCHEMA_VERSION` to 10. There are no migrations.
- The names, the examples and the order of the 14 job groups are those of the design, with "기타" at the end.
- A condition for one gender never changes anything for the other one.
- Before each commit, run `trunk fmt <changed files>` and `trunk check --no-fix <changed files>`.

## Review Focus

1. A member fits by the entry only: they get the missing check and not a free application. (Tasks 1 and 2)
2. A member has a checked job of another group: they get the reason about the group, and no screen asks for a document. (Tasks 2 and 4)
3. A member pays for a date whose list of required checks has no job, but whose condition needs it: the job group cannot change. (Task 2)
4. A woman applies to a date with a condition for men only: nothing about jobs stops her. (Task 2)
5. The page for the application is open while the member changes the job group on another phone: the payment is refused with the right reason. (Tasks 2 and 4)

## Files

| File                                                                                                                         | Responsibility                                        |
| ---------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `packages/domain/src/content.ts`, `types.ts`, `checks.ts`, `booking.ts`, `samples.ts`, `api.ts`                              | Groups, condition, rule, texts, samples, types        |
| `apps/web/scripts/make-samples.ts`, `apps/web/public/samples/job-*.png`                                                      | One job document for each group                       |
| `apps/web/src/server/db.ts`, `seed.ts`                                                                                       | Schema 10, triggers, the two meetups and their people |
| `apps/web/src/server/service.ts`, `checks.ts`, `check-in.ts`, `venue.ts`, `offers.ts`                                        | The rule in each place                                |
| `apps/web/src/components/SchedulePanel.tsx`, `LoginForm.tsx`, `CheckReview.tsx`                                              | Condition, reason, examples                           |
| `apps/mobile/src/app/login.tsx`, `checks.tsx`, `meetup/[id].tsx`, `apply/[scheduleId].tsx`, `components/JobGroups.tsx` (new) | The same in the app                                   |
| `packages/domain/test/*.test.ts`, `apps/web/test/jobs.test.ts` (new) and existing tests                                      | Tests                                                 |
| `README.md`, `content.ts`                                                                                                    | Copy                                                  |

---

### Task 1: Job groups and the rule

**Interfaces:**

- In `content.ts`: `JOB_GROUPS` with the 14 names, `type JobGroup`, `JOB_EXAMPLES: Record<JobGroup, string>`, and `JOB_GROUP_HINT = "두 직군에 걸치면 하는 일을 기준으로 골라 주세요. 공립학교 교사는 교육이에요."`
- In `types.ts`: `Schedule.jobGroups: PerGender<readonly JobGroup[] | null>` and `Viewer.jobGroup: string`
- In `checks.ts`:
  - `type Condition = Pick<Schedule, "jobGroups" | "requiredChecks">`
  - `requiredFor(s: Condition, gender: Gender): Fact[]`: the list of the date, and the job when this gender has a condition and the list does not have it
  - `fitsJobGroup(s: Condition, viewer: Pick<Viewer, "gender" | "jobGroup">): boolean`
  - `jobConditionText(s: Condition): string | null`: for example "남 의료·보건, 법률·세무·회계 · 여 직군 제한 없음", and null without a condition
  - `requiredChecksText(s: Condition, gender: Gender | null): string`: for a visitor "필수 인증: 혼인 여부, 직장(남)" when only the men need the job
- In `booking.ts`: `BlockReason` gets `"jobGroup"`, directly after `"age"`. `blockReason` uses `requiredFor`. `blockText(reason: BlockReason, s: Condition, gender: Gender): string` gives "이 일정은 의료·보건, 법률·세무·회계 직군만 신청할 수 있어요." and for all others `BLOCK_MESSAGES`.

- [ ] **Step 1:** Add the six missing job documents to `make-samples.ts` and change the groups of the others. Run it, look at every picture, and check with `git diff --stat` which files changed. The IDs of the existing samples stay.
- [ ] **Step 2:** Write the tests:
  - The 14 names in their order, each with an example, and one sample for each.
  - `requiredFor` without a condition, with one for the own gender, with one for the other, and with the job in the list already (no second entry).
  - `blockReason` for a viewer who fits with and without a check, and who does not fit with and without one. `age` wins over `jobGroup`, and `jobGroup` wins over `checkRequired` and `soldOut`.
  - The texts for men only, for both, and without a condition, for a man, a woman and a visitor.
- [ ] **Step 3:** Run `pnpm --filter @hanbakwi/domain test`. Expected: FAIL. Implement. Expected: PASS.
- [ ] **Step 4:** Commit `feat(domain): refine the job groups and add a condition for a date`.

### Task 2: The rule on the server

**Schema, in `schedules`:**

```sql
jobs_male TEXT CHECK (jobs_male IS NULL OR (json_valid(jobs_male) AND json_type(jobs_male) = 'array' AND json_array_length(jobs_male) > 0)),
jobs_female TEXT CHECK (...the same...)
-- one trigger for INSERT and one for UPDATE OF jobs_male, jobs_female
SELECT RAISE(ABORT, 'unknown job group') WHERE EXISTS (
  SELECT 1 FROM json_each(coalesce(NEW.jobs_male, '[]')) WHERE type <> 'text' OR value NOT IN (<JOB_GROUPS>)
  UNION ALL SELECT 1 FROM json_each(coalesce(NEW.jobs_female, '[]')) WHERE type <> 'text' OR value NOT IN (<JOB_GROUPS>)
);
```

**Interfaces:**

- `Day` has the same `jobGroups` and `requiredChecks` as `Schedule`, parsed in one place.
- `accessProblem(db: Db, day: Day, person: { gender: Gender; id: string }): ApiError | null` in `check-in.ts`, for the check-in and the start. It reads the job group from the database.
- `ScheduleView` gets `jobGroups`. Its `requiredChecks` stays the list of the date. `missingChecks` is empty for a member who does not fit.

- [ ] **Step 1:** Write `apps/web/test/jobs.test.ts`:
  - For a condition on the own gender, on the other one, and on both: the application, the waitlist, the draft of an offer and the check-in, each for the four kinds of members (fits or not, checked or not). Each refusal has its code: `jobGroup` or `checkRequired`.
  - The refusal names the groups of the date, and `missingChecks` is empty.
  - A paid order for a date whose condition needs the job refuses a change of the job group, and one for a date with a condition only for the other gender does not.
  - A change of the job group removes the member from the waitlist of a date with a condition for the own gender, and not from others.
  - A price that the member saw before the change of the group: the payment answers 409 `jobGroup`.
  - The database refuses `[]`, `"의료·보건"`, `{}`, `["의사"]`, `[null]` and `["의료·보건", null]`, for an insert and an update.
  - The recommendations leave out a date that does not fit. The home screen, the search and the bookmarks have it.
- [ ] **Step 2:** Run `pnpm --filter @hanbakwi/web test`. Expected: FAIL. Implement, and change the old names in the existing tests. Expected: PASS.
- [ ] **Step 3:** Commit `feat: open a date only for certain job groups`.

### Task 3: Sample meetups

- [ ] **Step 1:** Write tests in `jobs.test.ts`:
  - The two meetups of the design exist, with their conditions, 8 and 9 days after the start of the data, with 8 people and 4 free seats for each gender.
  - Everybody on every sample date fits its condition and has the checks that it needs, except the two dates that need none.
  - The 40 sample people of each gender together use all 14 groups.
  - A man of "의료·보건" with both checks applies to the first one, and a woman with only the marital status too.
- [ ] **Step 2:** Implement `addJobMeetups` in `seed.ts` with the IDs `m20` and `m21`. The own people have the IDs `npc-job-<gender>-<n>` and telephone numbers after those of the others. Each meetup has its own summary and description.
- [ ] **Step 3:** Run all tests. Expected: PASS, also those that count people or meetups of the sample data. Commit `feat(web): add two sample meetups for job groups`.

### Task 4: Screens

**Interfaces:** `JobGroups({ onChange, value }: { onChange: (group: JobGroup) => void; value: string | null })` in the app shows the hint, each group as a row with its examples, and the chosen one. The signup and `checks.tsx` use it.

- [ ] **Step 1:** Site: the select in `LoginForm.tsx` and `CheckReview.tsx` shows "의료·보건 (의사, 약사, 간호사)" with the name as the value. The signup shows the hint and starts without a choice, because the first group is a wrong default for most people.
- [ ] **Step 2:** Site and app: each date shows `jobConditionText` and `requiredChecksText`. A blocked date shows `blockText`.
- [ ] **Step 3:** App: `apply/[scheduleId].tsx` shows the reason in place of the payment when `block` is `jobGroup`.
- [ ] **Step 4:** Add a question to the FAQ: "직군이 정해진 모임은 무엇인가요?"
- [ ] **Step 5:** Run `pnpm typecheck && pnpm build` and the export for iOS and Android. Commit `feat: show who a date is for`.

### Task 5: Documents and a check of the whole flow

- [ ] **Step 1:** Update `README.md`: how to try such a date, the table of rules and the section about the document checks.
- [ ] **Step 2:** Run `pnpm test`, `pnpm typecheck`, `pnpm build` and `trunk check --all --no-fix --ci`.
- [ ] **Step 3:** In browsers: a man of "의료·보건" submits two documents, gets both approvals and applies to the first new meetup. A man of "IT·데이터" sees the reason and no request for a document, in the app and on the site. A woman with only the marital status applies.
- [ ] **Step 4:** Commit `docs: describe meetups for job groups`.
