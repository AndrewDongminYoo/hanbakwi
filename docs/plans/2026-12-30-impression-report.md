# Impression Report Implementation Plan

> **For agentic workers:** Implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A member gives impressions in two groups, "첫인상" and "매력", and sees a report about the ones they received, for one meetup and for all meetups.

**Architecture:** The list of impressions gets a group for each phrase. The answers keep one list of IDs, so the database does not change. The report adds up the results that the member can already see, so it cannot show anything that the results hide. The app draws the donut with plain views, as it draws the QR code today.

**Tech Stack:** TypeScript, Node 24 (`node:sqlite`, `node:test`), Next.js 16, Expo 58. No new dependency.

**Spec:** Issue #26, and `docs/specs/2026-12-29-meetup-day-flow-design.md`, sections "Choice, impressions and note" and "Release"

## Scope

One pull request. Its body says `Closes #26`.

| In this plan                                      | Not in this plan                          |
| ------------------------------------------------- | ----------------------------------------- |
| Two groups, 9 phrases each for men and for women  | Sharing or saving the report as a picture |
| Both groups in the answer form and in the results | The report in the web site                |
| Report for one meetup and for all meetups         | A comparison with other members           |

`evening` has no impressions, so it has no report.

## Decisions

Requested on 2026-12-30: the report has both groups, a few phrases about the appearance are included, and no phrase is negative.
Also requested: 9 phrases in each group, at most 3 of each group for one person, both optional, the present tense in the answer form, and the past tense in the results.
Also requested: men and women have separate lists.
The details below are **(call)**:

- The phrases, with the present tense for the form and the past tense for the results and the report. "About" is the gender of the person who receives the phrase:

  | Group  | ID            | About  | Form                    | Results                   |
  | ------ | ------------- | ------ | ----------------------- | ------------------------- |
  | 첫인상 | `looks`       | both   | 인상이 좋아요           | 인상이 좋았어요           |
  | 첫인상 | `coolSmile`   | male   | 웃는 모습이 멋져요      | 웃는 모습이 멋졌어요      |
  | 첫인상 | `prettySmile` | female | 웃는 모습이 예뻐요      | 웃는 모습이 예뻤어요      |
  | 첫인상 | `style`       | both   | 스타일이 좋아요         | 스타일이 좋았어요         |
  | 첫인상 | `voice`       | both   | 목소리가 좋아요         | 목소리가 좋았어요         |
  | 첫인상 | `mood`        | both   | 분위기가 좋아요         | 분위기가 좋았어요         |
  | 첫인상 | `neat`        | male   | 단정해요                | 단정했어요                |
  | 첫인상 | `elegant`     | female | 단아해요                | 단아했어요                |
  | 첫인상 | `handsome`    | male   | 훈훈해요                | 훈훈했어요                |
  | 첫인상 | `lovely`      | female | 사랑스러워요            | 사랑스러웠어요            |
  | 첫인상 | `dependable`  | male   | 듬직해 보여요           | 듬직해 보였어요           |
  | 첫인상 | `polished`    | female | 세련된 느낌이에요       | 세련된 느낌이었어요       |
  | 첫인상 | `relaxed`     | male   | 여유로워 보여요         | 여유로워 보였어요         |
  | 첫인상 | `expression`  | female | 표정이 다정해요         | 표정이 다정했어요         |
  | 매력   | `comfortable` | both   | 대화가 편해요           | 대화가 편했어요           |
  | 매력   | `listener`    | both   | 이야기를 잘 들어줘요    | 이야기를 잘 들어줬어요    |
  | 매력   | `humor`       | both   | 유머가 있어요           | 유머가 있었어요           |
  | 매력   | `considerate` | both   | 배려가 느껴져요         | 배려가 느껴졌어요         |
  | 매력   | `taste`       | both   | 취향이 잘 맞아요        | 취향이 잘 맞았어요        |
  | 매력   | `bright`      | both   | 밝고 활기차요           | 밝고 활기찼어요           |
  | 매력   | `passion`     | both   | 자기 일에 열정이 있어요 | 자기 일에 열정이 있었어요 |
  | 매력   | `manners`     | male   | 매너가 좋아요           | 매너가 좋았어요           |
  | 매력   | `reactions`   | female | 리액션이 좋아요         | 리액션이 좋았어요         |
  | 매력   | `trust`       | male   | 믿음직해요              | 믿음직했어요              |
  | 매력   | `sense`       | female | 센스가 있어요           | 센스가 있었어요           |

