# Document verification: design

Status: approved on 2027-01-02.

Items marked **(call)** are choices made while writing this document. They were not requested, and they can be changed.
A mark on a sentence that introduces a section, a list or a table covers all of it, except a decision that the text names as requested.

## Intent

A member meets strangers and reads what they say about themselves: a job, an education, and that they are not married.
Today nobody checks any of it, and the app shows the job group as if it were a fact.

A document check lets the other person rely on such a fact without doubt.
It also shows that a member takes the meetup seriously, because checking takes effort.
Later, checked facts make meetups for one job group or for sought-after jobs possible.

This is a public demo, so it shows the whole flow with sample documents of fictional people and never touches a real one.

## Requested rules

Decided on 2027-01-01 and 2027-01-02:

- The checks cover the job, the education and the marital status.
- Each meetup has its own list of required checks. The marital status is required by default. A meetup can leave it out for a certain need, and the demo meetups are one such case. It has no label as a demo.
- The check of the marital status comes before the first meetup that requires it, and a married person is rejected there.
- The checks of the job and the education are optional in a normal meetup.
- A checked fact has the mark "인증 완료". A job or an education without a check has the mark "본인 입력".
- The job shows only the job group, never the company. The education shows only the level, never the school. The marital status shows only that the member is not married now.
- Only the sample documents of this project are accepted. A photo never leaves the phone.
- The upload of a file and the review by the operator are real parts of the demo, not simulated ones.
- The operator sees the document, its type and the value that the member entered, but no name and no phone number.
- The file is deleted at the approval or the rejection, and after 7 days without a review.
- After a rejection the member sees a fixed reason and can submit again without a limit. Nobody else learns about the rejection.
- A change of a checked value removes the mark.
- The sample for the marital status is a family relation certificate (가족관계증명서).

## Goals

1. A member submits a sample document for one fact and sees the state of the review.
2. An operator approves or rejects it on the operator page.
3. Everybody who sees the fact can tell whether it was checked.

## Non-goals

This list is **(call)**, except that the meetups with a condition were agreed to be a separate issue.

- Meetups for certain values, for example for one job group. A meetup can require that a fact is checked, but not which value it has.
- A screen for the operator to set the required checks. Meetups come from the sample data today, and the list is set there.
- A real identity check, and a comparison of the name on a document with the member. The sample people are fictional, so the names never match.
- An automatic decision. The server only checks that the file is a sample, and the operator reads the document.
- A score or a rank from the number of checks.
- An end date of a check, and a way for the operator to take one back.
- A push message. The notifications stay in the list in the app.
- A submission on the web site.

## Failure conditions

The project fails if any of these is true, even if everything else works:

- The server stores or logs the bytes of a file that is not a sample, or a photo leaves the phone.
- A fact without an approval for its present value has the mark "인증 완료".
- Somebody except the member and the operator can learn that the member submitted a document or was rejected.
- A member without a check that the meetup requires can apply to it, wait for it or check in.
- A meetup does not require the marital status although nobody decided this for it.
- Another member sees a company, a school, the exact job, or the difference between never married and divorced.
- A file is readable after the decision, after a withdrawal, or after 7 days.
- A text says or suggests that the check proves who a real person is.

## Facts

This table is **(call)**, except what others see.

| Fact           | What the member enters                    | What others see  | What an approval also stores      |
| -------------- | ----------------------------------------- | ---------------- | --------------------------------- |
| Job            | The job group, at the signup              | The job group    | The exact job, as on the document |
| Education      | The level: 고졸, 전문대졸, 대졸, 대학원졸 | The level        | Nothing                           |
| Marital status | Nothing. The document alone decides       | "혼인 상태 아님" | Nothing                           |

- The signup stays as it is. The member enters the education later, in the "마이" tab, and it can stay empty.
- An empty fact is not shown to others at all. An empty fact is not the same as a fact with "본인 입력".
- The member can change the job group and the education. The job group cannot be changed today. The member cannot change an approved marital status.
- A change to the same value does nothing. Any other change removes the mark and the exact job, and it withdraws an open submission for this fact.
- The exact job is visible to the member and the operator only. It is there for the later meetups.

## Who sees a fact

This section is **(call)**.

- **Job group:** in every place that shows it today, in the app and on the web site, with its mark: the attendee list, the profile during a conversation, the results, the picks of the evening program, and a Cupid.
- **Education and marital status:** only together with the profile, so during a conversation, and to the receiver of an open Cupid about the sender. The attendee list and the results do not show them. The limits of the profile in the meetup-day design apply to them without a change.
- The marital status has no "본인 입력", because the member enters nothing. Without the check, others see "혼인 여부 미확인". This can happen only after a meetup that does not require it, and it is the same text before a submission, during a review and after every rejection.
- A place shows the fact and the mark as they are now, not as they were at the meetup.
- This includes the attendee list. Only the set of people in it follows the refresh at 20:00, as today. The `README.md`, the FAQ and the text under the list say so, because the job group could not change until now.

## Samples

This section is **(call)**, except that only samples are accepted.

