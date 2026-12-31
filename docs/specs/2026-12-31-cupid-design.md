# Cupid: design

Status: approved on 2026-12-31.

Items marked **(call)** are choices made while writing this document. They were not requested, and they can be changed.
A mark on a sentence that introduces a section, a list or a table covers all of it, except a decision that the text names as requested.

## Intent

After a meetup with rounds, a member sees who chose whom.
A member who chose somebody without being chosen, or who did not choose and regrets it, has no way to reach that person.

A Cupid is a second chance.
The sender pays a fixed 30,000 KRW, and the other person decides within a week whether to share contacts.
The amount is part of the message: somebody accepts this cost to get to know you.
There are no real payments in this demo, so the payment is simulated.

## Requested rules

Decided on 2026-12-31:

- The other person has one week to answer.
- One Cupid always costs 30,000 KRW. The amount comes back when no contact is made, and the other person sees the amount.
- A person can receive several Cupids.
- A sender has no limit for the number of Cupids.
- No setting refuses all Cupids.

From issue #8 and issue #10:

- When the other person accepts, the sender sees the contact.
- When the other person declines or does not answer in time, the full amount returns as credit in the app, exactly once.
- The sender cannot tell a decline from an expiry in any answer of the server.

## Goals

1. A member sends a Cupid to a person from the results of a meetup.
2. The other person sees who sent it and what it cost, and accepts or declines.
3. After an accept, both have the contact of the other. Without one, the sender has the full amount as credit.

## Non-goals

This list is **(call)**.

- A message from the sender. Free text needs moderation, and a refusal of it.
- Cupid for `evening`. It has no conversation between two people and keeps its own picks.
- A real payment. Money that is paid in cash and comes back as credit can need a legal check, so that check comes before any real payment.
- A discount, a coupon or a bundle for Cupids.
- A push message. The notifications stay in the list in the app, as all others except an offer.
- Blocking or reporting a person. Nothing in the app has this today.

## Failure conditions

The project fails if any of these is true, even if everything else works:

- The sender can find out that the other person declined, or that they saw the Cupid, before or after the deadline.
- An amount comes back twice or never, or it comes back after an accept.
- A Cupid is paid twice because a request was repeated.
- The server gives the name or the phone number of one of the two people before an accept, or to a third person. This is about the contact and not about what a member writes in the own profile. The check of the profile stops mistakes, and it does not find a name with fewer than 3 characters.
- The sender learns that the other person answered "만난 적 없는 분이에요".

## Rules

Rules live in `packages/domain` with the current time as an argument, as the existing rules.
A change reads the server time inside its transaction, after the body.
All times are calculated, because the server has no background job.

### Who can receive one

This section is **(call)**.

- A member can send a Cupid to each person in the own results of a meetup with rounds, whatever the relation is.
- It is possible from the release until 30 days after it. At exactly 30 days it is over.
- It is not possible while the member can already see the contact of this person: during the 24 hours of a mutual choice, and during the 7 days after an accepted Cupid for the same conversation, whoever sent that one. Otherwise a member could pay for a contact that is on the screen.
- The results do not have a conversation that was marked as wrong, or that the member answered with "만난 적 없는 분이에요", so no Cupid is possible there.
- When the _other_ person answered "만난 적 없는 분이에요", a Cupid is possible as for everybody else. A refusal would tell the sender about that answer.
- One Cupid for each conversation and sender. The missing limit is about the number of people, and the same question again after a refusal would put pressure on one person.
- While a Cupid from the other person for the same conversation is open, the member cannot send one, but can accept that one. This also applies after the member declined it. The member already knows about it, so the refusal tells nothing new.

### Payment

- The price is 30,000 KRW. This was requested.
- The member can pay with credit, and the rest is simulated cash, as for a meetup. Coupons do not apply **(call)**.
- The request names the cash that the screen showed. When the balance changed and the cash is different, the server refuses it and takes nothing **(call)**. The server first looks for a Cupid that this member already sent for this conversation. Only a new one gets this check, because the first send itself can have used the credit.
- Every payment, also the one for a meetup, first settles everything that is due at the time of its transaction, also the amounts of Cupids **(call)**. The settlement before the request uses an earlier time, and a deadline can lie between the two.
- Before the payment, the screen says what happens in each case, and that a sent Cupid cannot be taken back **(call)**.

### Answer

The details in this section are **(call)**.

- The deadline is exactly 7 days after the send. From that time the server refuses an accept and a decline.
- An accept is final. It takes effect at once, and the sender gets a notification.
- A decline takes effect for the other person only. The Cupid leaves the box in the "매칭" tab, but it stays in "받은 큐피드" as "거절했어요". Until the deadline this person can still change it to an accept there.
- Several Cupids are independent. An accept of one does not change the others.
- The other person is not asked for a reason.

### Refund

- Without an accept, 30,000 KRW come back as credit, also the part that was paid in cash. This was requested in issue #10.
- They come back at the deadline, also after a decline on the first day **(call)**. An earlier refund, a different balance or an earlier text would tell the sender about the decline.
- The entry in the list of credits and the notification have the time of the deadline. The first request after it writes both, in the transaction that marks the Cupid as returned **(call)**.

### What the sender sees

The server gives the sender one of three states, and nothing else **(call)**:

| State      | When                              | Text                                                            |
| ---------- | --------------------------------- | --------------------------------------------------------------- |
| `waiting`  | Before the deadline, no accept    | "{deadline}까지 답을 기다리고 있어요."                          |
| `accepted` | After an accept                   | "큐피드가 이어졌어요." and the contact                          |
| `returned` | From the deadline, without accept | "이번에는 이어지지 않았어요. 3만 원을 금액권으로 돌려드렸어요." |