- Each gender has 9 phrases in each group. Phrases that fit everybody are in both lists, and the others are only in one.
- The list depends on the person whom the answer is about. In a meetup with rounds this is always the other gender of the author.
- The 6 phrases of today keep their IDs and their texts in the results.
- A member can send an answer without any phrase. The form says so.
- The report counts conversations. A person whom the member met in two meetups counts twice, because each meetup has its own impressions.
- The conversations are the ones in the results of #9. A connection that was marked as wrong, and a conversation that the member answered with "만난 적 없는 분이에요", are therefore not there. A conversation without an impression from the other person counts, also when that person sent "만난 적 없는 분이에요", because the results show it too.
- The percentage is `Math.round((count * 100) / conversations)`. The multiplication comes first, because `29 / 200 * 100` is slightly below 14.5. It can add up to more than 100% in a group.
- Phrases with the same count are in the order of the list. Each phrase with the highest count is marked as "가장 많이 받았어요". The headline and the middle of the donut show the first one, followed by "외 N개" when others have the same count, so that neither claims one winner.
- The parts of the donut go clockwise in the order of the list below it, so that the color is not the only link between the two. The parts show the proportion between the phrases, and only the list has percentages next to every phrase.
- 9 colors cannot be told apart, so the donut has at most 5 colors: one for each of the first 5 rows, by their rank. All others are one gray part, and their rows have a gray mark. The list still has every received phrase with its percentage.
- The report has no choice, no name of another person, no number and no note.

### Why no chart library

The app has no library for SVG. `react-native-svg` has native code, so it would need a new development build, only for two rings.
`PersonQr.tsx` and `TableArt.tsx` already draw with plain views, and a ring needs only half circles that are turned and cut.

## Global Constraints

- Rules live in `packages/domain`, take the current time as an argument, and do no I/O.
- Text for users is Korean in the existing tone. Code, comments and documents are English.
- `SCHEMA_VERSION` stays 6, because `answers.impressions` is already a list of IDs.
- Before the release, no answer of the server contains an impression or a number that depends on one.
- No phrase names a body part, the skin or the body shape, and all of them are positive for both genders. The server refuses a phrase that is not in the list of the other person.
- Colors of the first 5 rows of a group, in this order: `#257de0`, `#f47230`, `#00b894`, `#f2a600`, `#ee7fac`. The gray is `#A9ABA8`. Text never has these colors.
- Before each commit, run `trunk fmt <changed files>` and `trunk check --no-fix <changed files>`.

## Review Focus

1. A member with one conversation and one impression: a full ring with 100%, and no gap or broken half. (Tasks 1 and 3)
2. All phrases have the same count: every row is marked, and the headline does not claim one winner. (Tasks 1 and 3)
3. Impressions in only one of the two groups: the other card says so, and the headline has one phrase. (Task 3)
4. The report is opened by a link before the release, or for a meetup of somebody else: no number is shown. (Task 2)
5. Large text on a narrow phone: the phrase in the middle of the donut stays inside it. (Task 3)

## Files