- The repository has a fixed set of sample documents, made for this project: PDF files or images with fictional people, companies and schools.
- Each one has the large text "견본 · 실제 서류가 아니에요". None copies the layout, the seal or the name of a real institution, and none has a resident registration number.
- Each one has a printed QR code with the identifier of this sample.
- The set has for each fact at least one document that fits, and for the job one for each job group and for the education one for each level. It also has a document that cannot be read, and one that shows a married person, so that each reason for a rejection can be tried.
- A page of the web site lists them for a download and a print. The app opens this page.

## Submit

- The member chooses a fact without a mark. The job and the education need a value first. Then the member chooses a file or the camera.
- **File:** the app compares the chosen file with the samples on the phone. For another file, it says: "견본 파일만 낼 수 있어요. 실제 서류는 올리지 마세요." It sends nothing and keeps no copy. It uploads a sample, and shows the progress and a way to try again after a failure.
- **Upload:** the server checks the session and the size limit before it reads the file **(call)**. It compares the received bytes with its list of samples in memory, and only an exact match is written to the database. It refuses every other file with the same text, and neither stores nor logs its content or its name. A changed app can therefore send a real document, but the server drops it.
- **Camera:** the app reads the QR code of a printed sample and sends only the identifier. It takes no photo, because nobody can tell for sure that a photo shows only a sample. The server uses its own file of this sample, and the review is the same as for an upload. A code that is not of a sample gets the same text. A refused camera permission is explained, with the file as the other way, as at the check-in.
- The server does not use the meaning of a sample: it tells neither the member nor the operator whether the document fits **(call)**.
- Before the choice, the screen says that this is a demo, that only samples work, who sees the document, and when it is deleted.
- One open submission for each fact. The same submission again returns the open one and creates nothing **(call)**.
- The app does not check that the sample fits the fact, because the operator decides this **(call)**.
- The member can look at the submitted document and withdraw it while it is open **(call)**.

## Review

- The operator page lists the open submissions, the oldest first, with the fact, the value that the member entered, if there is one, and the time **(call)**.
- It shows no name, no phone number and no identifier of the member.
- For a document that is submitted again, it also shows the number of earlier rejections of this value and the last reason **(call)**.
- The operator opens the document and enters what it shows: the exact job and its job group, the level of the education, or whether the person is married now **(call)**.
- The operator approves, or rejects with one of these reasons **(call)**:

| Reason       | Text for the member                                      |
| ------------ | -------------------------------------------------------- |
| `married`    | "서류에서 혼인 상태로 확인되어 모임에 참여할 수 없어요." |
| `mismatch`   | "입력한 내용과 서류의 내용이 달라요."                    |
| `wrongType`  | "이 항목을 확인할 수 있는 서류가 아니에요."              |
| `unreadable` | "서류의 내용을 읽을 수 없어요."                          |

- `married` is only for a document about the marital status, and the server requires it when the operator entered that the person is married **(call)**.
- An approval is possible only when the entered value is equal to the value of the member, or for the marital status when the person is not married **(call)**. Otherwise the server refuses it, and the operator rejects with the fitting reason. The exact job comes from this entry.
- A decision is final. It needs a confirmation on the screen **(call)**.
- A decision names the submission. The server refuses it when the submission was decided, withdrawn or has ended, so an old operator page cannot mark a changed value.
- The member gets a notification in the app after an approval, a rejection and the end of the 7 days **(call)**.

## Required checks of a meetup

The list for each meetup, the marital status as the default, and the possible exception were requested. The details are **(call)**.

- In this document, a meetup with its own list is one date of it, a row of `schedules`. The evening meetup of a new member is one date of a normal meetup, and its other dates must keep the required check.
- Each date has a list of required checks. A date without an explicit list requires the marital status, by the default of the database.
- In the sample data, two dates require nothing, so that the demo can be tried without an operator: "홍대 바로 시작 클래식", which the `README.md` uses to try a meetup day, and the evening meetup that each new member gets. All other dates keep the default.
- The page of a meetup shows its required checks. Without the marital status in the list, it says that the marital status of the participants is not checked, so that nobody expects the usual check.
- The server refuses an application and a place on the waitlist without a required check, and an offer does not go to this member. The server checks it again at the check-in. All four use one rule in `packages/domain`.
- In place of the payment, the app names the missing checks, says that each document is deleted after the review, and has the button to submit it. During the review, it shows the state.
- The web site says that the check is done in the app. After the approval, an application works on the web site too.
- The signup does not ask for a document, so that a new member can look around first.
- An approval counts for all later meetups.
- While a member has a paid order for a coming meetup that requires a fact, the member cannot change its value. Otherwise the member would pay and then be refused at the check-in.
- A rejection with `married` is not a penalty. The member can look around, and a meetup without this required check stays possible, because it does not look at the result. After a divorce, the member can submit a new document.

## Deletion

