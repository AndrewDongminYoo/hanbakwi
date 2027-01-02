import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DAY,
  kstDayNumber,
  type Fact,
  type Gender,
  type Home,
  type JobGroup,
  type MeetupList,
  type Payment,
  type Recommendations,
} from "@hanbakwi/domain";
import { offerDraft } from "../src/server/offers.ts";
import { app, consents, START } from "./app.ts";
import { code, meetup, MINUTE, type App } from "./meetup.ts";

type Refusal = { code: string; message: string };
const DOCTORS: JobGroup[] = ["의료·보건", "법률·세무·회계"];
const FITS = "의료·보건";
const OTHER = "교육";

type Groups = readonly JobGroup[] | null;
/** Sets who can take part in a date. */
function limit(a: App, id: string, male: Groups, female: Groups = null) {
  const list = (groups: Groups) => groups && JSON.stringify(groups);
  a.db
    .prepare("UPDATE schedules SET jobs_male = ?, jobs_female = ? WHERE id = ?")
    .run(list(male), list(female), id);
}
/** Gives a job group and its mark directly, for a test that is not about the review. */
const setJob = (a: App, id: string, group: string, checked: boolean) =>
  a.db
    .prepare("UPDATE users SET job_group = ?, job_title = ?, job_checked_at = ? WHERE id = ?")
    .run(group, checked ? "직업" : null, checked ? 1 : null, id);
async function member(a: App, n: number, gender: Gender, group: string, checked: boolean) {
  const token = await a.join(n, gender);
  const { id } = await a.me(token);
  setJob(a, id, group, checked);
  return { id, token };
}
const change = (a: App, token: string, jobGroup: string) =>
  a.call<Refusal>("POST", "/facts", token, { jobGroup });

/** What a man gets for each kind of job, by who has a condition. */
type Limits = readonly [male: Groups, female: Groups];
const CASES: Array<{ limits: Limits; results: Array<string | null> }> = [
  { limits: [DOCTORS, null], results: [null, "checkRequired", "jobGroup", "jobGroup"] },
  { limits: [null, DOCTORS], results: [null, null, null, null] },
  { limits: [DOCTORS, DOCTORS], results: [null, "checkRequired", "jobGroup", "jobGroup"] },
];
const KINDS = [
  [FITS, true],
  [FITS, false],
  [OTHER, true],
  [OTHER, false],
] as const;

test("a condition decides about an application, the waitlist and a check-in", async () => {
  for (const { limits, results } of CASES)
    for (const [i, [group, checked]] of KINDS.entries()) {
      const a = app();
      const { id, token } = await member(a, 1, "male", group, checked);
      const expected = results[i] ?? null;
      const where = `${JSON.stringify(limits)} ${group} ${checked}`;
      const date = await a.onDay(token, 14);
      limit(a, date.id, ...limits);
      const view = await a.onDay(token, 14);
      assert.equal(view.block, expected, where);
      assert.deepEqual(view.missingChecks, expected === "checkRequired" ? ["job"] : [], where);

      const day = meetup(a, START);
      limit(a, day.id, ...limits);
      day.book(id);
      const entered = await day.enter(token);
      assert.deepEqual(code(entered), expected ? [409, expected] : [200, undefined], where);

      const full = await a.onDay(token, 13);
      limit(a, full.id, ...limits);
      a.db.prepare("UPDATE schedules SET cap_male = 0 WHERE id = ?").run(full.id);
      const waits = await a.call<Refusal>("PUT", `/waitlist/${full.id}`, token);
      assert.deepEqual(code(waits), expected ? [409, expected] : [200, undefined], where);

      const bought = await a.buy(token, date.id);
      assert.deepEqual(code(bought), expected ? [409, expected] : [200, undefined], where);
    }
});

test("the refusal names the job groups of the date", async () => {
  const a = app();
  const { token } = await member(a, 1, "male", OTHER, true);
  const { id } = await a.onDay(token, 14);
  limit(a, id, DOCTORS);
  const refused = (await a.buy(token, id)).data as unknown as Refusal;
  assert.equal(refused.message, "이 일정은 의료·보건, 법률·세무·회계 직군만 신청할 수 있어요.");
  const seen = await a.onDay(null, 14);
  assert.deepEqual(seen.jobGroups, { female: null, male: DOCTORS });
  assert.deepEqual([seen.block, seen.missingChecks], [null, []]);
});

test("an offer goes only to people who fit and have the check", () => {
  const a = app();
  const row = a.db.prepare("SELECT id FROM schedules WHERE meetup_id = 'm18'").get();
  const id = String(row?.id);
  const draft = () => offerDraft(a.db, id, "male", START).recipients.map((r) => r.id);
  const [fits, unchecked, other] = draft();
  assert.ok(fits && unchecked && other);
  const everybody = draft();
  limit(a, id, null, DOCTORS);
  assert.deepEqual(draft(), everybody);
  for (const person of everybody) setJob(a, person, OTHER, true);
  setJob(a, fits, FITS, true);
  setJob(a, unchecked, FITS, false);
  limit(a, id, DOCTORS);
  assert.deepEqual(draft(), [fits]);
});