| File                                                                       | Responsibility                                          |
| -------------------------------------------------------------------------- | ------------------------------------------------------- |
| `packages/domain/src/answers.ts`                                           | Groups, new phrases, limit for each group               |
| `packages/domain/src/report.ts` (new), `api.ts`, `index.ts`                | Ranking, percentages, angles of the ring, types, client |
| `apps/web/src/server/report.ts` (new), `answers.ts`, `router.ts`           | Adds up the results, sample answers, route              |
| `apps/mobile/src/components/Answers.tsx`, `Results.tsx`                    | Both groups in the form and in the results              |
| `apps/mobile/src/components/Donut.tsx` (new), `app/report.tsx` (new)       | Ring, report screen                                     |
| `apps/mobile/src/app/_layout.tsx`, `day/[scheduleId].tsx`, `(tabs)/my.tsx` | Title and ways to the report                            |
| `packages/domain/test/answers.test.ts`, `report.test.ts` (new)             | Tests of the rules                                      |
| `apps/web/test/report.test.ts` (new), `answers.test.ts`, `results.test.ts` | Tests of the server                                     |
| `README.md`, `content.ts`, the design document                             | Copy                                                    |

---

### Task 1: Domain rules

**Interfaces, in `answers.ts`:**

- `IMPRESSION_GROUPS = [{ id: "look", name: "첫인상" }, { id: "charm", name: "매력" }] as const`, and `type ImpressionGroup = "charm" | "look"`
- `IMPRESSIONS` has the 25 entries of the table, in its order, as `{ about, group, id, now, text }`. `about` is `"both"` or a `Gender`. `now` is the present tense, only for the answer form. `text` is the past tense, as today.
- `impressionsAbout(gender: Gender, group: ImpressionGroup)` gives the 9 entries of a list. Everything that shows a choice of phrases uses it.
- `answerError(input, about: Gender)` gets the gender of the other person. A phrase that is not in the lists for this gender is as wrong as an unknown one: "답을 다시 확인해 주세요."
- `MAX_IMPRESSIONS = 3` is now the limit for each group. `answerError` returns "첫인상은 3개까지 고를 수 있어요." or "매력은 3개까지 고를 수 있어요.", for the first group that has too many.

**Interfaces, in `report.ts`:**

```ts
interface ReportItem {
  count: number;
  id: ImpressionId;
  percent: number;
  top: boolean;
}
interface ReportGroup {
  id: ImpressionGroup;
  items: ReportItem[];
}
function impressionReport(received: ReadonlyArray<readonly ImpressionId[]>): {
  conversations: number;
  givers: number;
  groups: ReportGroup[];
};
function ringParts(counts: readonly number[]): Array<{ from: number; to: number }>;
```

- `received` has one entry for each conversation, also an empty one. `givers` counts the entries that are not empty.
- `groups` always has both groups in the order of `IMPRESSION_GROUPS`. `items` has only phrases with a count above 0, by count and then by the order of `IMPRESSIONS`. `top` is true for each item with the highest count of its group.
- `ringParts` gives the angles in degrees, clockwise from the top. The first `from` is 0 and the last `to` is exactly 360.

- [ ] **Step 1:** Write the tests:
  - `impressionsAbout` gives 9 phrases for each gender and group, all 25 IDs are different, and every `now` differs from its `text`.
  - `coolSmile` about a woman and `prettySmile` about a man are refused, and `looks` passes for both. The existing tests of `answerError` get the second argument.
  - No phrase passes, and 3 of each group pass together. 4 of `look` and 4 of `charm` give the two messages, and 4 of both give the one for "첫인상".
  - 9 conversations in which 5 gave `looks` and 3 gave `style`: 56 and 33 percent, `top` only for `looks`. 29 of 200 is 15 percent.
  - A tie: the order of the list, and `top` for both. All 9 with the same count: 9 times `top`.
  - No conversation gives 0, 0 and two empty groups. A conversation without impressions counts in `conversations` only, and lowers the percentages.
  - `ringParts([1])` is 0 to 360, `ringParts([2, 1, 1])` is 0, 180, 270 and 360, `ringParts([1, 1, 1])` ends at exactly 360, and `ringParts([])` is empty.
- [ ] **Step 2:** Run `pnpm --filter @hanbakwi/domain test`. Expected: FAIL.
- [ ] **Step 3:** Implement, and run the command again. Expected: PASS.
- [ ] **Step 4:** Commit `feat(domain): group the impressions and rank the received ones`.

