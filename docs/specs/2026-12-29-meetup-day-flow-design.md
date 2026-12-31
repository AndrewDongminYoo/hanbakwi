# Meetup-day flow: design

Status: approved on 2026-12-29.

Items marked **(call)** are choices made while writing this document. They were not requested, and they can be changed.
A mark on a sentence that introduces a section, a list or a table covers all of it, except a decision that the text names as requested.

## Intent

Today the app knows nothing about the meetup itself.
A member pays, the meetup takes place, and after the scheduled end the member picks up to 3 people from a numbered list.
The rules for late arrival and no-show exist, but nothing records an arrival.

This project adds the day of the meetup: check-in at the venue, 10-minute rounds, a connection between the two people at one table, and a choice at the moment when that connection ends.
A member then decides about a person directly after the conversation, and not from a list of numbers hours later.

## Answers to issue #2

| Question                                                                     | Answer                                                                                                                                                                                                                                                                             |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| (a) Do the current picks stay, or do connections replace them?               | Connections replace them for `classic`, `restart` and `theme`. Each person chooses when a connection ends. `evening` has no one-to-one conversation and keeps the current picks. See "Programs" and "Choice, impressions and note".                                                |
| (b) Who starts and ends a round?                                             | The operator starts the first round once. After that, the server clock ends each round and starts the next one every 10 minutes. See "Rounds".                                                                                                                                     |
| (c) What if a phone is offline, a person is late, or the numbers are uneven? | One working phone connects both people, and two offline phones cannot connect. A late person joins from the next round. A person without a partner rests. See "Offline phones", "Arrival" and "Tables and rests".                                                                  |
| (d) Which first impressions exist, and how long are notes kept?              | Changed on 2026-12-30, as requested: fixed positive phrases in two groups, with 9 in each group for men and for women, and at most 3 of each group per person. A note is kept for 30 days after the end, and its author can delete it earlier. See "Choice, impressions and note". |
| (e) What does the check-in QR code contain, and who scans it?                | The schedule ID and a 6-digit code that changes every 30 seconds, and no personal data. The operator page shows it at the venue, and the member scans it or types the digits. See "Check-in".                                                                                      |

## Goals

1. A member checks in at the venue, and the server records the arrival time.
2. Two people at one table see each other's profile during their round, and lose it when the round ends.
3. Each of them decides about the other person when the connection ends, without knowing the other decision.
4. The whole flow works without camera permission, and it still works when one of the two phones is offline.

## Non-goals

