# Fill At-Risk Meetups Implementation Plan

> **For agentic workers:** Implement this plan task-by-task; `/pr-loop <this file>` takes it from brief to PR. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An operator finds meetups that are short of men or women 3 to 5 days ahead and sends past attendees a discount, which arrives as a push on a physical Android phone.

**Architecture:** The rules are pure functions in `packages/domain`. The server adds an operator session, an offer (a coupon bound to one schedule) and a push sender that runs after the commit. The operator pages are server-rendered in `apps/web`; the app registers a push token that is bound to the member's session.

**Tech Stack:** TypeScript, Node 24 (`node:sqlite`, `node:test`), Next.js 16, Expo 58, `expo-notifications`, Expo push service.

**Spec:** `docs/specs/2026-12-28-fill-at-risk-meetups-design.md`

## Global Constraints

- Node.js 24 or later. The only new dependency is `expo-notifications` in `apps/mobile`.
- Rules live in `packages/domain`, take the current time as an argument, and do no I/O.
- Text for users is Korean in the existing tone. Code, comments and documents are English.
- At risk: state `open`, 3 to 5 Korean calendar days away, fewer than 6 of a gender.
- Offer percentage: a whole number from 5 to 50, first value 20, applied to the list price. It never stacks with another price reduction.
- An offer expires at `confirmationDeadline(startsAt)`.
- No advertising from 21:00 to 08:00 KST, and none without consent.
- Message: at most 200 characters, title starts with `(광고)`.
- `ADMIN_PASSWORD`: at least 16 characters, no default. Without it, `/admin` and `/api/admin/*` answer 404.
- Never commit `google-services.json`, a service account key, or an `.env.local` file.
- Do not call an accepted push "delivered" in any text.
- Read the guide in `apps/web/node_modules/next/dist/docs/` before writing Next.js code (`apps/web/AGENTS.md`).
- Before each commit, run `trunk fmt <changed files>` and `trunk check --no-fix <changed files>`.

## Review Focus

1. More than 20 recipients: the send must work. `texts()` in `apps/web/src/server/router.ts` refuses lists over 20. (Task 4)
2. The app was open before the offer arrived: the apply screen must show the offer, not the coupons loaded earlier. (Task 6)
3. A member signed out, or another member signed in on the same phone: the phone must not get the first member's advertising. (Task 3)
4. The operator edits the text and then changes the percentage: the text can promise the old price. The page must warn before the send. (Task 5)
5. The push service is slow or returns something that is not JSON: the send must end within the timeout, keep the offers, and report the pushes as failed. (Task 4)

## Files

| File                                                       | Responsibility                                                |
| ---------------------------------------------------------- | ------------------------------------------------------------- |
| `packages/domain/src/offers.ts` (new)                      | At-risk rule, sending hours, message text, coupon choice      |
| `packages/domain/src/booking.ts`, `types.ts`, `api.ts`     | Offer price in the quote, coupon fields, API types and client |
| `apps/web/src/server/db.ts`, `seed.ts`                     | Schema, schema version, sample data                           |
| `apps/web/src/server/admin.ts` (new)                       | Operator password and session                                 |
| `apps/web/src/server/offers.ts` (new)                      | At-risk list, recipients, offer creation, counts              |
| `apps/web/src/server/push.ts` (new)                        | Expo push request and its result                              |
| `apps/web/src/server/router.ts`, `service.ts`              | Routes, consent, devices, coupon loading                      |
| `apps/web/src/app/admin/**`, `components/Admin*.tsx`       | Operator pages                                                |
| `apps/mobile/app.config.ts` (new), `src/lib/push.ts` (new) | Push configuration, permission, token, tap                    |
| `apps/web/test/app.ts` (new)                               | Test harness moved out of `api.test.ts`                       |

---

### Task 1: Run the current app on the phone and prove one push

**Files:**

- Create: `apps/mobile/app.config.ts`, `apps/mobile/src/lib/push.ts`
- Modify: `apps/mobile/package.json`, `pnpm-lock.yaml`, `.gitignore`

**Interfaces:**

- Produces: `getPushToken(): Promise<string | null>` in `src/lib/push.ts`. It never throws; it returns null on the web, without permission, without a project ID, or when registration fails.
- Produces: `requestPushPermission(): Promise<boolean>` in the same file.
- Produces: the Android channel ID `"offers"`.

