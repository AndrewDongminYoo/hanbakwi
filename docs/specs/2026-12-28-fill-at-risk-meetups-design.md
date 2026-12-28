# Fill at-risk meetups: design

Status: approved on 2026-12-28.

Items marked **(call)** are choices made while writing this document. They were not requested, and they can be changed.

## Intent

A meetup is cancelled at 20:00 KST on the day before it starts if it has fewer than 6 men or fewer than 6 women.
The most important job of the operator is to prevent that.
The operator looks at the number of applicants per gender 3 to 5 days before the start.
If one gender is short, the operator sends a discount offer to people who attended before.

This project adds an operator page to find these meetups and send the offer, and a push notification to the app to receive it.

## Goals

1. The operator sees every meetup that is 3 to 5 days away and short of men or women, without a search.
2. The operator sends a discount for one meetup to suitable past attendees in one flow.
3. A member receives the offer on a physical Android phone, taps it, and pays the discounted price.
4. The operator sees how many offers led to an application.

## Non-goals

- Automatic sending, or a score that predicts cancellation. The operator reads the counts and decides.
- Meetup creation and editing, sales statistics, review moderation, member management.
- Text messages, email, and real payment.
- Operator accounts and roles.
- Push for existing notifications (confirmation, free seat, match). They stay in the in-app list.
- Changes to the app's general look.

## Failure conditions

The project fails if any of these is true, even if everything else works:

- At the time of sending, a member gets an offer for a meetup that they cannot apply for.
- A member gets an advertising message without consent.
- The page reports a message as delivered when only the push service accepted it.
- A visitor without the operator password can read a member's name or send an offer.

## Rules

Put these rules in `packages/domain` with the current time as an argument, as for the existing rules.

### At-risk meetup

A schedule is at risk when all of these are true:

- its state is `open`
- `daysUntil(startsAt, now)` is 3, 4 or 5 (Korean calendar days)
- at least one gender has fewer applicants than `MIN_PER_GENDER`

Sort by start time, earliest first.
A schedule for which an offer was sent stays on the list until its confirmation deadline, so that the operator can see the result **(call)**.

### Recipients

The operator selects one short gender of one schedule.
A user is a recipient when all of these are true:

- the user has that gender
- the user has a `paid` order for a `confirmed` schedule that has ended
- `blockReason` returns null for the user and the schedule, so age, restriction, an existing application and free seats are already checked
- the user agreed to advertising messages
- the user has not received an offer for this schedule

Sort by the most recent attendance.
All recipients are selected at first, and the operator can deselect people **(call)**.

The server calculates the recipients again when the operator sends.
It skips people who no longer qualify and returns the number skipped.

There can be more recipients than free seats.
An offer does not reserve a seat: the first member to pay gets it, as for the waitlist, and the message says so **(call)**.
The confirm screen shows the number of free seats next to the number of recipients.

The operator can send again to people who have no offer yet, until the confirmation deadline, while that gender is still short **(call)**.
There is no limit on offers for different schedules to the same member **(call)**.

### Offer price

An offer is a coupon that is valid for one schedule, for one member, and until the confirmation deadline of that schedule.
The operator types a whole percentage from 5 to 50; the first value is 20 **(call)**.

The percentage applies to the list price.
It does not stack with the early-bird price or a promotion; the member pays the lower of the two:

```plaintext
offer price     = listPrice - floor(listPrice * percent / 100)
coupon discount = max(0, current price - offer price)
```

Example: list price 49,000, early-bird price 39,000.
A 20% offer gives 39,200, so the member pays 39,000 and the discount is 0.
A 30% offer gives 34,300, so the discount is 4,700.

The early-bird price can end after the offer is sent and before the member pays.
For this reason the message and the confirm screen promise the offer price as a maximum ("39,200원 이하"), not the current price.

The server refuses to send an offer that gives no discount against the price without the early bird (the promotion price, or the list price when there is no promotion) **(call)**.
An offer that gives no discount today only because of the early bird is allowed, and the page tells the operator.

Other coupons keep their current calculation.
An offer that gives no discount must not be consumed by an order **(call)**.
Credit applies after the coupon, as now.

An expired offer, or an offer for another schedule, is refused with the existing `coupon` error.
It does not appear in the coupon list of the apply screen for another schedule.
No refund makes an offer usable again: a member gets a full refund only 14 or more days before the start, and an automatic cancellation happens when the offer expires.

### Advertising consent

- Add one consent, "혜택 알림 받기", off by default, on the My screen of the web site and the app.
- Store the time of consent. A member can withdraw at any time, and that takes effect for the next send.
- The title of the message starts with `(광고)`, and the message says where to turn it off.
- The server refuses to send from 21:00 to 08:00 KST.

These rules follow the usual Korean practice for advertising messages. They are not a legal review **(call)**.

## Operator page

Location: `/admin` in `apps/web`. Design it for a desktop browser first **(call)**. Use the existing styles.

### Access

Anybody can sign in with the phone number of any member who signed up in this demo, so a role on a member account protects nothing.