- The copy for the review is deleted in the same transaction as the decision or the withdrawal.
- A submission ends exactly 7 days after it was sent. From that time nobody can read the copy or decide. The server has no background job, so the first request after that time deletes the copy, as for the other deadlines.
- No record says which sample it was: the identifier, if one was sent, and the entry of the operator for a rejected document are deleted together with the copy, because the samples are public **(call)**.
- The record stays without them: the fact, the value, the result, the reason and the times. A new submission is a new record and does not change an old one **(call)**.
- A result belongs to the value that was submitted **(call)**. After a change of the value, the fact is "Entered" and the old reason disappears.
- A withdrawal is not a result **(call)**. The fact is "Entered" after it, or "Empty" for the marital status, also when an earlier submission was rejected.
- Otherwise the member sees only the latest result of each fact. The operator sees old results only as the count and the last reason **(call)**.
- The sample files are public. What the access rule protects is which member submitted which document.

## What the member sees

Each fact in the "마이" tab has one of these states **(call)**:

| State     | Mark for others | Text for the member                                           |
| --------- | --------------- | ------------------------------------------------------------- |
| Empty     | None            | "입력하지 않았어요."                                          |
| Entered   | "본인 입력"     | "본인 입력"                                                   |
| In review | "본인 입력"     | "확인하고 있어요. 7일 안에 결과를 알려드려요."                |
| Rejected  | "본인 입력"     | The reason, and "다시 제출하기"                               |
| Checked   | "인증 완료"     | "인증 완료" and the date                                      |
| Ended     | "본인 입력"     | "7일 안에 확인하지 못해 서류를 지웠어요. 다시 제출해 주세요." |

The marital status has no value from the member, so some things are different:

- Before a submission and after a withdrawal, it is "Empty" with the text "아직 확인하지 않았어요. 대부분의 모임은 확인을 마쳐야 신청할 수 있어요."
- In every state except "Checked", others see "혼인 여부 미확인".

Close to the mark, a short text says that the check used sample documents in this demo **(call)**.

## Limits of the demo

- Anybody can sign in as anybody, so a mark proves nothing about a real person, and "only the member" means whoever signs in as this member.
- The signup still accepts a real name and a real phone number. The screen asks for examples, but nothing prevents it. This design does not change that.

## Data

This section is **(call)**. The schema version goes up, and there are no migrations.

- For a member: the education, which is optional, and the mark of each fact with its time.
- For a submission: the member, the fact, the value at the time of the submission, the time, the result, the reason and the time of the result. The copy exists only while it is open.
- For each date of a meetup, in `schedules`: the required checks, with the marital status as the default.
- At most one open submission for each member and fact, by a constraint in the database.
- The mark is stored with the fact of the member, and a change of the value clears it. An approval of an older value never gives a mark.
- Every sample person has the check of the marital status. Some also have a checked job or education, by a fixed rule, so that one tester sees both marks.

## Done when

- `pnpm typecheck`, `pnpm test` and `pnpm build` pass.
- Tests cover a submission for each fact, by an upload and by a code, without a value, with an unknown identifier, repeated, and for a fact that has the mark.
- Tests cover an approval, a refused approval when the entry of the operator is not the value of the member, each reason, and a decision after a decision, a withdrawal, a change of the value and the end.
- Tests show that a change of the value removes the mark, and that the old value does not bring it back.
- Tests show that only the member and the operator can read the copy, and nobody after a decision, a withdrawal, or exactly 7 days. The record then has no identifier of the sample.
- Tests show that a change of the value and a withdrawal both end in the state before the submission, without an old reason.
- Tests cover an application, the waitlist, a check-in and an offer for a meetup with the marital status required, with two required checks and with none: without the check, during the review, after each rejection and after the approval.
- Tests show that a new date without an explicit list requires the marital status, and that every sample date except the two named ones requires it, also the other dates of the same meetup.
- Tests show that a value cannot change while a paid order needs it.
- Tests show that another member gets the same answers for an entered, a rejected, an open and an ended fact, in each place that shows it.
- Tests show that no answer for another member has the exact job.
- Tests show that the operator gets no name, no phone number and no identifier of a member.
- Tests cover the upload without a session, above the size limit, of a file that is not a sample, and of a sample with one changed byte. Tests show that the database has nothing of a refused file.
- On the phone, a file that is not a sample causes no request.
- In a browser and the app, one member goes through an upload, a rejection, a second upload and an approval.
- The `README.md` explains how to try each result, says which meetups work without a check, that all others need an approval on the operator page and so `ADMIN_PASSWORD`, and no longer says that there are no identity checks without this exception.
- The FAQ explains both marks.

## Decide later

- Whether others, or the rules of a meetup, tell apart a member whose document was rejected as a wrong document and a member whose document shows a marriage. For now both look the same as no check. The record keeps the reason of each rejection, so a later decision needs no new data.

## Order of work

1. Issue #13 closes with the approval of this document.
2. Issue #14 builds it.
3. Issue #15 checks the camera and the file on a physical phone. Its text changes first: the camera reads the code of a printed sample and does not submit a photo. The attached file is really uploaded.
4. A new issue describes the meetups for certain values of a checked fact.

## Left to the builder

Names, table layout, component structure, page layout, the package for the file choice, how the app recognizes a sample, and the exact wording of screens, within the rules above and the existing Korean tone.
