# Member Profile Implementation Plan

> **For agentic workers:** Implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A member writes, edits and previews a self-introduction and an ideal type in the app, and nobody else can read them until connections exist.

**Architecture:** One pure module in `packages/domain` cleans the text, checks it, and builds the card that another person sees. The server stores the text in its own table and refuses the card of every other member. The app uses the same card function for its preview, so the preview and the later view of a partner cannot differ.

**Tech Stack:** TypeScript, Node 24 (`node:sqlite`, `node:test`), Expo Router. No new dependency.

**Spec:** issue #3, and the sections "Connection" and "Order of work" of `docs/specs/2026-12-29-meetup-day-flow-design.md`

## Decisions

The issue names the two parts of the profile but not their rules.
These values are choices made for this plan **(call)**:

- `introduction` has at most 300 characters and `idealType` at most 100. An emoji counts as one or more code points.
- Both parts are optional. Saving both empty deletes the profile, so a member can withdraw it.
- The card shows the birth-year band, the job group and the two texts. It never contains the name, the phone number or the user ID.
- The text is refused when it contains a Korean mobile number, or the member's own name of 3 or more characters. A shorter name is often part of a normal word. This stops mistakes; it does not stop a person who tries to avoid it.
- The app has the form. The web site has none, as for the rest of the meetup-day flow.
- Sample people get no profile now. Nobody can open one before issue #4, which adds sample data for the new flow.

## Global Constraints

- Rules live in `packages/domain` and do no I/O. The server checks again, and the client only displays.
- Text for users is Korean in the existing tone. Code, comments and documents are English.
- Raise `SCHEMA_VERSION`. There are no migrations.
- The API reads a body only for POST, so saving uses POST.
- A refusal must be the same for a member who exists and one who does not.
- Before each commit, run `trunk fmt <changed files>` and `trunk check --no-fix <changed files>`.

## Review Focus

1. A phone number written with spaces, dots, full-width digits or `+82` is refused, not only `010-1234-5678`. (Task 1)
2. Normal numbers, such as "2019년에 10km를 50분에", are accepted. (Task 1)
3. A text of 300 emoji is accepted, although it has 600 UTF-16 units. (Tasks 1 and 2)
4. The screen gains focus again, or a save fails: the text that the member typed stays. (Task 3)
5. The answer to another member contains no part of the profile in any existing route. (Task 2)
6. Another member signs in while the profile screen is open: the form must not keep the text of the first member. (Task 3)

## Files

| File                                                                          | Responsibility                           |
| ----------------------------------------------------------------------------- | ---------------------------------------- |
| `packages/domain/src/profile.ts` (new)                                        | Limits, cleaning, checks and the card    |
| `packages/domain/src/api.ts`, `index.ts`                                      | Client methods and the export            |
| `apps/web/src/server/db.ts`                                                   | Table `profiles`, schema version 2       |
| `apps/web/src/server/profiles.ts` (new)                                       | Load, save and the access rule           |
| `apps/web/src/server/router.ts`                                               | Three routes                             |
| `apps/mobile/src/components/ProfileCard.tsx` (new)                            | The card, reused by the connected screen |
| `apps/mobile/src/app/profile.tsx` (new)                                       | Form and preview                         |
| `apps/mobile/src/app/_layout.tsx`, `(tabs)/my.tsx`                            | Screen title and the link                |
| `packages/domain/test/profile.test.ts`, `apps/web/test/profile.test.ts` (new) | Tests                                    |
| `README.md`                                                                   | One row in the rules table               |

---

### Task 1: Domain rules

**Interfaces:**

- Produces: `interface Profile { idealType: string; introduction: string }`
- Produces: `PROFILE_LIMITS = { idealType: 100, introduction: 300 }`
- Produces: `profileLength(text: string): number`, the number of code points after cleaning
- Produces: `cleanProfile(input: Profile): Profile`
- Produces: `profileError(input: Profile, name: string): string | null`, a Korean message or null
- Produces: `interface ProfileCard { birthBand: string; idealType: string; introduction: string; jobGroup: string }`
- Produces: `toProfileCard(member: { birthYear: number; jobGroup: string }, profile: Profile): ProfileCard`

- [x] **Step 1:** Write `packages/domain/test/profile.test.ts`: trimming, `\r\n`, more than one empty line in sequence, 300 and 301 characters, 100 and 101 characters, 300 emoji, each phone spelling of Review Focus 1, the accepted text of Review Focus 2, the own name with and without spaces, a name of 2 characters, and the exact keys of the card.
- [x] **Step 2:** Run `pnpm --filter @hanbakwi/domain test`. Expected: FAIL, because the exports do not exist.
- [x] **Step 3:** Implement `profile.ts`. Normalize with NFKC and remove separators only for the checks. Never change what the member wrote beyond the cleaning.
- [x] **Step 4:** Run the command again. Expected: PASS.

### Task 2: Server

**Interfaces:**

- Consumes: Task 1
- Produces: `loadProfile(db: Db, userId: string): Profile`, with empty texts when there is no row
- Produces: `saveProfile(db: Db, user: User, input: Profile): Profile`
- Produces: `profileCard(db: Db, viewer: User, memberId: string): ProfileCard`. Issue #4 extends its condition with the current connection.
- Produces: `GET /profile`, `POST /profile`, `GET /profiles/:id`, and the client methods `profile()` and `saveProfile(input)`

- [x] **Step 1:** Write `apps/web/test/profile.test.ts`: write, read and edit; delete with two empty texts; a visitor gets 401 on the three routes; a text over the limit, a phone number and a wrong type get 400 and keep the saved text; 300 emoji are saved; the own card equals `toProfileCard`; another member and an unknown ID get the same 404 body; the text appears in no answer of `/matches`, `/me` and the roster for a person of the same meetup.
- [x] **Step 2:** Run `pnpm --filter @hanbakwi/web test`. Expected: FAIL with 404 for the new routes.
- [x] **Step 3:** Implement the table, `profiles.ts` and the routes. Give `text()` in `router.ts` an optional maximum, because its limit of 200 UTF-16 units is too low here.
- [x] **Step 4:** Run the command again. Expected: PASS.

### Task 3: App

- [x] **Step 1:** Add `ProfileCard.tsx` and `profile.tsx`: two multi-line fields with a counter, the message of `profileError`, "미리보기" in a `Sheet`, and "저장하기". The form takes its first values from the server once, so a reload does not replace the typed text.
- [x] **Step 2:** Add the screen title "내 프로필" in `_layout.tsx` and a `NavRow` in `my.tsx`.
- [x] **Step 3:** Add the README row.
- [x] **Step 4:** Run `pnpm typecheck`, `pnpm test`, `pnpm build`, the app bundle for iOS and Android, and `trunk check --all --no-fix`. Expected: all exit with 0.
- [x] **Step 5:** In the web preview of the app, write, preview, save, reload and edit a profile, and try a phone number.