- [ ] **Step 1: Install the unchanged app**

Connect the phone by USB and start `pnpm dev:web`. Then, from `apps/mobile`:

```bash
adb reverse tcp:3000 tcp:3000
EXPO_PUBLIC_API_URL=http://localhost:3000 pnpm exec expo run:android --device
```

Expected: the app opens on the phone, a new member can sign in, and the home tab lists meetups. A debug build is required, because a release build refuses plain HTTP.
Then run `git status --short`. Revert any change that the command made to `package.json`.

- [ ] **Step 2: Ignore the private files**

Add `.env*.local` and `google-services.json` to the root `.gitignore`.
Run: `git check-ignore apps/mobile/google-services.json apps/mobile/.env.local apps/web/.env.local`
Expected: all three paths are printed.

- [ ] **Step 3: Add the library and the configuration**

Run: `pnpm --filter @hanbakwi/mobile exec expo install expo-notifications`

`app.config.ts` receives the values of `app.json` and adds, from the environment:

- the `expo-notifications` plugin
- `android.googleServicesFile` from `GOOGLE_SERVICES_FILE`, only when it is set
- `extra.eas.projectId` from `EAS_PROJECT_ID`, only when it is set

- [ ] **Step 4: Implement `src/lib/push.ts`**

Check each call against the types of the installed `expo-notifications` version.

- `requestPushPermission` creates the channel `"offers"` before it asks. If the permission is refused and cannot be asked again, it returns false without a prompt.
- `getPushToken` does not prompt. It passes the project ID from `expo-constants`.
- The foreground handler shows the banner and the list entry and plays the sound; without the sound, Android does not show the banner.

- [ ] **Step 5: Check that the app works without the external files**

Run: `pnpm typecheck && pnpm --filter @hanbakwi/mobile exec expo export --platform ios --platform android --output-dir dist`
Expected: both pass with neither environment variable set. Git ignores `dist/`.

- [ ] **Step 6: Commit**

```bash
git add .gitignore pnpm-lock.yaml apps/mobile/package.json apps/mobile/app.config.ts apps/mobile/src/lib/push.ts
git commit -m "feat(mobile): add push registration"
```

- [ ] **Step 7: Prove one push (needs the external items)**

Put `EAS_PROJECT_ID` and `GOOGLE_SERVICES_FILE=./google-services.json` in `apps/mobile/.env.local`, and upload the FCM V1 key to Expo. Rebuild as in step 1.
Print the token with a temporary button or log that is not committed, and send one message with Expo's push tool.
Expected: the notification is seen on the phone.
If the items do not exist yet, write "push not proven" in the progress report and continue with Task 2. Task 7 stays blocked.

---

### Task 2: Domain rules

**Files:**

- Create: `packages/domain/src/offers.ts`, `packages/domain/test/offers.test.ts`
- Modify: `packages/domain/src/booking.ts`, `packages/domain/src/types.ts`, `packages/domain/src/index.ts`
- Modify: the callers that build a `Coupon` or call `quotePayment`

**Interfaces:**

- `types.ts`: `Coupon` gains `scheduleId: string | null` and `expiresAt: number | null`. A coupon with a `scheduleId` is an offer.
- `booking.ts`:
  - `offerPrice(listPrice: number, percent: number): number`
  - `quotePayment(price: number, coupon: Coupon | null, creditBalance: number, listPrice?: number): Payment`; `listPrice` defaults to `price`
- `offers.ts`:
  - `OFFER_PERCENT = { initial: 20, max: 50, min: 5 }`, `OFFER_TEXT_MAX = 200`
  - `shortGenders(s: Schedule): Gender[]`
  - `isAtRisk(s: Schedule, now: number): boolean`
  - `isOfferPercent(value: number): boolean`
  - `canSendAds(now: number): boolean`
  - `defaultOfferText(input: { maxPrice: number; startsAt: number; title: string }): string`
  - `usableCoupons(coupons: readonly Coupon[], scheduleId: string, now: number): Coupon[]`
  - `bestCoupon(coupons: readonly Coupon[], price: number, listPrice: number): Coupon | null`: the coupon with the largest discount, or null when none gives a discount
  - `meetupIdFromPush(data: unknown): string | null`