- The content of the profile (issue #3) and the list of conversation topics (issue #5).
- Cupid (issue #8). Added on 2026-12-31: it has its own design, `docs/specs/2026-12-31-cupid-design.md`. Changed on 2026-12-30, as requested: how impressions are shown is now in "Release".
- The layout of the results screen (issue #9). Changed on 2026-12-30: "Release" fixes what it shows and when.
- Offline synchronization, or a connection that is added after its round **(call)**.
- Pause, extension or restart of a round by the operator **(call)**.
- Check-in by the operator for a member without a working phone **(call)**. That member can sign in on another phone.
- Rounds and connections in the web site **(call)**. As for the current picks, a member uses the app.

## Failure conditions

The project fails if any of these is true, even if everything else works:

- The server returns a member's profile to a person who is not connected to that member now, or a phone shows it longer than the delay in "Privacy limit" allows. Added on 2026-12-31: the only exception is the profile of the sender of a Cupid. See "Privacy limit".
- In a rotation meetup, a name, a phone number, a choice or an impression is visible to the other person before the release. Changed on 2026-12-30, as requested: the release is no longer 10 minutes after the end. See "Release".
- A note is returned to anybody except the account that wrote it.
- A member who checked in on time gets a penalty, or anybody gets a no-show record for a rotation meetup that the operator never started.
- The flow cannot continue without camera permission.

## Rules

Put these rules in `packages/domain` with the current time as an argument, as for the existing rules.
The server enforces them, and the clients only display the result.

The server has no background job: `settle` in `apps/web/src/server/service.ts` runs before a request.
For this reason the current round, the automatic end of a connection, the end of the meetup and the release are calculated from the time, and are never the result of a timer **(call)**.

Each request that changes something in this flow reads the server time inside its transaction, after the request body was read **(call)**.
All time limits for these requests use that time.
Today `route.ts` takes the time before `handle` in `router.ts` reads the body, so a slow body could pass a limit that is already over.

### Programs

The programs differ **(call)**:

| Program                       | Check-in | Rounds, connections, impressions, notes | Choice                                                      |
| ----------------------------- | -------- | --------------------------------------- | ----------------------------------------------------------- |
| `classic`, `restart`, `theme` | yes      | yes                                     | When a connection ends, without a limit                     |
| `evening`                     | yes      | no                                      | The current picks: at most 3, in the 24 hours after the end |

In `evening`, three people face three people and the tables change every 30 minutes, so there is no moment at which one conversation ends.
Its picks keep their current behavior: check-in is not a condition for them, and a mutual pick shows the contacts at once.
The 10-minute wait does not apply to `evening`.

This document calls the other three the rotation programs.
The server refuses the old picks for them, and `matchSession` no longer returns the list of people that the picks use.
The attendee summary (birth-year band and job group) does not change.

### Check-in

The operator page at the venue shows a QR code, and the member scans it in the app.
This was requested.
The details below are **(call)**.

- The QR code contains the schedule ID and a 6-digit code. It contains no personal data.
- The code changes every 30 seconds. The server calculates it from a secret of the schedule and the time, and the secret never leaves the server.
- The server accepts the current code and the one before it, because a scan and typing take time.
- A member who does not scan opens the meetup in the app and types the 6 digits.
- Check-in needs a `paid` order for this schedule, and the schedule must be `confirmed`.
- Check-in opens 30 minutes before the scheduled start and closes at the end of the meetup. A rotation meetup that was not started closes at `startsAt + durationMinutes`.
- The arrival time is the time of the server. A second check-in changes nothing and returns the first result.
- After 5 wrong codes in 5 minutes, the server refuses more attempts of that member for that schedule until 5 minutes have passed. A failed attempt must be stored even when the request is refused.

A person at the venue can send the code to a friend, and it works for up to one minute.
This design accepts that limit: a friend who checks in this way but is absent gets no no-show record.

Today a member can cancel an order until the scheduled start (`requireActive` in `service.ts`).
After check-in, the server refuses the cancellation **(call)**.
The order view (`toOrderView` in `service.ts`) then returns `cancel: null` and `cancelWarning: null`, so that the app and the web site do not offer a cancellation that always fails **(call)**.
The refund at that point is 0% in any case, and a cancellation would leave a gap in the numbers below.

### Member numbers

Check-in to a rotation meetup gives a member number **(call)**:

- Numbers start at 1 for each gender, in the order of check-in. The screen shows the gender and the number, for example "여성 3번".
- A number is fixed for the meetup and is never given to another person.
- A typed number always means a person of the other gender in the same meetup.

The `seat` in `service.ts` cannot be this number.
It is only the position in a list of paid orders, so it moves when an order before it is cancelled.
It stays in use for `evening`, where the list is shown only after the end and no order can be cancelled any more.

The largest number is never more than the number of paid applicants of that gender, because a checked-in member cannot cancel.

### Arrival

The existing rule in `packages/domain/src/penalties.ts` applies: more than 5 minutes after the scheduled start is late, and no arrival is a no-show.
The other statements are **(call)**.

- Lateness always uses the scheduled start, not the operator's start. A delay by the operator does not excuse a late person, and does not make anybody late.
- A person who checks in takes part from the first round that starts after the check-in. Therefore a late person joins from the next round, and a late person who arrives before the operator's start still joins in round 1.
- A person who arrives during the last round is late, but has no conversation.
- At check-in, the app tells a late person that the arrival counts as late.

Penalties are written once for each meetup, by the first request after its end, in one transaction that also marks the schedule as done.
A late record has the check-in time, and a no-show record has the end time of the meetup.
After that mark, no request writes an arrival penalty for this meetup again.

No arrival penalty is written in these cases:

- The operator never started the rotation meetup.
- The person is a sample person.
- The meetup is the one that each new member gets, already ended. See "Sample data".

There is no exception for an `evening` meetup without any check-in: each person who paid is then a no-show.
The operator must therefore show the code at every `evening` meetup.
On a server without `ADMIN_PASSWORD` no check-in is possible, so everybody who paid for an `evening` meetup gets a no-show record, and the first one restricts a member for 30 days.

### Rounds

The operator starts the first round once, and after that the clock of the server moves to the next round every 10 minutes.
This was requested.
The details below are **(call)**.

- The operator can start from the scheduled start until `startsAt + durationMinutes`, when at least one man and one woman are present. Nobody can buy or cancel after the scheduled start, so the applicants no longer change.
- The start cannot be undone. A second click returns the first start time.
- The number of rounds is the larger of the paid applicants of the two genders at the start. People who are absent count, because they can still arrive.
- Round `r` starts at `startedAt + (r - 1) * 10 minutes` and ends when round `r + 1` starts. At that exact time, the old round is over.
- The walk to the next table is part of the 10 minutes. There is no break.
- The end of a round ends all of its connections.

The end of a meetup is therefore:

```plaintext
rotation = startedAt + rounds * 10 minutes
evening  = startsAt + durationMinutes
```

With 6 people of each gender, a rotation meetup lasts 60 minutes, although the page of the meetup says 120.
With 12, it lasts 120 minutes, which is the whole duration: there is no spare time, and a late start means a late end.
The operator page shows the calculated end before the start is confirmed.

When the operator never starts, there are no rounds, no connections, no results and no arrival penalties.
From `startsAt + durationMinutes`, the app shows that the meetup was not started and has no result.
Refunds for such a meetup are outside this design.

`matchSession` in `service.ts` calculates the end as `startsAt + durationMinutes` today, and the matching screens of the app and the web site use its `endsAt` for their tabs.
For a rotation meetup it must return the calculated end after the start, and the scheduled value before it.
The attendance query in `apps/web/src/server/offers.ts` does not change: it keeps the scheduled duration, and a paid order still counts as an attendance.
A no-show gets no offer during the restriction, because `blockReason` refuses a restricted member there.

### Tables and rests

The plan is the same for every meetup and needs no random value **(call)**.
There are as many tables as rounds, with the numbers 1 to `rounds`.
Women stay at the table with their own number.
Men move to the next table in each round, and from the last table to table 1.

```plaintext
table of woman w         = w
table of man m, round r  = ((m - 1 + r - 1) mod rounds) + 1
```

When everybody is present from round 1, each man meets each woman exactly once.
A person whose partner does not exist, or has not arrived, rests at that table for that round.

Example for 3 men and 2 women, with 3 rounds:

| Round | Table 1        | Table 2        | Table 3     |
| ----- | -------------- | -------------- | ----------- |
| 1     | man 1, woman 1 | man 2, woman 2 | man 3 rests |
| 2     | man 3, woman 1 | man 1, woman 2 | man 2 rests |
| 3     | man 2, woman 1 | man 3, woman 2 | man 1 rests |

A late person gets the next free number and takes the place of that number in the plan.
The plan of the other people does not change.

### Connection

These rules are **(call)**.

One of the two people scans the personal QR code of the other, or types the number of the other.
That is sufficient to connect both.
The request names two things that the screen knew when the member scanned or typed: the round, and the last connection of this member in that round, or "none".
A connection that was marked as wrong is also a last connection, so the state from the server contains it.
A confirmation, or a second try after a network failure, keeps both values and does not take newer ones.
The server accepts the request when all of these are true:

- the round in the request is the current round
- the last connection in the request is still the last connection of the sender in this round, or both are "none"
- both have a `paid` order for the same schedule and are checked in
- the schedule is started, and both take part in this round
- they have opposite genders
- neither is connected now, and neither had another connection in this round
- this pair had no connection in this meetup before

A connection that was marked as wrong does not count for the last two conditions, but it counts as the last connection of the sender.
When the two people are already connected to each other, a second scan or number returns that connection and not an error, because both can act at the same time.
This also needs the current round in the request, but not the last connection.

A request that was sent just before the end of a round and arrives after it is therefore refused.
It opens no profile and does not use the connection of the new round.
The app then shows the new round and does not send the request again.

A repeated or delayed request can also arrive after its connection was marked as wrong.
It names the connection before that one, or "none", so the server refuses it and the profile stays closed.
The app then shows the state from the server and does not send the request again.
To connect again after a wrong mark, a member must scan or type again, and that new request names the wrong connection.

The personal QR code contains a random value that is valid for one person in one meetup.
It contains no name, phone number or user ID, and the server refuses it in any other meetup.

While connected, each person sees the profile of the other from issue #3, the number, the birth-year band and the job group.
The profile never contains the name or the phone number, because these are the contact that the release protects.
The other phone shows the connection without any action, and says how it was made.
Either person can end the connection early after a confirmation.
From that moment the server refuses the profile to both, and neither can connect again in this round.
The phone that ended the connection hides the profile at once, and the other phone hides it within the delay in "Privacy limit".
The request to end a connection, and the one for a wrong number below, name the connection, so that a late request never changes the connection of a later round.

#### Wrong number

The app shows the expected number of the partner from the table plan.
When the member types another number, the app asks before it sends it.
The server does not refuse it, because people sit at the wrong table and people without a partner can meet.

While connected, either person can press "다른 분이에요".
This marks the connection as wrong for both: the profile disappears as after an early end, no choice form appears, and nothing is asked.
Both can connect again at once, also to each other, with a new scan or a new number.

Changed on 2026-12-30: until the round ends, either person can also mark a connection as wrong that somebody ended early.
Without this, a person whose number was typed by mistake could not connect to anybody else in that round.
The two people cannot connect to each other again in that round.
In a later round of the same meetup, only the person who ended the conversation can connect them again, so nobody else can reopen the profile of that person.
When both ended it, neither can.

Added on 2026-12-30: an answer can already exist when somebody marks a connection after an early end.
A wrong mark cancels the conversation for both.
Open forms disappear, and nobody can answer for this connection any more.
An answer that was already sent stays in the database but never counts: it gives no mutual choice, and its impressions are never released.
The note stays with its author, who can still read and delete it.
The server does not refuse the mark because of an answer, because that would tell that the other person answered.

If nobody noticed before the connection ended, the form has the answer "만난 적 없는 분이에요".
It closes the form of that person as "not chosen".
The impressions that the other person gave for this connection are then never released, and the other person is not told.
Added on 2026-12-30: the results of the person who gave this answer do not have the conversation, so the choice of the other person is not released there either.

#### Privacy limit

A typed number does not prove that two people are at the same table.
A checked-in person can therefore open the profile of somebody at another table.
These rules reduce that:

- Only a checked-in person of the other gender can do it, only during a round, and only for a person who is not connected.
- It uses the one connection of that round, and the phone of the other person shows it at the next state request, so that person can remove it.
- After 3 connections that a person made with a typed number and that were marked as wrong, that person cannot type a number again in this meetup. Scanning, and being connected by the other person, still work.
- The profile contains no name and no contact.

The server checks access again on every request for a profile.
The app never stores the profile on the phone, and hides it in each of these cases:

- The round ends, by the countdown in "Offline phones". This needs no request.
- A state request says that the connection ended or was marked as wrong. The app asks every 5 seconds, so this is the normal delay on the other phone.
- A state request fails, or 10 seconds have passed since the app sent the last request that succeeded. The profile returns when a request succeeds and the two people are still connected.
- The app goes to the background. When it opens again, it asks the server before it shows the profile.

After an early end or a wrong mark, the other phone can therefore show the profile for at most 10 seconds, also when it is offline.
Changed on 2027-01-01: the app blocks screenshots and recordings of all its screens from the time when the check-in opens until the end of the meetup.
If the system refuses this, the app still shows the profile. A photo with another device cannot be prevented.

Added on 2026-12-31, with the Cupid design: a person who received a Cupid sees the introduction and the ideal type of its sender without a connection.
This is only for this one person, and only until an accept or the deadline of the Cupid.
The sender agrees to it with the send, and never sees the profile of the other person through a Cupid.
The app hides this profile at the deadline also without a network.

### Offline phones

The server is the only record, and nothing is synchronized later **(call)**.

| Case                               | Result                                                                                                                                                                                                                                                                                                               |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| One phone is offline               | The other person scans or types. Both are connected. The offline phone shows the profile only after it returns during the round, and the form after the round. A phone that loses the network while connected hides the profile until it returns. After check-in, the own number and QR code work without a network. |
| Both phones are offline            | No connection exists, and these two people cannot choose each other for this conversation.                                                                                                                                                                                                                           |
| The app is closed at the round end | The connection still ends on time. The form appears when the app opens again, until the release.                                                                                                                                                                                                                     |
| The network fails after a send     | The app asks the server for the state again. A repeated request does not create a second connection or a second answer, also when the first connection was marked as wrong in the meantime.                                                                                                                          |
| The clock of the phone is wrong    | The server also sends the remaining time of the round. The app counts down from the moment when it sent that request, not from the arrival of the answer, so a slow answer cannot show a profile after the round.                                                                                                    |

While the meetup screen is open, the app asks the server for the state every 5 seconds.
The countdown and the 10 seconds in "Privacy limit" use elapsed time, which does not change when somebody changes the clock of the phone.
The countdown can reach zero shortly before the round ends on the server.
At zero, the app hides the profile and asks for the state.
It shows the next round, and names it in a request, only after the server reports that round.

### Choice, impressions and note

A member chooses a person when the connection ends, not after the meetup.
This was requested.
Each of the two people is asked separately for a choice, first impressions and a private note.
The details below are **(call)**.

- There is no limit of 3, because a member must decide before knowing who comes later.
- The choice is required. Impressions and the note are optional.
- The form shows the round and the number of the other person, but not the profile, so that several open forms can be told apart.
- An answer is one send and cannot be changed later.
- A member can answer until the release. No answer until then means "not chosen".
- A person without a connection cannot be chosen.

Changed on 2026-12-30, as requested: there are two groups of impressions, "첫인상" and "매력", and men and women have separate lists.
Each list has 9 phrases in each group, and a member gives at most 3 of each group to one person, or none.
The form shows the present tense, and the results and the report show the past tense.
Before this change there were 6 phrases, and at most 3 for one person.

The phrases are **(call)**.
"For" is the gender of the person who receives the phrase, so a member always sees the list for the person whom the answer is about.
The server refuses a phrase that is not in that list.

| Group  | For   | Form                    | Results                   |
| ------ | ----- | ----------------------- | ------------------------- |
| 첫인상 | both  | 인상이 좋아요           | 인상이 좋았어요           |
| 첫인상 | men   | 웃는 모습이 멋져요      | 웃는 모습이 멋졌어요      |
| 첫인상 | women | 웃는 모습이 예뻐요      | 웃는 모습이 예뻤어요      |
| 첫인상 | both  | 스타일이 좋아요         | 스타일이 좋았어요         |
| 첫인상 | both  | 목소리가 좋아요         | 목소리가 좋았어요         |
| 첫인상 | both  | 분위기가 좋아요         | 분위기가 좋았어요         |
| 첫인상 | men   | 단정해요                | 단정했어요                |
| 첫인상 | women | 단아해요                | 단아했어요                |
| 첫인상 | men   | 훈훈해요                | 훈훈했어요                |
| 첫인상 | women | 사랑스러워요            | 사랑스러웠어요            |
| 첫인상 | men   | 듬직해 보여요           | 듬직해 보였어요           |
| 첫인상 | women | 세련된 느낌이에요       | 세련된 느낌이었어요       |
| 첫인상 | men   | 여유로워 보여요         | 여유로워 보였어요         |
| 첫인상 | women | 표정이 다정해요         | 표정이 다정했어요         |
| 매력   | both  | 대화가 편해요           | 대화가 편했어요           |
| 매력   | both  | 이야기를 잘 들어줘요    | 이야기를 잘 들어줬어요    |
| 매력   | both  | 유머가 있어요           | 유머가 있었어요           |
| 매력   | both  | 배려가 느껴져요         | 배려가 느껴졌어요         |
| 매력   | both  | 취향이 잘 맞아요        | 취향이 잘 맞았어요        |
| 매력   | both  | 밝고 활기차요           | 밝고 활기찼어요           |
| 매력   | both  | 자기 일에 열정이 있어요 | 자기 일에 열정이 있었어요 |
| 매력   | men   | 매너가 좋아요           | 매너가 좋았어요           |
| 매력   | women | 리액션이 좋아요         | 리액션이 좋았어요         |
| 매력   | men   | 믿음직해요              | 믿음직했어요              |
| 매력   | women | 센스가 있어요           | 센스가 있었어요           |

They are all positive, so that no phrase can hurt.
None of them says that the author wants to meet again, because that would reveal the choice.
Added on 2026-12-30, as requested: a few phrases are about the appearance.
None of them names a body part, the skin or the body shape **(call)**.

A note has up to 200 characters, and only its author can read it.
It cannot be edited, but its author can delete it at any time.
It expires 30 days after the end of the meetup: from that time no request returns it, and the next request to the server deletes it from the database.
The operator page shows no choices, impressions or notes.

In this demo anybody can sign in as anybody.
"Only the author" therefore means the account of the author, not the person.

### Release

```plaintext
release = confirmation that everybody left + 10 minutes
        = end of the rotation meetup + 60 minutes, without a confirmation
```

Changed on 2026-12-30, as requested: the results open 10 minutes after everybody left, and the operator confirms the exit.
Without a confirmation they open 1 hour after the last round.
Before this change, the release was 10 minutes after the end of the meetup.

Also requested on 2026-12-30: at the release, each member sees these things for each of the own conversations.

- Who chose whom: both, only the other person, only the member, or nobody.
- The impressions that the other person gave, with their author.
- Added on 2026-12-30: a report that adds up the received impressions, for one meetup and for all meetups.
- The name and the phone number of the other person, only when both chose "yes", and only for 24 hours after the release.

The details below are **(call)**.

- The operator can confirm from the end of the last round until 50 minutes after it, because a later confirmation could not make the release earlier. It cannot be undone, and a second one returns the first one.
- A confirmation changes only the release. The end of the meetup, the arrival penalties and the 30 days of a note do not change.
- The results also show the number, the birth-year band, the job group and the time of the connection. They never show the introduction or the ideal type. Added on 2026-12-31: they show whether the member can send a Cupid, or its state.
- From exactly 24 hours after the release, the server returns no name and no phone number, and the app hides them also without a network. The rest of the results stays.
- Added on 2026-12-31: this limit stays for the results. An accepted Cupid is a separate permission for the contact: for 7 days after the accept, for the same two people, and only in the list of the Cupids.
- A member who did not check in has no results, and the app says so.
- Each member with a conversation that is not marked as wrong gets the same notification in the app, with or without a match. It has the time of the release, and the first request after the release writes it. It is not a push.

Added on 2026-12-30: the report about the received impressions follows these rules **(call)**.

- It adds up only the results that the member can see. A connection that was marked as wrong, and a conversation that the member answered with "만난 적 없는 분이에요", are therefore not in it.
- It counts conversations. A person whom the member met in two meetups counts twice, and a conversation without an impression counts too.
- The percentage of a phrase is the part of the conversations in which the member received it, so a group can add up to more than 100%.
- It has no choice, no name of another person, no member number and no note. It does not say who gave a phrase.
- Before the release, the report of the meetup does not exist, and the report of all meetups does not count it.
- It stays after the 24 hours of the contacts.

Before the release, the server returns nothing about the choice, the impressions or the note of the other person, and does not say whether the other person answered.
Added on 2026-12-30: the revision in the state of the meetup must not tell it either, because every member receives it.
Each member therefore has an own revision, and only that one grows with an answer or a deleted note.
The state contains the sum of the revision of the meetup and the own one.
The server must also not send a notification: `submitPicks` tells the other person about a mutual pick at once today, and the new flow must not copy that.
Changed on 2026-12-30, as requested: a person who was not chosen is not told so before the release, but sees it in the results.
Two things stay hidden after the release: a missing answer and "만난 적 없는 분이에요" both look like "여기까지 할게요" to the other person.
The form tells the member before the send that the other person will see the choice and the impressions.

Answers stop at the moment when results start, so nobody can answer after seeing a result.
The transaction that saves an answer reads the server time and refuses the answer from the release on, also when the request started before it.
A confirmation makes this deadline earlier, but nobody gets less than 10 minutes after it, and the app says so before it happens.
Added on 2026-12-30: after the release the author still sees for which conversations an answer was sent, but not what it says.
An answer can arrive just before the release while its response is lost, and then nothing else could tell the author.

## Screens

The layout and the final wording belong to the builder.
Everything in this section is **(call)**, except that the operator page shows the code and has the start button.

### Operator page

The page needs the operator session, as the current `/admin` does.
Without `ADMIN_PASSWORD` it does not exist, so check-in and rounds do not work either.

1. **Today's meetups.** A list on `/admin` of confirmed meetups from 30 minutes before the start until their end. Changed on 2026-12-30, as requested: a meetup with started rounds stays until its release, so that the operator can confirm the exit.
2. **Venue screen.** The QR code, the 6 digits, the seconds until the next code, and the number of checked-in and paid people of each gender. Participants can see this screen, so it shows no name.
3. **Start.** The button "첫 라운드 시작" with a confirmation that shows the people present, the number of rounds and the calculated end. After the start: the current round, the time left and the end. The QR code stays for late people.
4. **Exit.** Added on 2026-12-30, as requested: after the last round, the button "모두 퇴장했어요" with a confirmation. The screen shows the time of the release.

### App

A member opens the day of the meetup from the "매칭" tab.

1. **Check-in.** Scan or type 6 digits. When camera permission is refused, the number field stays and nothing else is blocked.
2. **Waiting.** The own number, the own QR code, and a text that the operator will start soon.
3. **Round.** The round, the time left, the table, and the expected number of the partner. Actions: scan, or type a number. In a rest, the screen says so and shows the next table.
4. **Connected.** The profile, the time left, "대화 마치기" and "다른 분이에요".
5. **Answer.** The choice, the impressions in two groups (changed on 2026-12-30, as requested) and the note, with the text that a sent answer cannot be changed. An open form does not block the next round: it waits in a list until the release.
6. **After the end.** The open forms and the time of the release, then the results, and the member's own notes with a delete action. Changed on 2026-12-30, as requested: the results are grouped by who chose whom, and have the received impressions and, for 24 hours, the contact of a mutual choice.
7. **Report.** Added on 2026-12-30, as requested: "나의 매력 보고서" shows for each group a ring and the received phrases with their percentages. The results open it for one meetup, and the "마이" tab opens it for all meetups.

An `evening` member sees only the check-in, and the current picks after the end.

### Copy that becomes wrong

These texts are correct today.
Change each one in the same change as the behavior:

- `packages/domain/src/content.ts`: the FAQ answer about 24 hours and 3 people, and the FAQ answer that a late person may be refused entry
- `apps/web/src/app/page.tsx`: the third step, "모임이 끝나고 앱에서 최대 3명을 골라요"
- `apps/mobile/src/app/(tabs)/matching.tsx`: the pick window, the limit and the empty results
- `apps/web/src/app/matching/page.tsx`: the pick window and the sentence about choosing in the app
- `apps/web/src/server/service.ts`: the `pickClosed` message, if a rotation program can still receive it
- `README.md`: the rows "No-show, late" and "Matching" of the rules table, the paragraph after the table with 3 picks and 24 hours, and the sentence about the meetup that each new member gets

## Data

Everything in this section is **(call)**.

This raises the schema version.
There are no migrations, so an old database stops the server with the message that names `reset-data`, as now.

The server must store these facts.
Names and table layout belong to the builder.

- For a schedule: the check-in secret, the operator's start time, the number of rounds, and whether arrival penalties were written. Added on 2026-12-30, as requested: the time when the operator confirmed the exit, and whether the notification about the results was written.
- For a check-in: the member, the time, the number and the value of the personal QR code. One row for each member and schedule, and one owner for each number of a gender in a schedule.
- For a failed check-in: the member, the schedule and the time.
- For a connection: the pair, the round, the start, an early end, who made it, whether by scan or number, and whether it was marked as wrong.
- For an answer: the connection, the author, the choice or "never met", and the impressions as fixed IDs, not as text.
- For a note: the connection, the author and the text, separate from the answer, so that it can be deleted alone.

Constraints in the database, not only checks in the code, must prevent a second valid connection of a pair in a meetup, a second valid connection of a person in a round, and a second answer.

### Sample data

**The old picks.** Each new member gets a `classic` meetup that ended an hour ago (`addDemoSession` in `apps/web/src/server/seed.ts`).
Move it to an `evening` meetup, so that the old picks can still be tried at once.
`evening` lasts 150 minutes, so its start must move too.
The test "each recipient condition" in `apps/web/test/admin.test.ts` uses this meetup and expects a duration of 120 minutes.
In the same change, start the meetup in that test 2.5 hours before the test time (`START - 2.5 * HOUR`), and not 2 hours.
Until then the test fails, and that failure is not a fault in `offers.ts`.
Nobody can check in to it, so create it with the mark that its arrival penalties were already written.
The new member then gets no no-show record, and no rule for real meetups changes.

**The new flow.** Every upcoming sample meetup starts on the next calendar day or later.
Add one confirmed `classic` meetup that starts 30 minutes after the data is created, with 2 sample men, 2 sample women, free seats for both genders and no age limit.
Check-in is then open at once, and two test accounts of different genders give 3 rounds, which is 30 minutes.
It has fewer than 6 people of each gender, so the sample data must set its state directly, as it does for the existing past meetup.
It is a normal public meetup: testers apply for it before it starts, and `reset-data` creates a new one.

**One person alone.** Sample people have no phone.
When the operator starts, each sample person of that meetup is checked in and gets a number, and they count as present for the start condition.
This check-in counts as before the start of round 1, so they take part from round 1.
The member types the number of a sample person to connect.
A sample person with an odd number chooses the member and gives one impression of each group, and one with an even number does not choose the member.
Changed on 2026-12-30, as requested: before the two groups, it gave one impression.
In this way one tester sees both results.

A connection by QR code, the camera and the view of the second person cannot be tried alone.
Issue #6 still needs two physical phones.

## Camera

Scanning needs a new Expo dependency in `apps/mobile`, with a camera permission text and a new development build.
The project also has no library that draws a QR code today, and both the operator page and the app must show one.
Ask for the camera permission when the member presses the scan button, not earlier **(call)**.
Typing must work without the permission, without a camera, and when the scanner fails.

## Order of work

The order is **(call)**.

1. **Issue #3.** The profile, its validation, and an access rule that refuses everybody who is not connected.
2. **Issue #4.** Check-in, the operator's screens, the start and the clock, numbers, the table plan, connections, arrival penalties, the refusal to cancel after check-in, and the new sample meetup. This change also ends the old picks for the rotation programs and moves the meetup of a new member to `evening`.
3. **Issue #5.** Conversation topics while connected, the form with the choice, impressions and the note, and the deletion of notes.
4. **Issue #9.** The release, and contacts for a mutual choice. Changed on 2026-12-30, as requested: also the confirmation of the exit, who chose whom, and the received impressions.
5. **Issue #6.** The check with two physical phones. It can start after step 3, because it does not need the release.

The old picks must not stay after step 2: they show a contact directly after the end, and they let a member choose a person without a connection.
Therefore a rotation meetup has no result between step 2 and step 4, and the app says that the result is not available yet.
`evening` keeps its result in every version.

Issue #8 decides what Cupid does.
Added on 2026-12-31: the result is `docs/specs/2026-12-31-cupid-design.md`, and issue #10 builds it.
Changed on 2026-12-30, as requested: step 4 also releases the impressions, with their author, and does not wait for issue #8.

## Done when

- `pnpm test`, `pnpm typecheck` and `pnpm build` pass.
- Tests cover check-in by a current, previous, old and wrong code, the attempt limit, the opening and closing time, and a second check-in.
- Tests cover a cancellation after check-in: the server refuses it, and the order view offers no cancellation and no warning.
- Tests cover an arrival at exactly 5 minutes and just after it, a no-show that is written once, a rotation meetup that was never started, an `evening` meetup without any check-in where everybody is a no-show, and a new member who gets no penalty from the ended sample meetup.
- Tests cover the table plan for equal numbers, more men, more women and a late person. When everybody is present from round 1, each pair meets exactly once. With a late person, no pair meets twice, the plan of the other people does not change, and the missed pairs do not meet.
- Tests cover a connection by both methods, a person from another meetup, the same gender, a person who is already connected, a repeated request, a wrong connection, the limit of 3, an early end, and loss of access at the exact end of a round.
- Tests show that a connection request that names the previous round is refused and leaves both people free to connect in the new round, and that a late end or wrong mark does not change a newer connection.
- Tests show that a connection request that is repeated after the other person marked its connection as wrong is refused and opens no profile, also when the first request only returned a connection that the other person had made. A new scan or number after the wrong mark connects the two people again.
- Tests show that the app hides the profile at the end of the round when the answer with the remaining time was slow, after an early end by the other person, after a failed state request, and 10 seconds after the last successful one was sent.
- Tests show that the server refuses the old picks for a rotation meetup and sends no notification about them, from step 2.
- Tests cover an answer just before and at the release, an answer whose request started before the release and whose body arrived after it, a second answer, a fourth impression of one group, a note of 201 characters, and a note that is requested by the other person or after 30 days.
- Tests show that, for a rotation meetup, no answer of the server contains a name, a phone number, a choice or an impression of the other person before the release.
- One person completes the sample meetup alone with typed numbers and with camera permission refused.
- Issue #6 records the result with two physical phones.

## Left to the builder

Names, table layout, component structure, page layout, the libraries for the camera and for the QR code, the format of the QR code content, and the exact wording of screens, within the rules above and the existing Korean tone.