A decline changes nothing that the sender can receive: not the state, not a revision, not the balance, and not a notification.

This is still useful although the results show a one-sided choice.
The results say how the other person decided at the meetup, before anybody asked them.
A decline is a second answer to a direct and paid question, and it hurts more.

### What the other person sees

This section is **(call)**, except that the amount is shown.

- Who sent it: the meetup, the number, the birth-year band, the job group and the time of the conversation, as in the results.
- The introduction and the ideal type of the sender, as they are now, while the Cupid is open. The sender agrees to this with the send, and the screen says so before the payment. The sender never sees the profile of the other person through a Cupid. The meetup-day design forbids a profile without a running connection. This is the only exception to it: the profile of the sender, for this one person, and only until an accept or the deadline. The server stops at that moment. A phone without a network hides the profile at the deadline, but it cannot know about an accept on another phone of the same person, who then has the contact in any case. The results still show no profile. Issue #10 adds the exception to that design, with the date.
- The amount, for example: "남성 3번 분이 3만 원을 내고 큐피드를 보냈어요. 연락처를 꼭 알고 싶어 해요."
- What an accept does: both see the name and the phone number of the other.
- What a decline does: "거절해도 상대에게 알리지 않아요. 상대가 낸 금액은 금액권으로 돌아가요." Without the second sentence, the amount could put pressure on this person.

A person who answered "만난 적 없는 분이에요" gets the same view, although their own results do not have this conversation.

### Contact

- After an accept, each of the two sees the name and the phone number of the other.
- They stay for 7 days after the accept **(call)**. The 24 hours of a mutual choice start at a time that both know, but an accept can come at any time of the week, and there is no push message.
- At exactly 7 days, the server returns no name and no phone number, and the app hides them also without a network.
- The meetup-day design allows a contact only for a mutual choice and for 24 hours. That limit stays for the results. An accepted Cupid is a separate permission with its own time, only on the Cupid list. Issue #10 adds this exception to that design, with the date.
- The refund does not depend on whether somebody looked at the contact **(call)**.

## Screens

The layout and the final wording belong to the builder. This section is **(call)**.

1. **Results.** Each row has "큐피드 보내기" when it is possible, or the state of the Cupid that was sent.
2. **Send.** A sheet with the person, the price, "금액권 쓰기", the cash, the three possible ends, and the note that the other person sees the own profile. The button is "3만 원 내고 보내기".
3. **Cupid list.** A screen with "받은 큐피드" and "보낸 큐피드", opened from the "마이" tab. A received one has "수락하기" and "거절하기", each with a confirmation. A declined one has only "다시 생각해서 수락하기" until the deadline. After the deadline, a Cupid without an accept leaves this list.
4. **"매칭" tab.** A box at the top while an open Cupid waits for an answer, with the time that is left. Without it, a member who does not read the notifications could miss the week.
5. **"마이" tab.** The balance of the credit is there today and shows the refund.

The web site has no list of Cupids and no action for them, as for the results.
The notifications and the FAQ appear there too, because the site and the app share them, and the notification about an accept names the app.

## Data

This section is **(call)**. The schema version goes up, and there are no migrations.

- For a Cupid: the connection, the sender, the price, the credit and the cash that were used, the time of the send, a decline, an accept, and whether the amount came back.
- One Cupid for each connection and sender, by a constraint in the database.
- An entry in the list of credits can name a Cupid in place of an order. The database allows at most one refund for each Cupid.

The accept and the refund exclude each other in the database, not only in the code.

### Repeated requests

- The same send again returns the state of the first one and takes nothing.
- The same accept again changes nothing and keeps the time of the first one, also after the deadline. It returns the contact only during the 7 days after the first accept.
- The same decline again changes nothing.
- A decline after an accept is refused.

### Sample data

- A sample person with an odd number accepts at once. One with an even number never answers.
- A sample person never sends a Cupid. To see the view of the other person, a tester needs a second account.
- The deadline cannot be tried without a change of the stored time. Issue #10 adds the steps for this to the `README.md`.

## Done when

- `pnpm typecheck`, `pnpm test` and `pnpm build` pass.
- Tests cover the send for each relation, before the release, at its start and at its end of 30 days, for a mutual choice before and after 24 hours, for a wrong connection, for a stranger, and for `evening`.
- Tests cover a send in the other direction while a Cupid is open, after a decline, during the 7 days of the contact and after them, and after a refund.
- Tests cover a payment whose request started before the deadline of another Cupid and whose transaction runs after it: the returned amount is in the balance.
- Tests cover the payment with no credit, some credit and more than enough, a changed balance, and a repeated send, also when the first one used the last credit.
- Tests cover an accept 1 ms before the deadline and at it, a decline that becomes an accept, a repeated accept, and a decline after an accept.
- Tests show that every answer of the server to the sender is equal after a decline and without an answer: before the deadline, at it, and after it. This includes the balance, the notifications, the results and the revision.
- Tests show that the amount comes back exactly once, also with two requests after the deadline, and never after an accept.
- Tests show that a Cupid to a person who answered "만난 적 없는 분이에요" looks the same for the sender as any other.
- Tests show that nobody except the two people sees a contact, and that it ends after exactly 7 days.
- Tests cover two Cupids from two senders to one person, and Cupids of one sender to several people.
- The `README.md` says how to move the stored time of a Cupid, so that the refund can be seen without a week of waiting.
- In browsers, two members go through an accept, and through a decline until the refund.

## Order of work

1. Issue #8 closes with the approval of this document.
2. Issue #10 builds it in one pull request.
3. Issue #11 checks it on a physical phone.

## Left to the builder

Names, table layout, component structure, page layout, and the exact wording of screens, within the rules above and the existing Korean tone.