- [ ] **Step 1: Write the failing tests** in `test/offers.test.ts`, with a `schedule()` factory like the one in `domain.test.ts` and `NOW` at 12:00 KST

```ts
test("at risk: 3 to 5 Korean days ahead, open, and short of one gender", () => {
  const at = (days: number, over = {}) =>
    schedule({ startsAt: kstTime(TODAY + days, 19), taken: { female: 5, male: 6 }, ...over });
  assert.deepEqual(
    [2, 3, 4, 5, 6].map((d) => isAtRisk(at(d), NOW)),
    [false, true, true, true, false]
  );
  assert.equal(isAtRisk(at(4, { taken: { female: 6, male: 6 } }), NOW), false);
  assert.equal(isAtRisk(at(4, { state: "confirmed" }), NOW), false);
  assert.deepEqual(shortGenders(at(4)), ["female"]);
  assert.deepEqual(shortGenders(at(4, { taken: { female: 5, male: 5 } })), ["male", "female"]);
});

test("an offer applies to the list price and does not stack", () => {
  const offer = (percent: number) => ({
    expiresAt: NOW + 1,
    id: "o",
    label: "",
    percent,
    scheduleId: "s",
  });
  assert.equal(offerPrice(49000, 20), 39200);
  assert.equal(quotePayment(39000, offer(20), 0, 49000).couponDiscount, 0);
  assert.equal(quotePayment(39000, offer(30), 0, 49000).couponDiscount, 4700);
  assert.equal(quotePayment(39000, offer(30), 10000, 49000).cash, 24300);
});

test("advertising stops from 21:00 to 08:00 KST", () => {
  const send = (hour: number, minute = 0) => canSendAds(kstTime(TODAY, hour, minute));
  assert.deepEqual([send(7, 59), send(8), send(20, 59), send(21)], [false, true, true, false]);
});

test("the percentage is a whole number from 5 to 50", () => {
  assert.deepEqual([4, 5, 50, 51, 20.5, NaN].map(isOfferPercent), [
    false,
    true,
    true,
    false,
    false,
    false,
  ]);
});

test("the default text names the meetup, the maximum price and the first-come rule", () => {
  const text = defaultOfferText({ maxPrice: 39200, startsAt: NOW, title: "광화문 모임" });
  assert.match(text, /광화문 모임/);
  assert.match(text, /39,200원 이하/);
  assert.match(text, /먼저 결제한 분/);
  assert.ok(text.length <= OFFER_TEXT_MAX);
});
```

Add these tests in the same style:

- `usableCoupons` drops an offer for another schedule and an offer with `expiresAt === NOW`, and keeps a normal coupon.
- `bestCoupon(…, 39000, 49000)` with a normal 10% coupon returns the normal coupon against a 20% offer and the offer against a 30% offer; with only the 20% offer it returns null.
- `meetupIdFromPush` returns `"m17"` for `{ meetupId: "m17" }` and null for `null`, `{}`, `{ meetupId: 3 }` and `{ meetupId: "../login" }`.

- [ ] **Step 2: Run them.** Run: `pnpm --filter @hanbakwi/domain test`. Expected: FAIL, the exports do not exist.
- [ ] **Step 3: Implement the functions** with the signatures above. `meetupIdFromPush` accepts only `/^[\w-]+$/`. Update the existing `Coupon` literals in the domain tests, and add the two new columns as `NULL` in `loadCoupons` so that types hold until Task 3.
- [ ] **Step 4: Run them.** Run: `pnpm test && pnpm typecheck`. Expected: PASS, and no existing assertion changed.
- [ ] **Step 5: Commit.** `git commit -m "feat(domain): add the at-risk and offer rules"`

---

### Task 3: Schema, sample data, consent, devices and offer coupons

**Files:**

- Create: `apps/web/test/app.ts`, `apps/web/test/offers.test.ts`
- Modify: `apps/web/src/server/{db,seed,auth,service,router}.ts`, `packages/domain/src/api.ts`, `apps/web/test/api.test.ts`

**Interfaces:**