- `ADMIN_PASSWORD` is an environment variable with at least 16 characters.
- When it is not set, `/admin` and every `/api/admin/*` route answer 404. There is no default value.
- A correct password creates an operator session of 12 hours in an `HttpOnly`, `SameSite=Strict` cookie. It is separate from the member session.
- Each `/api/admin/*` route checks the operator session itself. The check on the page is not sufficient.
- Compare the password in constant time, and limit repeated attempts.

### Screens

1. **At-risk list.** For each schedule: title, start time, days left, men and women as `taken / 6 needed / capacity`, the time left until confirmation, and offers sent with the applications they produced. Mark the short gender with text, not only with color. When nothing is at risk, say so.
2. **Offer.** For the selected gender: the recipient list, the percentage, and the message. The list shows name, birth-year band and last attendance. It never shows a phone number. Above the list, show how many past attendees were left out because they did not consent.
3. **Confirm.** The number of people, how many of them have a registered device, the maximum price that they will pay, and the final text. After the send, show the counts described in "Delivery".

The message has a default text with the meetup title, the date, the maximum price and the first-come rule.
The operator can edit it, up to 200 characters.

## Delivery

An offer always goes to the in-app list. Push is an additional channel.

1. In one transaction, create the coupon, the in-app notification and the offer record for each recipient.
2. After the commit, send the push messages through the Expo push service, at most 100 per request.
3. Store the result of each message.

A push failure does not undo the offer.
Do not retry automatically **(call)**.
A repeated click must not send twice; a unique (schedule, member) pair in the database guarantees it.

The operator page shows these counts with these meanings:

| Count     | Meaning                                                            |
| --------- | ------------------------------------------------------------------ |
| 제안      | Offer and coupon created                                           |
| 푸시 접수 | The push service accepted the message. This does not mean arrival. |
| 푸시 실패 | The push service or the network refused the message                |
| 기기 없음 | The member has no registered device                                |
| 신청      | The member applied after the offer and the order is still paid     |

An application counts even if the member paid the early-bird price or used another coupon, because the goal is to fill the meetup.

Sample members have no device, so they count as "기기 없음".
They also get no in-app notification, because the server creates notifications only for real members. Keep that behavior.
Their consent comes from the sample data, because nobody can sign in as them.

### Devices

- A push token belongs to an app installation, not to a member. Registering a token for a member removes it from the previous member.
- Sign-out removes the token of that installation.
- When the push service answers `DeviceNotRegistered`, delete that token.

## App

- Add `expo-notifications`. Remote push needs a development build of the app.
- Ask for the notification permission when the member turns on "혜택 알림 받기", not at the first start **(call)**. If the system permission is refused, keep the consent and explain that offers appear only in the app.
- Create the Android notification channel before the permission request.
- A tap on the push opens the meetup screen. It must work when the app is in the foreground, in the background, and closed.
- The same offer in the in-app list opens the same screen.
- On the apply screen, the offer is selected first when it gives a lower price than the other coupons. Show its label and expiry.
- If the offer expired, the meetup screen still opens, and the normal price applies.

The web site shows the same offer in the notification list and in the apply sheet.

## Data

The database has no migrations: the schema is created once, with sample data.
Add a schema version. When an old file is opened, stop with a message that names the `reset-data` command. Do not delete the file automatically **(call)**.

Sample data needs these additions, because the current data contains almost no at-risk meetup in the window:

- one schedule 4 days away with enough men and too few women
- one schedule 4 days away with enough women and too few men
- one ended, confirmed schedule with sample attendees of both genders, some with consent and some without

A new member already gets one ended meetup, so a new member who turns on consent becomes a recipient.
At least one at-risk schedule for each gender must accept a wide range of birth years, so that this works for most test accounts.

## External preparation

Push needs these items. A person must create them; the code cannot.

| Item                                                                            | Needed for |
| ------------------------------------------------------------------------------- | ---------- |
| Expo project ID                                                                 | both       |
| Firebase project with an Android app `dev.hanbakwi.app`, `google-services.json` | Android    |
| FCM V1 service account key, uploaded to Expo                                    | Android    |
| Paid Apple Developer team and an APNs key                                       | iPhone     |

Do not commit the service account key or `google-services.json` **(call)**.
Without these files, the build, the tests and the in-app offer must still work; only push is missing.

## Order of work

1. Install the current app, unchanged, on the Android phone against the local server.
2. Prove one push from the Expo service to that phone.
3. Domain rules, server and tests.
4. Operator page.
5. Consent, offer and tap handling in the app and the web site.

Step 2 comes early because it is the largest unknown.
If the external items are not ready, steps 3 to 5 continue without push, and the work is not done until the phone check passes.

## Done when

- `pnpm test`, `pnpm typecheck` and `pnpm build` pass. Tests cover the 3-day and 5-day limits, every recipient condition, the two price examples, expiry, the 21:00 and 08:00 limits, a repeated send, a push failure, and access without the operator session.
- On the physical Android phone: a member turns on consent, the operator sends an offer, the push is seen on the phone, the tap opens the meetup from a closed app, and the order shows the discounted price.
- The operator page then shows one application for that offer, and the number of women or men increased by one.

The iPhone check is separate work, because it needs the Apple items above. The code must not block it.

## Left to the builder

Names, table layout, component structure, page layout, and the exact wording of screens, within the rules above and the existing Korean tone.