test("a paid date keeps the job group only for the gender with the condition", async () => {
  const cases: Array<[Limits, [number, string?]]> = [
    [
      [DOCTORS, null],
      [409, "factInUse"],
    ],
    [
      [null, DOCTORS],
      [200, undefined],
    ],
  ];
  for (const [limits, expected] of cases) {
    const a = app();
    const { token } = await member(a, 1, "male", FITS, true);
    const { id } = await a.onDay(token, 14);
    limit(a, id, ...limits);
    assert.equal((await a.buy(token, id)).status, 200);
    assert.deepEqual(code(await change(a, token, OTHER)), expected);
  }
});

test("a changed job group leaves the waitlist of a date for the own gender", async () => {
  const a = app();
  const { id, token } = await member(a, 1, "male", FITS, true);
  const [own, other] = [await a.onDay(token, 14), await a.onDay(token, 13)];
  limit(a, own.id, DOCTORS);
  limit(a, other.id, null, DOCTORS);
  a.db.exec("UPDATE schedules SET cap_male = 0");
  for (const s of [own, other])
    assert.equal((await a.call("PUT", `/waitlist/${s.id}`, token)).status, 200);
  // Also a change to a group that fits, because it has no check yet.
  assert.equal((await change(a, token, "법률·세무·회계")).status, 200);
  const left = a.db.prepare("SELECT schedule_id AS s FROM waitlist WHERE user_id = ?").all(id);
  assert.deepEqual(
    left.map((r) => r.s),
    [other.id]
  );
});

test("a payment uses the job group of that moment", async () => {
  const a = app();
  const { token } = await member(a, 1, "male", FITS, true);
  const { id: scheduleId } = await a.onDay(token, 14);
  limit(a, scheduleId, DOCTORS);
  const input = { couponId: null, scheduleId, useCredit: false };
  const { cash } = (await a.call<Payment>("POST", "/quote", token, input)).data;
  await change(a, token, OTHER);
  const paid = await a.call<Refusal>("POST", "/orders", token, {
    ...input,
    consents,
    expectedCash: cash,
  });
  assert.deepEqual(code(paid), [409, "jobGroup"]);
});

test("the database refuses a broken condition", () => {
  const a = app();
  for (const column of ["jobs_male", "jobs_female"])
    for (const value of [
      "[]",
      '"의료·보건"',
      "{}",
      "no",
      '["의사"]',
      "[null]",
      '["의료·보건",null]',
    ]) {
      assert.throws(
        () => a.db.prepare(`UPDATE schedules SET ${column} = ? WHERE id = 's001'`).run(value),
        `${column} ${value}`
      );
      assert.throws(
        () =>
          a.db
            .prepare(
              `INSERT INTO schedules (id, meetup_id, starts_at, venue, list_male, list_female, cap_male, cap_female, ${column})
              VALUES ('x', 'm01', 0, '', 0, 0, 1, 1, ?)`
            )
            .run(value),
        `${column} ${value}`
      );
    }
  limit(a, "s001", DOCTORS, [FITS]);
});

test("only the recommendations leave out a date that does not fit", async () => {
  const a = app();
  const { token } = await member(a, 1, "male", OTHER, true);
  a.db.exec("UPDATE schedules SET jobs_male = NULL, jobs_female = NULL");
  const ids = (cards: Array<{ id: string }>) => cards.map((c) => c.id);
  const read = async () => {
    const r = (await a.call<Recommendations>("GET", "/recommendations", token)).data;
    return [...ids(r.promo), ...ids(r.closing)];
  };
  const target = (await read())[0] ?? "";
  assert.ok(target);
  await a.call("PUT", `/bookmarks/${target}`, token);
  a.db
    .prepare("UPDATE schedules SET jobs_male = ? WHERE meetup_id = ?")
    .run(JSON.stringify(DOCTORS), target);
  assert.ok(!(await read()).includes(target));
  const list = (await a.call<MeetupList>("GET", "/meetups", token)).data;
  const marked = (await a.call<MeetupList>("GET", "/bookmarks", token)).data;
  assert.ok(ids(list.items).includes(target) && ids(marked.items).includes(target));
  const home = (await a.call<Home>("GET", "/home", token)).data;
  const before = new Set(ids([...home.nearby, ...home.themed, ...home.thisWeek]));
  a.db.exec("UPDATE schedules SET jobs_male = NULL");
  const again = (await a.call<Home>("GET", "/home", token)).data;
  assert.deepEqual(new Set(ids([...again.nearby, ...again.themed, ...again.thisWeek])), before);
});