- Consumes: Task 2.
- Schema, with `PRAGMA user_version = 1`:
  - `users.ad_consent_at INTEGER`
  - `coupons.schedule_id TEXT REFERENCES schedules(id)`, `coupons.expires_at INTEGER`
  - `offers (id TEXT PRIMARY KEY, schedule_id, user_id, coupon_id, created_at INTEGER NOT NULL, push TEXT NOT NULL CHECK (push IN ('accepted','failed','none')), UNIQUE (schedule_id, user_id))`, with foreign keys
  - `push_tokens (token TEXT PRIMARY KEY, user_id NOT NULL REFERENCES users(id), session_hash NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE)`
  - `admin_sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL)` and `admin_failures (at INTEGER NOT NULL)`
- Domain client: `setAdConsent(on: boolean)` → `PUT` or `DELETE /ad-consent`; `registerDevice(token: string)` → `POST /devices`. `Me` gains `adConsentAt: number | null`.
- Test harness: `app()` moves unchanged from `api.test.ts` to `test/app.ts`, with `START` and `consents`.

- [ ] **Step 1: Move the harness.** Run: `pnpm --filter @hanbakwi/web test`. Expected: PASS with the same number of tests.
- [ ] **Step 2: Write the failing tests** in `test/offers.test.ts`

| Test                                                    | Assertions                                                                                                                                                                                                  |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "an old database file names the reset command"          | A temporary file with a `users` table and `user_version` 0 makes `openDb` throw `/reset-data/`, and the file still exists                                                                                   |
| "sample data has one at-risk meetup per gender"         | At `START`, `m17` is 4 days away with 9 men and 4 women; `m18` is 4 days away with 4 men and 9 women                                                                                                        |
| "consent is off at first and can be withdrawn"          | `me.adConsentAt` is null, then `START` after `PUT`, then null after `DELETE`; without sign-in, 401                                                                                                          |
| "a push token follows the installation and its session" | A registers token T, B registers T: one row, owned by B. B signs out: no row. A malformed token answers 400                                                                                                 |
| "an offer works for one schedule until its deadline"    | With a 30% offer row for `m18`: `quote` at 49,000 list and 39,000 early gives `couponDiscount` 4,700; for another schedule 409 `coupon`; at the deadline it is not in `me.coupons`, and `quote` answers 409 |
| "an offer without a discount is not consumed"           | With a 20% offer at the early price: the order succeeds with `couponDiscount` 0, and the offer is still in `me.coupons`                                                                                     |

- [ ] **Step 3: Run them.** Expected: FAIL.
- [ ] **Step 4: Implement**
  - `openDb`: when `users` exists and `user_version` is not 1, throw an `Error` that says to stop the server and run `pnpm --filter @hanbakwi/web reset-data`.
  - `seed.ts`: append to the end of `MEETUPS`, so that existing IDs do not move. `m17`: program `theme`, region `samseong`, price `[49000, 35000]`, slot `{ at: [4, 19], free: [3, 8] }`. `m18`: program `theme`, region `gwanghwamun`, price `[49000, 35000]`, early 10000, slot `{ at: [4, 20], free: [8, 3], born: [1970, 2007] }`. Titles must not contain `성수`, because a search test counts it.
  - `seed.ts`: one `confirmed` schedule of `m01`, 7 days ago, 10 sample people per gender. Sample people have consent, except every third one.
  - `loadCoupons(db, userId, now)` returns the new columns and skips expired rows. `quote` treats an offer for another schedule as unusable and passes the list price to `quotePayment`. `createOrder` marks an offer as used only when its discount is above 0.
  - `registerDevice` accepts `/^(Expo|Exponent)PushToken\[[\w-]+\]$/` and replaces the owner and session of an existing token.
  - Export from `service.ts` what Task 4 needs: `all`, `one`, `run`, `loadMeetup`, `loadSchedule`, `loadPenalties`, `notify`, `SCHEDULE_SQL`. Export `hash` from `auth.ts`.
- [ ] **Step 5: Run them.** Run: `pnpm test && pnpm typecheck`. Expected: PASS.
- [ ] **Step 6: Commit.** `git commit -m "feat(web): add consent, devices and offer coupons"`

---

### Task 4: Operator session, recipients and sending

**Files:**

- Create: `apps/web/src/server/{admin,offers,push}.ts`, `apps/web/test/admin.test.ts`
- Modify: `apps/web/src/server/router.ts`, `packages/domain/src/api.ts`, `apps/web/test/app.ts`

**Interfaces:**

