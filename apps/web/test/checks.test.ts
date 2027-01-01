import assert from "node:assert/strict";
import { test } from "node:test";
import {
  kstDayNumber,
  type Cupids,
  type DayView,
  type Fact,
  type MatchSession,
  type Roster,
} from "@hanbakwi/domain";
import { offerDraft } from "../src/server/offers.ts";
import { app, START } from "./app.ts";
import { code, END, meetup, MINUTE, talked, type App, type Person } from "./meetup.ts";

type Refusal = { code: string };
const COLUMNS: Record<Fact, string> = {
  education: "education = '대졸', education_checked_at = 1",
  job: "job_title = '비밀 직업', job_checked_at = 1",
  marital: "marital_checked_at = 1",
};
/** Gives a mark directly, for a test that is not about the review. */
const mark = (a: App, id: string, fact: Fact) =>
  a.db.exec(`UPDATE users SET ${COLUMNS[fact]} WHERE id = '${id}'`);
const require = (a: App, scheduleId: string, facts: Fact[]) =>
  a.db
    .prepare("UPDATE schedules SET required_checks = ? WHERE id = ?")
    .run(JSON.stringify(facts), scheduleId);

test("every date needs the marital status, except the two for a try", async () => {
  const a = app();
  const { id } = await a.me(await a.join(1));
  meetup(a, START, "m07", "without-a-list");
  const rows = a.db.prepare("SELECT id, meetup_id AS m, required_checks AS r FROM schedules").all();
  assert.deepEqual(
    rows.filter((r) => r.r !== '["marital"]').map((r) => [r.id, r.r]),
    [
      ["ready", "[]"],
      [`demo-${id}`, "[]"],
    ]
  );
  assert.ok(rows.filter((r) => r.m === "m07").length > 2);
});

test("without the check, nobody applies, waits or checks in", async () => {
  const a = app();
  const token = await a.join(1, "male", undefined, { checked: false });
  const { id } = await a.me(token);
  const open = await a.onDay(token, 14);
  assert.deepEqual([open.block, open.missingChecks], ["checkRequired", ["marital"]]);
  assert.deepEqual(code(await a.buy(token, open.id)), [409, "checkRequired"]);
  a.db.prepare("UPDATE schedules SET cap_male = 0 WHERE id = ?").run(open.id);
  const wait = () => a.call<Refusal>("PUT", `/waitlist/${open.id}`, token);
  assert.deepEqual(code(await wait()), [409, "checkRequired"]);

  const day = meetup(a, START);
  day.book(id);
  for (let i = 0; i < 6; i += 1)
    assert.deepEqual(code(await day.enter(token, "wrong!")), [409, "checkRequired"]);
  mark(a, id, "marital");
  assert.equal((await wait()).status, 200);
  assert.equal((await day.enter(token)).status, 200);
});

test("a visitor sees what a date needs, and nothing is missing", async () => {
  const a = app();
  const s = await a.onDay(null, 14);
  assert.deepEqual([s.requiredChecks, s.missingChecks, s.block], [["marital"], [], null]);
});

test("the date for a try works without a check", async () => {
  const a = app();
  const token = await a.join(1, "male", undefined, { checked: false });
  assert.equal((await a.buy(token, "ready")).status, 200);
  a.clock.now += 30 * MINUTE;
  const wrong = await a.call<Refusal>("POST", "/days/ready/check-in", token, { code: "wrong!" });
  assert.deepEqual(code(wrong), [400, "checkInCode"]);
});

test("a date can need two checks", async () => {
  const a = app();
  const token = await a.join(1);
  const { id } = await a.me(token);
  const { id: schedule } = await a.onDay(token, 14);
  require(a, schedule, ["marital", "job"]);
  assert.deepEqual((await a.onDay(token, 14)).missingChecks, ["job"]);
  assert.deepEqual(code(await a.buy(token, schedule)), [409, "checkRequired"]);
  mark(a, id, "job");
  assert.equal((await a.buy(token, schedule)).status, 200);
});

test("an offer goes only to members with the check", async () => {
  const a = app();
  const row = a.db
    .prepare(
      `SELECT s.id, s.starts_at AS at FROM schedules s WHERE s.meetup_id IN ('m17', 'm18') ORDER BY s.starts_at`
    )
    .all()
    .find((r) => kstDayNumber(Number(r.at)) - kstDayNumber(START) <= 5);
  const scheduleId = String(row?.id);
  const gender = (["male", "female"] as const).find((g) => {
    try {
      return offerDraft(a.db, scheduleId, g, START).recipients.length > 0;
    } catch {
      return false;
    }
  });
  assert.ok(gender);
  const ids = () => offerDraft(a.db, scheduleId, gender, START).recipients.map((r) => r.id);
  const [first, ...others] = ids();
  a.db.prepare("UPDATE users SET marital_checked_at = NULL WHERE id = ?").run(first ?? "");
  assert.deepEqual(ids(), others);
});

/** Everything that the member can read about other people. */
async function aboutOthers(a: App, p: Person) {
  const read = async <T>(path: string) => (await a.call<T>("GET", path, p.token)).data;
  return {
    cupids: await read<Cupids>("/cupids"),
    day: await read<DayView>("/days/day"),
    matches: await read<MatchSession[]>("/matches"),
    roster: await read<Roster>("/schedules/day/roster"),
  };
}

test("each place shows the marks, and only the profile has more than the job group", async () => {
  const { id, man, r, woman } = await talked();
  for (const fact of ["job", "education", "marital"] as const) mark(r.a, man.id, fact);
  const facts = { education: { checked: true, level: "대졸" }, maritalChecked: true };

  const other = r.woman(2);
  const connected = (await r.connect(r.man(2), { number: 2 })).data.connection;
  assert.ok(connected);
  mark(r.a, r.man(2).id, "job");
  const running = await aboutOthers(r.a, other);
  assert.equal(running.day.connection?.profile.jobChecked, true);
  assert.deepEqual(running.day.connection?.profile.education, null);

  r.a.clock.now = END + 60 * MINUTE;
  const sent = await r.a.call("POST", "/cupids", man.token, {
    connectionId: id,
    expectedCash: 30_000,
    useCredit: false,
  });
  assert.equal(sent.status, 200);
  const seen = await aboutOthers(r.a, woman);
  const [cupid] = seen.cupids.received;
  assert.equal(cupid?.person.jobChecked, true);
  assert.deepEqual(
    { education: cupid?.profile?.education, maritalChecked: cupid?.profile?.maritalChecked },
    facts
  );
  assert.equal(seen.day.results?.people[0]?.jobChecked, true);
  assert.ok(seen.roster.people.some((p) => p.jobChecked));
  assert.ok(seen.matches.some((m) => m.people.some((p) => p.jobChecked)));
  for (const part of [seen.day, seen.matches, seen.roster])
    assert.ok(!/대졸|maritalChecked/.test(JSON.stringify(part)));
  assert.ok(!JSON.stringify([running, seen]).includes("비밀 직업"));
});