### Task 2: Report on the server

**Interfaces:**

- `loadReport(db: Db, user: User, scheduleId: string | null, now: number): ImpressionReport` in `apps/web/src/server/report.ts`
- In `api.ts`:

  ```ts
  interface ImpressionReport {
    conversations: number;
    givers: number;
    groups: ReportGroup[];
    /** Null for all meetups. */
    meetup: { startsAt: number; title: string } | null;
    /** The number of meetups in this report. */
    meetups: number;
  }
  ```

- It calls `resultsOf` for each meetup with a paid order of the member, and gives the `impressions` of all `people` to `impressionReport`. A meetup without results or without `people` does not count in `meetups`. No other query reads the answers.
- For one meetup, it answers 404 `notFound` without a paid order, as `requireOrder` does, and 409 `notReleased` "아직 결과가 공개되지 않았어요." when `resultsOf` is null. For all meetups it never fails: without results, all numbers are 0.
- Routes `GET /report` and `GET /days/:id/report`. Both read the clock again after the settlement, as `GET /days/:id` does. Client: `report(scheduleId: string | null)`.
- `addSampleAnswer`: a sample person with an odd number gives `["looks", "comfortable"]`, so that one tester sees both groups.

- `sendAnswer` calls `answerError` with the other gender of the author.

- [ ] **Step 1:** Change the tests that expect `["comfortable"]` from a sample person in `answers.test.ts` and `results.test.ts`. Write `apps/web/test/report.test.ts`:
  - Three conversations of one member with different impressions: the numbers of both routes, with a conversation without an answer in the denominator.
  - 1 ms before the release, the report of the meetup gives `notReleased`, and the report of all meetups is the same as before any answer. At the release both have the numbers.
  - A connection that was marked as wrong, and a conversation that the member answered with `neverMet`, do not count, also when the other person gave impressions. A `neverMet` of the other person gives the same report as no answer.
  - A man who sends `coolSmile` about a woman gets 400 `answerInput`, and nothing is written. The same phrase from a woman about a man is saved.
  - Two meetups of the same member: `/report` adds them up and `meetups` is 2, and each report of one meetup has only its own numbers.
  - A meetup of somebody else and an unknown one give 404. A member who paid but did not check in, a meetup that was never started and an `evening` meetup give `notReleased`. Without a login it is 401.
  - No answer contains a name, a phone number, a choice, a note, a connection ID or a member number.
  - The contact limit of 24 hours does not change the report.
- [ ] **Step 2:** Run `pnpm --filter @hanbakwi/web test`. Expected: FAIL.
- [ ] **Step 3:** Implement, and run the command again. Expected: PASS.
- [ ] **Step 4:** Commit `feat(web): add the report about received impressions`.

### Task 3: App