- `admin.ts`: `ADMIN_COOKIE = "hanbakwi_admin"`, `ADMIN_HOURS = 12`, `adminEnabled(): boolean`, `adminLogin(db, password: string, now): string` (the token), `adminLogout(db, token: string | null): void`, `isAdmin(db, token: string | null | undefined, now): boolean`
- `push.ts`:

```ts
export interface PushMessage {
  body: string;
  channelId: "offers";
  data: { meetupId: string };
  title: string;
  to: string;
}
export type PushResult = "accepted" | "failed" | "unregistered";
/** One result per message, in the same order. Never rejects. */
export type SendPush = (messages: PushMessage[]) => Promise<PushResult[]>;
export const createSendPush: (fetcher: typeof fetch) => SendPush;
```

- `api.ts` types:

```ts
export interface OfferCounts {
  accepted: number;
  applied: number;
  failed: number;
  noDevice: number;
  offered: number;
}
export interface AdminSchedule {
  capacity: PerGender<number>;
  daysLeft: number;
  deadline: number;
  id: string;
  meetupId: string;
  offers: OfferCounts;
  short: Gender[];
  startsAt: number;
  taken: PerGender<number>;
  title: string;
}
export interface OfferRecipient {
  birthBand: string;
  hasDevice: boolean;
  id: string;
  lastAttendedAt: number;
  name: string;
}
export interface OfferDraft {
  currentPrice: number;
  freeSeats: number;
  gender: Gender;
  listPrice: number;
  recipients: OfferRecipient[];
  regularPrice: number;
  schedule: AdminSchedule;
  withoutConsent: number;
}
export interface OfferInput {
  gender: Gender;
  percent: number;
  scheduleId: string;
  text: string;
  userIds: string[];
}
export type OfferResult = Omit<OfferCounts, "applied"> & { skipped: number };
```

- `offers.ts`: `listAtRisk(db, now): AdminSchedule[]`, `offerDraft(db, scheduleId, gender, now): OfferDraft`, `sendOffers(db, input: OfferInput, now, send: SendPush): Promise<OfferResult>`
- Client: `adminLogin(password)`, `adminLogout()`, `sendOffers(input)` → `POST /admin/login`, `/admin/logout`, `/admin/offers`. The pages read the list and the draft on the server, so there are no `GET` routes for them.
- `handle(request, db, now, sendPush = createSendPush(fetch))`

- [ ] **Step 1: Extend the harness.** `app()` records push messages in `a.pushes` through a fake `SendPush` whose result a test can set, and `a.operator()` signs in and returns a `cookie` header that `call` accepts. Set `process.env.ADMIN_PASSWORD` in `admin.test.ts`.
- [ ] **Step 2: Write the failing tests** in `admin.test.ts`

| Test                                             | Assertions                                                                                                                                                                                                                                                           |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "without a password every operator route is 404" | Unset, and set to 15 characters: `/admin/login` and `/admin/offers` answer 404                                                                                                                                                                                       |
| "operator session"                               | Wrong password 401. Correct: cookie with `HttpOnly`, `SameSite=Strict`, `Max-Age=43200`, and the token is not in the body. `/admin/offers` answers 401 without the cookie, with a member's bearer token only, and after 12 hours                                     |
| "five wrong passwords pause the sign-in"         | The sixth attempt in 15 minutes answers 429, also with the correct password; 15 minutes later it works                                                                                                                                                               |
| "each recipient condition"                       | A consenting woman who attended is a recipient of `m17`. Not a recipient, one case each: no consent (then `withoutConsent` is 1 higher), male, no ended meetup, already applied, restricted, already offered. For `m18`, a man born in 1960 is not a recipient       |
| "the list"                                       | `m17` and `m18` are listed, earliest first. After an offer, `m17` is still listed 1 day before the start and not after the deadline. Without an offer it is not listed 2 days before                                                                                 |
| "sending creates the offer once"                 | Two parallel sends for the same people: the `offered` values add up to the number of people, `skipped` holds the rest, and each member has one coupon and one notification that starts with `(광고)` and ends with where to turn it off                              |
| "sending is refused"                             | At 21:00 and 07:59: 409 `adHours`. 4 and 51 percent: 400. `female` for `m18`: 409 `notShort`. An offer not below the regular price (add a schedule with a promotion of 30%): 409 `noDiscount`. Empty text or 201 characters: 400. In every case, no offer row exists |
| "more than 20 recipients"                        | 25 consenting members who attended: `offered` is 25                                                                                                                                                                                                                  |
| "counts"                                         | One member with an accepted push, one failed, one without a device: 1, 1, 1. A purchase at the early price makes `applied` 1; its cancellation makes it 0                                                                                                            |
| "unregistered devices are deleted"               | Result `unregistered`: the token row is gone, and the offer counts as failed                                                                                                                                                                                         |
| "no phone number leaves the server"              | The JSON of the draft and the list contains no `010` followed by 8 digits                                                                                                                                                                                            |
| `createSendPush`                                 | 101 messages make 2 requests. A rejected fetch, status 500, and a body that is not JSON each give `failed` for that request only. A ticket error `DeviceNotRegistered` gives `unregistered`                                                                          |

