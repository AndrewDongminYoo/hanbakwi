# Meetups for certain job groups: design

Status: approved on 2027-01-02.

Items marked **(call)** are choices made while writing this document. They were not requested, and they can be changed.
A mark on a sentence that introduces a section, a list or a table covers all of it, except a decision that the text names as requested.

## Intent

Some members look for a partner with a certain kind of job.
A meetup that only checked members of certain job groups can join gives them this, and nobody has to doubt it.

The job groups of today are too rough for such a condition.
"의료·법률" joins two different worlds, and "공공·기타" joins civil servants with everybody who fits nowhere.

## Requested rules

Decided on 2027-01-02:

- There are 14 job groups, as in the table below.
- A condition is about the job group and not about the exact job.
- Each date of a meetup has its own condition, separately for men and women. One of them can be without a condition.
- A gender with a condition needs the check of the job. The entry of the member alone is not enough.
- A member who does not fit still sees the meetup, and learns why an application is not possible.
- The education is not a condition.

## Job groups

The names and the examples were agreed. Every place where somebody chooses a group shows the examples: the signup, the change in the "인증" screen and the review by the operator **(call)**.

| Job group          | Examples                         |
| ------------------ | -------------------------------- |
| 의료·보건          | 의사, 약사, 간호사               |
| 법률·세무·회계     | 변호사, 세무사, 회계사           |
| 공무원·공공기관    | 공무원, 공기업, 경찰, 소방, 군인 |
| 교육               | 교사, 교수, 강사                 |
| 연구               | 연구원, 박사 과정                |
| 금융·보험          | 은행, 증권, 보험                 |
| IT·데이터          | 개발자, 데이터 분석가            |
| 엔지니어·제조·건설 | 설계, 생산, 건축                 |
| 기획·마케팅        | 기획자, 마케터                   |
| 경영·사무          | 인사, 총무, 재무                 |
| 디자인·콘텐츠      | 디자이너, 작가, PD               |
| 영업·유통          | 영업, 무역, MD                   |
| 서비스·자영업      | 요식업, 미용, 사업자             |
| 기타               | 위에 없는 직업                   |

- The groups keep this order everywhere, with "기타" at the end.
- A person can fit two groups. The kind of work decides and not the employer, so a teacher at a public school belongs to "교육". The text at the choice says so **(call)**.
- When the operator reads another group in the document, the submission is rejected with `mismatch`, as today.
- Smaller groups make a guess about a person in the attendee list a little easier. This is accepted, because the list has only the birth-year band, the job group and its check.

## Goals

1. A date can be open only for certain job groups, for men, for women or for both.
2. Everybody at such a date has a checked job of one of these groups, if the condition is for their gender.
3. A member sees before an application whether they fit, and what is missing.

## Non-goals

This list is **(call)**, except the exact job and the education.

- A condition about the exact job or the education.
- A screen for the operator to set a condition. Meetups come from the sample data today.
- A filter for dates that fit the own job group.
- A different price or another minimum of people for such a date.
- A condition "everybody except these groups".

## Failure conditions

The project fails if any of these is true, even if everything else works:

- A member of a gender with a condition applies, waits or checks in without a checked job of an allowed group.
- A member is asked to submit a document for a date that they cannot join even with an approval.
- A member pays, and then loses the place because of a change of the own job group.
- The condition for one gender stops a member of the other one.

## Rules

This section is **(call)**, except what "Requested rules" says.

- A date has for each gender either no condition or a list of at least one job group. The database refuses an empty list and an unknown group.
- For a gender with a condition, the job is a required check in addition to the list of required checks of the date. Nobody has to write it there too.
- The rule is in `packages/domain`, next to the one for the birth year. The application, the waitlist, an offer and the check-in all use it, as for the required checks.
- **Does not fit:** the entered job group is not in the list, with or without a check. The member sees: "이 일정은 {직군} 직군만 신청할 수 있어요." No document is asked for: the list of missing checks is empty for this member, also when the page for the application is opened directly.
- **Fits without a check:** the member sees the missing checks, as today, with the job among them.
- The order of the reasons stays. "Does not fit" comes directly after the birth year and before the missing checks.
- While a paid order exists for a coming date with a condition for the gender of the member, the job group cannot change, by the rule that exists for required checks.
- A change of the job group removes the member from the waitlist of each date that they then cannot join without a new check, also by the rule that exists.
- The recommendations leave out dates that do not fit, as they do for the birth year. The home screen, the search, the meetup page and the bookmarks still show them, also as for the birth year.
- The start of the rounds checks in a sample person only when the person fits.

## What everybody sees

This section is **(call)**.

- A date with a condition shows it for both genders, also to a visitor: "남 의료·보건, 법률·세무·회계 · 여 직군 제한 없음". A date without one shows nothing about job groups.
- The required checks of a date are those for the gender of the member. For a visitor, and for a date where only one gender needs the job, the text names the gender: "필수 인증: 혼인 여부, 직장(남)".
- The FAQ explains such a date in one question.

## Sample data

This section is **(call)**.

- Two new meetups in the program "취향 테마" show both forms:
  - "삼성 의료·법률 전문직 모임": men of "의료·보건" and "법률·세무·회계", women without a condition.
  - "광화문 공무원·교사 모임": men and women of "공무원·공공기관" and "교육".
- Both are in a region that exists and have their own description, because the text of "취향 테마" is about shared interests.
- Each has one date in 6 to 10 days, with at least 6 people of each gender and free seats for both. Everybody on it fits the condition and has the checks that it needs.
- The job groups of the sample people use all 14 groups.
- The sample documents have one job document for each of the 14 groups. The names and employers stay fictional.

## Data

This section is **(call)**. The schema version goes up, and there are no migrations.

- For each date: the allowed job groups of men and of women, each optional.

## Done when

- `pnpm typecheck`, `pnpm test` and `pnpm build` pass.
- Tests cover an application, the waitlist, an offer and a check-in for a member who fits with a check, fits without one, does not fit with a check and does not fit without one, for a condition on the own gender, on the other one and on both.
- Tests show that a member who does not fit gets the reason about the job group and not the one about a missing check.
- Tests cover the change of the job group with a paid order and with a place on the waitlist.
- Tests show that the database refuses an empty list and an unknown job group.
- Tests show that everybody on a sample date fits its condition, and that the sample people use all groups.
- Tests show that the recommendations leave out a date that does not fit, and that the home screen and the search show it.
- In browsers, one member gets both documents approved and applies to the first new meetup, and another one sees why they cannot.
- The `README.md` says how to try such a date.

## Order of work

1. The approval of this document answers the open questions of issue #35.
2. Issue #35 builds it in one pull request.

## Left to the builder

Names, table layout, component structure, page layout, and the exact wording of screens, within the rules above and the existing Korean tone.
