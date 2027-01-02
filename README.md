# Hanbakwi (한바퀴)

A demo of a rotation-dating booking service: a Next.js site and an Expo app that share one API and one set of rules.
The people, meetups and reviews are fictional.

There are no real payments, text messages or identity checks.
An operator can check documents, but only the sample documents of this project, so a check proves nothing about a real person.

## Layout

```log
packages/domain   Types, rules and the typed API client. No React, no I/O.
apps/web          Next.js site and the API (`/api/*`), stored in SQLite (`node:sqlite`).
apps/mobile       Expo Router app. It uses the same API with a bearer token.
```

Every rule lives in `packages/domain` and takes the current time as an argument.
The server checks eligibility, price, seats and refunds again. The clients only display them.

## Run

Node.js 24 or later and pnpm are required.

```bash
pnpm install
pnpm dev:web      # http://localhost:3000
pnpm dev:mobile   # needs the web server; press i, a or w
```

The app finds the API on the computer that runs Metro, port 3000.
Set `EXPO_PUBLIC_API_URL` to use another address.

The login screen shows the code because no message is sent.
Anybody can sign in as anybody this way, so the server refuses every login unless `DEMO_AUTH=1` is set.
`dev:web` sets it and listens on the local network, because the app needs to reach it.
For a production build, `pnpm --filter @hanbakwi/web start:demo` sets it and listens on this computer only, and `start` leaves it off.
Never set it on a public server.

Sample dates are relative to the first start.
To create them again, stop the server and run `pnpm --filter @hanbakwi/web reset-data`.
Each new member gets one evening meetup that has just ended, so that picks and contacts can be tried at once.

### Operator page

`/admin` lists the meetups that are 3 to 5 days away and short of men or women, and sends past attendees a discount.
It needs its own password, because anybody can sign in as a member.
Put `ADMIN_PASSWORD`, with at least 16 characters, in `apps/web/.env.local`.
Without it, the page and its API answer 404.

`/admin` also lists the meetups of today, from 30 minutes before the start until the end, or until the results open when it has rounds.
The venue screen of a meetup shows the check-in code, and its button starts the first round.
After that, the clock of the server moves to the next round every 10 minutes.
After the last round, press "모두 퇴장했어요" there when everybody has left, and the results open 10 minutes later.
This is possible for 50 minutes and cannot be undone.
Without it, the results open 1 hour after the last round.

A member who paid but did not check in gets a no-show record after the end.
A meetup with rounds that nobody started gives no records.
The evening program has no rounds and no such exception, so show its code at every meetup.
Without `ADMIN_PASSWORD` nobody can check in.

To try it, apply to "홍대 바로 시작 클래식" with a man and a woman.
It needs no document check.
It starts 30 minutes after the data was created, with four sample people whom the start checks in.
During a round, scan the personal QR code of the other person or type their number.
Both then see the profile of the other until the round ends, somebody ends the conversation, or somebody marks the number as wrong.
While they are connected, both see the same three topics.
After each conversation, open "답하기" on the day screen and send a choice, phrases about the first impression ("첫인상") and the charm ("매력"), and a private note.
Men and women have separate lists of phrases, and the list depends on the person whom the answer is about.
Nobody can answer after the results open, and a note is deleted 30 days after the end.
One tester can type the number of a sample person.
A sample person with an odd number chooses the member and gives one phrase of each group, and one with an even number does not.
After the last round, confirm the exit on the venue screen and wait 10 minutes.
The day screen then shows who chose whom, the impressions that you received, and for 24 hours the contact of a mutual choice.
From there, "이번 모임 보고서 보기" opens a report that adds up the received phrases, and "나의 매력 보고서" in the "마이" tab does the same for all meetups.

A Cupid asks a person from the results for the contact, for a simulated 30,000 KRW.
To try it alone, answer "여기까지 할게요" to the sample people with the numbers 1 and 2, because a mutual choice allows a Cupid only after 24 hours.
After the release, press "큐피드 보내기" in the results for both.
Number 1 accepts at once, and "큐피드" in the "마이" tab shows the contact.
Number 2 never answers, so the amount comes back as credit after 7 days.
To see this without a week of waiting, run this in the repository root, and open the "마이" tab again:

```bash
node -e 'const { DatabaseSync } = require("node:sqlite"); const db = new DatabaseSync("apps/web/.data/hanbakwi.db"); console.log(db.prepare("UPDATE cupids SET sent_at = sent_at - 7 * 86400000 WHERE accepted_at IS NULL AND returned_at IS NULL").run().changes)'
```

It moves the send of every open Cupid back by 7 days and prints their number.
A sample person never sends a Cupid, so use a second account to receive one.

An old database stops the server with a message that names `reset-data`.

### Document checks

A member can prove the marital status, the job and the education with a document.
Most meetups need the check of the marital status before an application, and an operator must approve it, so they need `ADMIN_PASSWORD`.
Two dates need no check: "홍대 바로 시작 클래식" and the ended evening meetup of each new member.
The column `required_checks` of `schedules` holds the list for each date, and its default is the marital status.

Never upload a real document.
The app and the server accept only the files in `apps/web/public/samples`, and the server neither stores nor logs another file.
An operator and the member can read a submitted document until the decision, a withdrawal, or 7 days. Then it is deleted.

To try it:

1. Open `/samples` on the site, and download a file or show its QR code on another screen.
2. In the app, open "마이", then "인증", and choose the file or scan the code. The camera sends only the code and no photo.
3. Open `/admin/checks`, enter what the document shows, and approve or reject it.

| Result            | Document                                                                                            |
| ----------------- | --------------------------------------------------------------------------------------------------- |
| Approval          | "가족관계증명서 · 배우자 없음", or the one with the same job group or level that the member entered |
| Married           | "가족관계증명서 · 배우자 있음"                                                                      |
| Different content | One with another job group or level                                                                 |
| Wrong type        | One for another fact                                                                                |
| Unreadable        | "내용을 읽을 수 없는 서류"                                                                          |

Other members see "인증 완료" for a checked fact and "본인 입력" for the others.
They never see the company, the school, the exact job, or a rejection.

#### Dates for certain job groups

A date can name the job groups that can take part, separately for men and women, in the columns `jobs_male` and `jobs_female` of `schedules`.
A gender with a condition also needs the check of the job.
Two sample meetups have one: "삼성 의료·법률 전문직 모임" only for the men, and "광화문 공무원·교사 모임" for both.

To try the first one, sign up as a man of "의료·보건", get the approval for "가족관계증명서 · 배우자 없음" and "재직증명서 · 간호사", and apply.
A man of another group sees why an application is not possible, and nobody asks him for a document.

`node scripts/make-samples.ts` in `apps/web` draws the samples again with the installed Chrome.
This changes their bytes, so commit the files and the list together, and update the app and the server at the same time.

### Screen capture

The app blocks screenshots and screen recordings of all its screens while a meetup of the member is in progress.
This starts when the check-in opens, 30 minutes before the start, and ends at most about 35 seconds after the meetup.
Without a network, it ends when the app reaches the server again.
The browser preview cannot block a capture.
On Android 14 and later, the system tells the member that the app detected an allowed screenshot.
The app does nothing with it, and `expo-screen-capture` has no switch for this message.

The package has native code, so an older development build stops with an error and must be built again.
Run this in `apps/mobile`, because an existing native folder does not get the blocked permission without the first command:

```bash
pnpm exec expo prebuild --no-clean
pnpm exec expo run:android --device   # or run:ios
```

The first command also changes the script `ios` in `package.json`. Discard this change.

### Push notifications

Push needs a development build on a phone, an Expo project and, for Android, a Firebase project:

1. Add an Android app `dev.hanbakwi.app` to the Firebase project and save its `google-services.json` in `apps/mobile`.
2. Upload an FCM V1 service account key to the Expo project. The Android credentials of `dev.hanbakwi.app` there also need a keystore; without one, the push service answered `InvalidCredentials` although the key was uploaded.
3. Put `EAS_PROJECT_ID` and `GOOGLE_SERVICES_FILE=./google-services.json` in `apps/mobile/.env.local`.
4. Run `pnpm exec expo run:android --device` in `apps/mobile`.

Push on an iPhone also needs a paid Apple Developer team, an APNs key in the Expo project, and `IOS_PUSH=1` in the same file.

Git ignores these files. Without them everything else works, and an offer appears in the app's notification list only.

## Check

```bash
pnpm test
pnpm typecheck
pnpm build
```

## Rules

| Rule            | Value                                                                                                                                                                                                                                                                                                |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Refund          | 100% until 14 days before, 70% for 7 to 13 days, 50% for 5 to 6 days, then 0%. Counted in Korean calendar days.                                                                                                                                                                                      |
| Coupon, credit  | Restored on a full refund. On a partial refund the same percentage comes back as credit.                                                                                                                                                                                                             |
| Change          | Until 4 days before. 90% of the payment becomes credit.                                                                                                                                                                                                                                              |
| Early bird      | Ends exactly 4 days before the start.                                                                                                                                                                                                                                                                |
| Confirmation    | 20:00 on the day before, with at least 6 people of each gender. Otherwise cancelled with a full refund.                                                                                                                                                                                              |
| Same-day cancel | First a warning, then 14 days. Within 4 hours of the start: 14 days, then 30.                                                                                                                                                                                                                        |
| No-show, late   | 30 days, then 90. Late: 7, 14 and 21 days from the third time, permanent from the sixth. No cancel after check-in.                                                                                                                                                                                   |
| Waitlist        | Everybody waiting is told together. The first to pay gets the seat.                                                                                                                                                                                                                                  |
| Offer           | 5 to 50% of the list price for one meetup, until 20:00 on the day before. The lower of this and the current price applies.                                                                                                                                                                           |
| Document check  | Marital status by default for each date, job and education optional. 7 days to review, then the document is deleted. A new value loses its check, and it cannot change while a paid meetup needs it. A date can also be open only for certain job groups with a check, separately for men and women. |
| Advertising     | Only with consent, and never from 21:00 to 08:00.                                                                                                                                                                                                                                                    |
| Attendee list   | Birth-year band, job group and its check only, for members. The people are refreshed daily at 20:00, the job group and its check are current.                                                                                                                                                        |
| Invite          | The friend gets a 20% coupon at once, the inviter after the friend's first payment. A full refund takes an unused one back.                                                                                                                                                                          |
| Profile         | App only. The introduction (300 characters) and the ideal type (100) are visible only while connected, not in the results. A Cupid also shows the sender's to the receiver, until the accept or the deadline.                                                                                        |
| Check-in        | App only, from 30 minutes before the start. The code changes every 30 seconds, and 5 wrong codes block for 5 minutes.                                                                                                                                                                                |
| Answer          | App only, until the results open. One choice, up to 3 phrases of each group and a private note for each conversation.                                                                                                                                                                                |
| Matching        | App only. Contacts only if mutual. Rounds: results after the exit, contacts for 24 hours. Evening: picks after the end. A Cupid can also open contacts, with its own limit below.                                                                                                                    |
| Cupid           | App only. 30,000 KRW, until 30 days after the release. 7 days to answer, then contacts for 7 days or the price as credit.                                                                                                                                                                            |

These values were chosen for the demo: at most 3 picks and a 24-hour pick window for the evening program, 3 wrong typed numbers before only a scan connects, "closing soon" at 3 seats or fewer, and the card price being the lowest price that can still be booked.