- [ ] **Step 1:** In the answer form, show one block for each group, with the phrases of `impressionsAbout` for the gender of the other person and their texts of `now`: "첫인상 (최대 3개)" and "매력 (최대 3개)". Below the second one: "마음에 드는 표현이 없으면 고르지 않아도 돼요." The existing condition `locked || (!on && full)` stays, and `full` is counted for the group of the chip. A chosen chip can therefore still be removed, and an unclear send still locks both groups. The text about the visibility becomes "결과가 공개되면 상대가 선택, 첫인상과 매력을 볼 수 있어요.", and the one in the confirmation "결과가 공개되면 상대가 내 선택, 첫인상과 매력을 볼 수 있어요. 메모는 나만 볼 수 있어요."
- [ ] **Step 2:** In the results, a row shows "상대가 남긴 첫인상" and "상대가 꼽은 매력", each only when it has a phrase, and "남긴 첫인상과 매력이 없어요." without any. The note about the 24 hours says "받은 첫인상과 매력은 계속 볼 수 있어요."
- [ ] **Step 3:** Add `Donut.tsx` with `Donut({ children, label, parts })`, where a part has `color`, `from` and `to`. The screen gives `ringParts` the counts of the first 5 items and, when there are more, the sum of the others. It draws with plain views: for each part, from the last to the first, a disc from 0 to `to` made of two half circles, then a white line of 2 points at each border, and a white disc in the middle. One part has no line. A border next to a part whose outer arc is shorter than 8 points has no line either, because the line would hide a small part of a long report. It is one image for a screen reader, with `label` as its text.
- [ ] **Step 4:** Add the screen `app/report.tsx` with the title "나의 매력 보고서" and an optional parameter `scheduleId`. It uses `SignInGate` and `useLoad`. The content has the key `${me?.id} ${scheduleId ? "day " + scheduleId : "all"}`, as on the day screen, because `useLoad` keeps the old data when a load fails, and the numbers of another meetup or member must not stay.
  - Top: "모든 모임", or the title and the date of the meetup. The headline is "{name}님은 “{look}” · “{charm}”로 기억되고 있어요", with one phrase when only one group has some, and "외 N개" after the quotation marks for a tie. The particle is "로", also after "개". Below it: "모임 N회" (only for all meetups), "대화 N번", and "인상을 남긴 분 N명" for one meetup or "인상을 받은 대화 N번" for all.
  - One card for each group, "상대가 본 나의 첫인상" and "상대가 꼽은 나의 매력": the donut with the first phrase and its percentage in the middle, with `maxFontSizeMultiplier={1.2}` because the hole has a fixed size and the rows repeat both at full size, then a row for each received phrase with a color mark, the text, a bar and the percentage. A row with `top` says "가장 많이 받았어요".
  - The cards say once: "나눈 대화 중 이 표현을 받은 비율이에요. 한 대화에서 여러 개를 받을 수 있어서 합이 100%를 넘을 수 있어요."
  - A card without phrases says "아직 받은 첫인상이 없어요." or "아직 받은 매력이 없어요.", without a donut.
  - "나를 표현한 말": every received phrase of both groups as a chip that cannot be pressed, with the `top` ones emphasized.
  - With 0 conversations, the screen only says "아직 결과가 공개된 대화가 없어요." With conversations but no phrase, it says "아직 받은 첫인상과 매력이 없어요."
- [ ] **Step 5:** The day screen gets the button "이번 모임 보고서 보기" below the results, when `people` is not empty. The "마이" tab gets the row "나의 매력 보고서" with "받은 첫인상과 매력", below "내 프로필".
- [ ] **Step 6:** Run `pnpm typecheck`. Expected: PASS. Commit `feat(mobile): show the report about received impressions`.

### Task 4: Copy and checks

- [ ] **Step 1:** Change the copy that this change makes wrong:
  - `content.ts`, FAQ "마음에 든 사람과는 어떻게 이어지나요?": "받은 첫인상을" becomes "받은 첫인상과 매력을"
  - `README.md`: the row "Answer", the text about the ready meetup and the sample people, and one sentence about the report
  - The design document: the 25 phrases with both tenses and the lists for men and women, the limit for each group, the rule about phrases on the appearance, answer (d) of the first table, "Release", "App", and "Sample data" (a sample person with an odd number gives one phrase of each group), each with the date and as requested
- [ ] **Step 2:** Run `pnpm typecheck`, `pnpm test`, `pnpm build`, the app bundle for iOS and Android as in `.github/workflows/ci.yml`, and `trunk check --all --no-fix --ci`. Expected: all exit with 0.
- [ ] **Step 3:** In browsers with a new database, a man and a woman see different lists and answer with phrases of both groups, and the man also connects to sample number 1 or 3. After the release, open the report from the day screen and from the "마이" tab. Compare the numbers with the results.
- [ ] **Step 4:** Take screenshots at a width of 320 and 390 points: one phrase, a tie of two, 5 and 9 phrases in a group, one empty group, no conversation, and one phrase with 1 of 450 in a long report. Repeat the one with 9 phrases with the largest text of the system. Check the ring, the text in its middle and the rows.
- [ ] **Step 5:** Commit `docs: describe the two groups of impressions and the report`.