- [ ] **Step 3: Run them.** Expected: FAIL.
- [ ] **Step 4: Implement `admin.ts`.** Compare SHA-256 digests with `timingSafeEqual`. Store a failure outside a transaction. Log one warning when the password is set but too short.
- [ ] **Step 5: Implement `push.ts`.** Endpoint `https://exp.host/--/api/v2/push/send`, 100 messages per request, `AbortSignal.timeout(10_000)`.
- [ ] **Step 6: Implement `offers.ts`**
  - "Ended" is `starts_at + duration_minutes * 60_000 <= now`.
  - The regular price is `loadSchedule(db, id, startsAt).price[gender]`: at the start time, the early bird is over.
  - A send is allowed when the schedule is on the list, the state is `open`, the deadline has not passed, and the gender is short.
  - Calculate the recipients again inside the transaction, then create the coupon, the notification and the offer.
  - Create the offer with `push = 'failed'` when the member has a device, and change it to `accepted` after the answer. A crash between the two then reports a failure, not a success.
  - Send only to tokens whose session has not expired. With several devices, one accepted message is enough.
  - The server adds the `(광고)` title and the line about turning it off. The operator's text does not contain them.
- [ ] **Step 7: Add the routes.** `handle` awaits the handler. Read `userIds` with its own validator, at most 500 IDs. Use a cookie path of `/`, because the pages and the API have different prefixes.
- [ ] **Step 8: Run everything.** Run: `pnpm test && pnpm typecheck`. Expected: PASS.
- [ ] **Step 9: Commit.** `git commit -m "feat(web): send discount offers for at-risk meetups"`

---

### Task 5: Operator pages

**Files:**

- Create: `apps/web/src/app/admin/page.tsx`, `apps/web/src/app/admin/offers/[scheduleId]/[gender]/page.tsx`, `apps/web/src/components/{AdminLogin,OfferForm}.tsx`
- Modify: `apps/web/src/server/session.ts`, `apps/web/src/app/globals.css`, `README.md`

**Interfaces:**

- Consumes: `listAtRisk`, `offerDraft`, `api.adminLogin`, `api.adminLogout`, `api.sendOffers`, `offerPrice`, `defaultOfferText`, `canSendAds`, `OFFER_PERCENT`, `OFFER_TEXT_MAX`.
- Produces: `adminContext(): Promise<{ db: Db; now: number; signedIn: boolean }>` in `session.ts`. It calls `notFound()` when `adminEnabled()` is false.

- [ ] **Step 1: Build `/admin`.** Without a session it shows the password form. With one, it shows the at-risk table from the spec, one "할인 보내기" link per short gender, the five counts with their Korean names, and "지금은 인원이 부족한 모임이 없어요." when the list is empty. Set `robots: { index: false }`.
- [ ] **Step 2: Build the offer page.** It redirects to `/admin` without a session. `OfferForm` has the recipients with checkboxes, the percentage, the text and a confirm sheet with the content from the spec.
  - The text follows the percentage until the operator edits it.
  - When the final text does not contain `formatWon(offerPrice(listPrice, percent))`, the confirm sheet warns that the promised price is missing.
  - When the current price is not above the offer price but the regular price is, it says that the offer gives no discount until the early bird ends.
  - Outside the sending hours, the button is disabled and the page says when sending is possible.
  - The send button is disabled while a request runs. The result shows the counts and the number skipped.
- [ ] **Step 3: Document it.** In `README.md`: how to set `ADMIN_PASSWORD` in `apps/web/.env.local`, the push setup from Task 1, that an old database needs `reset-data`, and one row for offers in the rules table.
- [ ] **Step 4: Verify in a browser** with `pnpm dev:web`, after `pnpm typecheck && pnpm build` passes
  - Without `ADMIN_PASSWORD`, `/admin` answers 404: `curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/admin`.
  - With it: sign in, open the offer for women in `m17`, change the percentage after an edit (the warning appears), send, and read the counts.
  - The page works with the keyboard only, and at 1280 px and 390 px width.
- [ ] **Step 5: Commit.** `git commit -m "feat(web): add the operator pages"`

---

### Task 6: Consent, offer and tap for members

**Files:**

- Modify: `apps/mobile/src/lib/{push,session}.ts*`, `apps/mobile/src/app/_layout.tsx`, `apps/mobile/src/app/(tabs)/my.tsx`, `apps/mobile/src/app/apply/[scheduleId].tsx`
- Modify: `apps/web/src/app/mypage/page.tsx`, `apps/web/src/components/{MyActions,SchedulePanel}.tsx`

**Interfaces:**

- Consumes: `requestPushPermission`, `getPushToken`, `api.setAdConsent`, `api.registerDevice`, `usableCoupons`, `bestCoupon`, `meetupIdFromPush`.
- Produces: `usePushTap(): void` in `push.ts`, called from a component inside `SessionProvider`.

- [ ] **Step 1: Consent.** Add the "혜택 알림 받기" switch to both My screens. In the app, turning it on stores the consent first and then asks for the permission. When the permission is refused, the consent stays, and the screen says that offers appear only in the app.
- [ ] **Step 2: Registration.** In the app, register the token after consent, after sign-in, and at the start, when the member has consent and the permission exists. A failure is silent and never blocks the sign-in.
- [ ] **Step 3: Tap.** `usePushTap` opens `/meetup/[id]` from `meetupIdFromPush`. It waits until the root navigation is ready, handles each response once, and covers the foreground, background and closed cases. In the app's notification list, an entry with a `meetupId` opens the same screen.
- [ ] **Step 4: Apply screens.** List `usableCoupons` only. Until the member chooses, select `bestCoupon` from the current coupons, not from a value stored when the screen opened. The app calls `refresh()` when the apply screen gets the focus, and again after a refused quote. Show an offer as label, percentage and expiry; My shows offers for all schedules in the same way.
- [ ] **Step 5: Verify**
  - Run: `pnpm test && pnpm typecheck && pnpm build`, and the export command from Task 1 step 5. Expected: PASS.
  - Web: with an offer for `m18` sent to a test member, the apply sheet selects it only when it is cheaper than the 10% first-meetup coupon.
  - App on the phone: leave it open on the home tab, send an offer, open the meetup, and apply. The offer is listed without a restart.
- [ ] **Step 6: Commit.** `git commit -m "feat: let members receive and use offers"`

---

### Task 7: Check the whole flow on the Android phone

Needs the external items and a send between 08:00 and 21:00 KST.

- [ ] **Step 1:** Run `pnpm --filter @hanbakwi/web reset-data`, start the server, and install the app as in Task 1 with the `.env.local` file. First look at `apps/web/.data` and tell the owner if it holds data to keep.
- [ ] **Step 2:** Sign in on the phone as a new woman, turn on "혜택 알림 받기" and allow notifications.
- [ ] **Step 3:** Close the app from the recent apps. Send a 20% offer for `m17` to her from `/admin`.
- [ ] **Step 4:** Check on the phone: the notification is seen, a tap opens `m17` from the closed app, and the order costs 28,000 won or less.
- [ ] **Step 5:** Check on `/admin`: 푸시 접수 1, 신청 1, and women went from 4 to 5.
- [ ] **Step 6:** Repeat with new members, because a member gets one offer per schedule: one tap with the app in the foreground and one in the background. Then sign in as a new man, turn on the consent, sign out, and send him an offer for `m18`. The phone stays silent, and the page counts him as 기기 없음.
- [ ] **Step 7:** Run the full gate: `pnpm test`, `pnpm typecheck`, `pnpm build`, `trunk check --all --no-fix`. Report the build that is left on the phone.
