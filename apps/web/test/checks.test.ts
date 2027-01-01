import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  CHECK_REVIEW_MS,
  kstDayNumber,
  sampleById,
  sampleCode,
  SAMPLES,
  UPLOAD_LIMIT,
  type AdminCheck,
  type Cupids,
  type DayView,
  type Fact,
  type Found,
  type MatchSession,
  type Me,
  type MyChecks,
  type Roster,
} from "@hanbakwi/domain";
import { userByToken } from "../src/server/auth.ts";
import { saveFacts } from "../src/server/checks.ts";
import { offerDraft } from "../src/server/offers.ts";
import { handle } from "../src/server/router.ts";
import { app, START } from "./app.ts";
import {
  anonymous,
  code,
  END,
  meetup,
  MINUTE,
  PASSWORD,
  start,
  venue,
  talked,
  type App,
  type Person,
} from "./meetup.ts";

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

test("the start checks in only the sample people with the required checks", async () => {
  const a = app();
  require(a, "ready", ["marital", "job"]);
  const people = a.db
    .prepare(
      `SELECT u.id, u.job_checked_at IS NOT NULL AS job FROM orders o JOIN users u ON u.id = o.user_id
      WHERE o.schedule_id = 'ready' AND o.status = 'paid'`
    )
    .all();
  assert.deepEqual([...new Set(people.map((w) => w.job))].sort(), [0, 1]);
  a.clock.now += 30 * MINUTE;
  const cookie = await a.operator(PASSWORD);
  const seen = (await venue(a, cookie, "ready")).data;
  assert.deepEqual(
    [seen.present, seen.paid],
    [
      { female: 1, male: 1 },
      { female: 2, male: 2 },
    ]
  );
  assert.equal((await start(a, cookie, "ready")).status, 200);
  const came = a.db
    .prepare("SELECT user_id AS id FROM check_ins WHERE schedule_id = 'ready'")
    .all();
  assert.deepEqual(
    came.map((c) => c.id).sort(),
    people
      .filter((w) => w.job)
      .map((w) => w.id)
      .sort()
  );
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
  // Two of the six members have a checked job. In the evening, every second sample person has one.
  assert.equal(seen.roster.people.filter((p) => p.jobChecked).length, 2);
  assert.equal(seen.roster.people.length, 6);
  const evening = seen.matches.find((m) => m.people.length > 0);
  assert.deepEqual(
    evening?.people.map((p) => p.jobChecked),
    [true, false, true, false, true, false]
  );
  for (const part of [seen.day, seen.matches, seen.roster])
    assert.ok(!/대졸|maritalChecked/.test(JSON.stringify(part)));
  assert.ok(!JSON.stringify([running, seen]).includes("비밀 직업"));
});

type Checks = MyChecks & Refusal;
const FILE = (id: string) => readFileSync(join(import.meta.dirname, `../public/samples/${id}.png`));
/** Sends bytes as the app does. */
async function upload(
  a: App,
  token: string | null,
  fact: string,
  body: BodyInit,
  headers: Record<string, string> = {}
) {
  const response = await handle(
    new Request(`http://test/api/checks/${fact}/file`, {
      body,
      // Node needs this for a stream.
      ...(body instanceof ReadableStream && { duplex: "half" }),
      headers: {
        "content-type": "application/octet-stream",
        ...(token && { authorization: `Bearer ${token}` }),
        ...headers,
      },
      method: "POST",
    }),
    a.db,
    () => a.clock.now
  );
  return { data: (await response.json()) as Checks, status: response.status };
}
const scan = (a: App, token: string, fact: string, id: string) =>
  a.call<Checks>("POST", `/checks/${fact}/code`, token, {
    code: sampleCode(sampleById(id) ?? assert.fail(id)),
  });
const facts = (a: App, token: string, jobGroup: string, education: string | null = null) =>
  a.call<Checks>("POST", "/facts", token, { education, jobGroup });
const factOf = (checks: MyChecks, fact: Fact) =>
  checks.facts.find((f) => f.fact === fact) ?? assert.fail(fact);
const checksOf = async (a: App, token: string) =>
  (await a.call<Checks>("GET", "/checks", token)).data;
const stored = (a: App) =>
  a.db
    .prepare("SELECT fact, value, result, copy IS NOT NULL AS copy FROM submissions ORDER BY rowid")
    .all()
    .map((r) => [r.fact, r.value, r.result, r.copy]);
async function openFile(a: App, token: string | null, id: string) {
  const response = await handle(
    new Request(`http://test/api/checks/files/${id}`, {
      headers: token ? { authorization: `Bearer ${token}` } : {},
    }),
    a.db,
    () => a.clock.now
  );
  const bytes = Buffer.from(await response.arrayBuffer());
  return { bytes, headers: response.headers, status: response.status };
}
const newcomer = (a: App, n = 1) => a.join(n, "male", undefined, { checked: false });

test("a member submits each fact, by a file and by a code", async () => {
  const a = app();
  const token = await newcomer(a);
  const empty = await checksOf(a, token);
  assert.deepEqual(
    empty.facts.map((f) => [f.fact, f.state]),
    [
      ["marital", "empty"],
      ["job", "entered"],
      ["education", "empty"],
    ]
  );
  assert.deepEqual(code(await scan(a, token, "education", "education-university")), [
    409,
    "noValue",
  ]);
  await facts(a, token, "개발·데이터", "대졸");
  const first = await upload(a, token, "marital", FILE("family-single"));
  assert.equal(first.status, 200, JSON.stringify(first.data));
  const marital = factOf(first.data, "marital");
  assert.deepEqual(
    [marital.state, marital.endsAt, marital.reason],
    ["review", START + CHECK_REVIEW_MS, null]
  );
  assert.equal((await scan(a, token, "job", "job-data")).status, 200);
  assert.equal((await upload(a, token, "education", FILE("education-university"))).status, 200);
  assert.deepEqual(stored(a), [
    ["marital", null, null, 1],
    ["job", "개발·데이터", null, 1],
    ["education", "대졸", null, 1],
  ]);
});

test("the list of samples has the hash of each file", () => {
  for (const s of SAMPLES)
    assert.equal(createHash("sha256").update(FILE(s.id)).digest("hex"), s.sha256, s.id);
});

test("a repeated submission keeps the first one", async () => {
  const a = app();
  const token = await newcomer(a);
  const first = await upload(a, token, "marital", FILE("family-single"));
  a.clock.now += MINUTE;
  const again = await upload(a, token, "marital", FILE("family-married"));
  assert.deepEqual(factOf(again.data, "marital"), factOf(first.data, "marital"));
  assert.equal(stored(a).length, 1);
  const id = factOf(again.data, "marital").submissionId ?? "";
  assert.deepEqual((await openFile(a, token, id)).bytes, FILE("family-single"));
});

test("a fact with the mark needs no document", async () => {
  const a = app();
  assert.deepEqual(code(await scan(a, await a.join(1), "marital", "family-single")), [
    409,
    "checked",
  ]);
});

test("nothing of another file is kept or logged", async (t) => {
  const a = app();
  const token = await newcomer(a);
  const logs = (["debug", "error", "info", "log", "warn"] as const).map((name) =>
    t.mock.method(console, name, () => undefined)
  );
  const changed = FILE("family-single");
  changed[changed.length - 1] = (changed.at(-1) ?? 0) ^ 1;
  const big = new Uint8Array(UPLOAD_LIMIT + 1);
  let pulled = 0;
  const endless = () =>
    new ReadableStream({
      pull(c) {
        pulled += 1;
        c.enqueue(new Uint8Array(64 * 1024));
      },
    });
  for (const [body, headers, expected] of [
    ["주민등록번호가 있는 진짜 서류", {}, [400, "notSample"]],
    ["", {}, [400, "notSample"]],
    [changed, {}, [400, "notSample"]],
    [big, { "content-length": String(big.length) }, [413, "fileTooLarge"]],
    [big, {}, [413, "fileTooLarge"]],
    [endless(), { "content-length": "10" }, [413, "fileTooLarge"]],
    [endless(), {}, [413, "fileTooLarge"]],
    [FILE("family-single"), { "content-type": "image/png" }, [415, "contentType"]],
  ] as const)
    assert.deepEqual(code(await upload(a, token, "marital", body, headers)), expected);
  assert.ok(pulled < 60, "the server stops at the limit");
  assert.deepEqual(code(await upload(a, null, "marital", endless())), [401, "signInRequired"]);
  assert.equal((await upload(a, token, "other", FILE("family-single"))).status, 404);
  for (const value of ["hanbakwi-sample:other", "family-single", ""])
    assert.deepEqual(
      code(await a.call<Checks>("POST", "/checks/marital/code", token, { code: value })),
      [400, "notSample"]
    );
  assert.deepEqual(stored(a), []);
  for (const log of logs) assert.equal(log.mock.callCount(), 0);
});

test("only the member reads the document, until a withdrawal or the end", async () => {
  const a = app();
  const [token, other] = [await newcomer(a), await newcomer(a, 2)];
  const submit = async () =>
    factOf((await scan(a, token, "marital", "family-single")).data, "marital").submissionId ?? "";
  const first = await submit();
  const own = await openFile(a, token, first);
  assert.deepEqual([own.status, own.bytes], [200, FILE("family-single")]);
  assert.equal(own.headers.get("content-type"), "image/png");
  assert.equal(own.headers.get("cache-control"), "no-store");
  const [refused, unknown] = [await openFile(a, other, first), await openFile(a, other, "nobody")];
  assert.deepEqual([refused.status, refused.bytes], [404, unknown.bytes]);
  assert.equal((await openFile(a, null, first)).status, 401);

  const withdraw = (who: string, id: string) =>
    a.call<Checks>("DELETE", `/checks/submissions/${id}`, who);
  await withdraw(other, first);
  assert.equal((await openFile(a, token, first)).status, 200);
  assert.equal(factOf((await withdraw(token, first)).data, "marital").state, "empty");
  assert.equal((await openFile(a, token, first)).status, 404);

  const second = await submit();
  await withdraw(token, first);
  assert.equal(factOf(await checksOf(a, token), "marital").submissionId, second);
  a.clock.now = START + CHECK_REVIEW_MS - 1;
  assert.equal((await openFile(a, token, second)).status, 200);
  a.clock.now += 1;
  assert.equal((await openFile(a, token, second)).status, 404);
  assert.deepEqual(stored(a), [
    ["marital", null, "withdrawn", 0],
    ["marital", null, "ended", 0],
  ]);
  const ended = factOf(await checksOf(a, token), "marital");
  assert.deepEqual([ended.state, ended.submissionId], ["ended", null]);
  await a.me(token);
  const notes = (await a.me(token)).notifications.filter((n) => n.text.includes("7일"));
  assert.deepEqual(
    notes.map((n) => n.createdAt),
    [START + CHECK_REVIEW_MS]
  );
  await submit();
  assert.equal(factOf(await checksOf(a, token), "marital").state, "review");
});

test("a changed value loses the mark, and the old value does not bring it back", async () => {
  const a = app();
  const token = await a.join(1);
  const { id } = await a.me(token);
  mark(a, id, "job");
  mark(a, id, "education");
  const before = await checksOf(a, token);
  assert.deepEqual((await facts(a, token, "개발·데이터", "대졸")).data.facts, before.facts);
  const states = (c: MyChecks) => c.facts.map((f) => f.state);
  assert.deepEqual(states((await facts(a, token, "교육·연구", "고졸")).data), [
    "checked",
    "entered",
    "entered",
  ]);
  const back = (await facts(a, token, "개발·데이터", "대졸")).data;
  assert.deepEqual([states(back), back.jobTitle], [["checked", "entered", "entered"], null]);
  assert.equal(
    factOf((await facts(a, token, "개발·데이터", null)).data, "education").state,
    "empty"
  );
  for (const body of [
    { education: "박사", jobGroup: "개발·데이터" },
    { education: null, jobGroup: "없는 직군" },
    { jobGroup: null },
  ])
    assert.equal((await a.call("POST", "/facts", token, body)).status, 400);
});

test("a change of one fact leaves the other one as it is", async () => {
  const a = app();
  const token = await a.join(1);
  const { id } = await a.me(token);
  await facts(a, token, "교육·연구");
  mark(a, id, "job");
  // An old screen of another phone still shows the first job group.
  const answer = await a.call<Checks>("POST", "/facts", token, { education: "고졸" });
  assert.deepEqual(
    [answer.data.jobGroup, factOf(answer.data, "job").state, answer.data.education],
    ["교육·연구", "checked", "고졸"]
  );
  const next = await a.call<Checks>("POST", "/facts", token, { jobGroup: "금융·회계" });
  assert.deepEqual([next.data.jobGroup, next.data.education], ["금융·회계", "고졸"]);
});

test("a changed value closes its submission, and an old rejection stays hidden", async () => {
  const a = app();
  const token = await a.join(1);
  await scan(a, token, "job", "job-data");
  a.db.exec(
    "UPDATE submissions SET result = 'rejected', reason = 'mismatch', copy = NULL, decided_at = 1"
  );
  const rejected = factOf(await checksOf(a, token), "job");
  assert.deepEqual([rejected.state, rejected.reason], ["rejected", "mismatch"]);
  await facts(a, token, "교육·연구");
  const open = factOf((await scan(a, token, "job", "job-teaching")).data, "job").submissionId;
  const back = factOf((await facts(a, token, "개발·데이터")).data, "job");
  assert.deepEqual([back.state, back.reason, back.submissionId], ["entered", null, null]);
  assert.equal((await openFile(a, token, open ?? "")).status, 404);
});

test("a change at the end of the 7 days still ends the submission", async () => {
  const a = app();
  const token = await a.join(1);
  await scan(a, token, "job", "job-data");
  const user = userByToken(a.db, token, START);
  assert.ok(user);
  // The time limit lies between the settlement of the request and its transaction.
  const end = START + CHECK_REVIEW_MS;
  saveFacts(a.db, user, { jobGroup: "교육·연구" }, () => end);
  assert.deepEqual(stored(a), [["job", "개발·데이터", "ended", 0]]);
  a.clock.now = end;
  assert.ok((await a.me(token)).notifications.some((n) => n.text.includes("7일")));
});

test("a value that a paid meetup needs cannot change before its end", async () => {
  const a = app();
  const day = meetup(a, START + 60 * MINUTE);
  require(a, day.id, ["marital", "job"]);
  const { id, token } = await day.member(1);
  mark(a, id, "job");
  const change = async (group: string) => code(await facts(a, token, group));
  assert.deepEqual(await change("교육·연구"), [409, "factInUse"]);
  assert.equal((await facts(a, token, "개발·데이터", "대졸")).status, 200);
  a.clock.now = START + 90 * MINUTE;
  assert.deepEqual(await change("교육·연구"), [409, "factInUse"]);
  a.db.exec("UPDATE orders SET status = 'cancelled' WHERE schedule_id = 'day'");
  assert.equal((await facts(a, token, "교육·연구")).status, 200);
  mark(a, id, "job");
  a.db.exec("UPDATE orders SET status = 'paid' WHERE schedule_id = 'day'");
  a.clock.now = START + 24 * 60 * MINUTE;
  assert.equal((await facts(a, token, "금융·회계")).status, 200);
});

test("a changed job leaves the waitlist of each date that needs it", async () => {
  const a = app();
  const [token, buyer] = [await a.join(1), await a.join(2)];
  const { id } = await a.me(token);
  mark(a, id, "job");
  mark(a, (await a.me(buyer)).id, "job");
  const needs = await a.onDay(token, 14);
  const other = (await a.schedules("m02", token)).find((s) => s.block !== "age");
  assert.ok(other);
  require(a, needs.id, ["marital", "job"]);
  a.db
    .prepare(
      "UPDATE schedules SET cap_male = (SELECT count(*) + 1 FROM orders o JOIN users u ON u.id = o.user_id WHERE o.schedule_id = schedules.id AND u.gender = 'male') WHERE id = ?"
    )
    .run(needs.id);
  a.db.prepare("UPDATE schedules SET cap_male = 0 WHERE id = ?").run(other.id);
  const order = (await a.buy(buyer, needs.id)).data;
  for (const s of [needs, other])
    assert.equal((await a.call("PUT", `/waitlist/${s.id}`, token)).status, 200);
  await facts(a, token, "교육·연구");
  const left = a.db.prepare("SELECT schedule_id AS s FROM waitlist WHERE user_id = ?").all(id);
  assert.deepEqual(
    left.map((r) => r.s),
    [other.id]
  );
  const cancel = await a.call("POST", `/orders/${order.id}/cancel`, buyer, order.cancel);
  assert.equal(cancel.status, 200, JSON.stringify(cancel.data));
  assert.ok(!(await a.me(token)).notifications.some((n) => n.text.includes("빈자리")));
});

test("nobody can tell an entered fact from an open, a rejected or an ended one", async () => {
  const answers = new Set<string>();
  for (const result of ["none", "open", "rejected", "ended"]) {
    const { man, r, woman } = await talked();
    r.a.db.exec(`UPDATE users SET marital_checked_at = NULL WHERE id = '${man.id}'`);
    if (result !== "none")
      for (const [fact, sample] of [
        ["job", "job-data"],
        ["marital", "family-married"],
      ] as const)
        assert.equal((await scan(r.a, man.token, fact, sample)).status, 200);
    if (result === "rejected")
      r.a.db.exec(
        "UPDATE submissions SET result = 'rejected', reason = 'mismatch', copy = NULL, decided_at = 1"
      );
    if (result === "ended")
      r.a.db.exec("UPDATE submissions SET result = 'ended', copy = NULL, decided_at = 1");
    const connected = await r.connect(r.woman(2), { number: 1 });
    const seen = [
      connected.data,
      await aboutOthers(r.a, r.woman(2)),
      await aboutOthers(r.a, woman),
    ];
    answers.add(anonymous(seen));
  }
  assert.equal(answers.size, 1);
});

test("the own answers have the facts of the member", async () => {
  const a = app();
  const token = await a.join(1);
  await facts(a, token, "의료·법률", "고졸");
  const me: Me = await a.me(token);
  assert.deepEqual(
    [me.jobGroup, me.jobChecked, me.education, me.maritalChecked],
    ["의료·법률", false, { checked: false, level: "고졸" }, true]
  );
});

const FOUND: Record<Fact, Found> = {
  education: { fact: "education", level: "대졸" },
  job: { fact: "job", jobGroup: "개발·데이터", title: " 앱 개발자 " },
  marital: { fact: "marital", married: false },
};
/** One newcomer with an open document for each fact, and the operator. */
async function queue() {
  const a = app();
  const token = await newcomer(a);
  const { id } = await a.me(token);
  await facts(a, token, "개발·데이터", "대졸");
  for (const [fact, sample] of [
    ["marital", "family-single"],
    ["job", "job-data"],
    ["education", "education-university"],
  ] as const) {
    a.clock.now += MINUTE;
    await scan(a, token, fact, sample);
  }
  const cookie = await a.operator(PASSWORD);
  const admin = <T = AdminCheck[] & Refusal>(method: string, path: string, body?: unknown) =>
    a.call<T>(method, `/admin/checks${path}`, null, body, { cookie });
  const idOfFact = async (fact: Fact) =>
    factOf(await checksOf(a, token), fact).submissionId ?? assert.fail(fact);
  const approve = async (fact: Fact, found: unknown = FOUND[fact], submission?: string) =>
    admin("POST", `/${submission ?? (await idOfFact(fact))}/approve`, { found });
  const reject = async (fact: Fact, reason: string, found: unknown = null, submission?: string) =>
    admin("POST", `/${submission ?? (await idOfFact(fact))}/reject`, { found, reason });
  return { a, admin, approve, id, idOfFact, reject, token };
}

test("the operator sees the open documents, and nothing that names the member", async () => {
  const q = await queue();
  const list = await q.admin("GET", "");
  assert.deepEqual(
    list.data.map((c) => [c.fact, c.value, c.sentAt, c.rejections, c.lastReason]),
    [
      ["marital", null, START + MINUTE, 0, null],
      ["job", "개발·데이터", START + 2 * MINUTE, 0, null],
      ["education", "대졸", START + 3 * MINUTE, 0, null],
    ]
  );
  const me = await q.a.me(q.token);
  const phone = q.a.db.prepare("SELECT phone FROM users WHERE id = ?").get(me.id)?.phone;
  for (const secret of [me.name, me.id, String(phone)])
    assert.ok(!JSON.stringify(list.data).includes(secret));
  const cookie = await q.a.operator(PASSWORD);
  const file = await handle(
    new Request(`http://test/api/admin/checks/${await q.idOfFact("marital")}/file`, {
      headers: { cookie },
    }),
    q.a.db,
    () => q.a.clock.now
  );
  assert.deepEqual(Buffer.from(await file.arrayBuffer()), FILE("family-single"));
});

test("an approval gives the mark and deletes the document", async () => {
  const q = await queue();
  for (const fact of ["marital", "job", "education"] as const) {
    const submission = await q.idOfFact(fact);
    const answer = await q.approve(fact);
    assert.equal(answer.status, 200, JSON.stringify(answer.data));
    assert.ok(!answer.data.some((c) => c.id === submission));
    const mine = factOf(await checksOf(q.a, q.token), fact);
    assert.deepEqual([mine.state, mine.checkedAt], ["checked", q.a.clock.now]);
    assert.equal((await openFile(q.a, q.token, submission)).status, 404);
    assert.equal((await q.admin("GET", `/${submission}/file`)).status, 404);
  }
  assert.equal((await checksOf(q.a, q.token)).jobTitle, "앱 개발자");
  assert.ok(stored(q.a).every(([, , result, copy]) => result === "approved" && copy === 0));
  assert.equal(
    (await q.a.me(q.token)).notifications.filter((n) => n.text.includes("인증을 마쳤어요")).length,
    3
  );
  const date = await q.a.onDay(q.token, 14);
  assert.equal((await q.a.buy(q.token, date.id)).status, 200);
});

test("the server refuses an approval that the document does not prove", async () => {
  const q = await queue();
  const before = stored(q.a);
  for (const [fact, found] of [
    ["marital", { fact: "marital", married: true }],
    ["job", { ...FOUND.job, jobGroup: "교육·연구" }],
    ["job", { ...FOUND.job, title: " " }],
    ["education", { fact: "education", level: "고졸" }],
  ] as const)
    assert.deepEqual(code(await q.approve(fact, found)), [409, "notProved"]);
  for (const found of [FOUND.job, null, { fact: "marital" }, { fact: "marital", married: "no" }])
    assert.deepEqual(code(await q.approve("marital", found)), [400, "badRequest"]);
  assert.deepEqual(stored(q.a), before);
});

test("each rejection gives its reason, and a new document can follow", async () => {
  for (const [fact, reason, found] of [
    ["marital", "married", { fact: "marital", married: true }],
    ["marital", "wrongType", null],
    ["job", "mismatch", { ...FOUND.job, jobGroup: "교육·연구" }],
    ["education", "unreadable", null],
  ] as const) {
    const q = await queue();
    assert.equal((await q.reject(fact, reason, found)).status, 200);
    const mine = factOf(await checksOf(q.a, q.token), fact);
    assert.deepEqual([mine.state, mine.reason, mine.submissionId], ["rejected", reason, null]);
    assert.equal(stored(q.a).filter((s) => s[2] === "rejected" && s[3] === 0).length, 1);
    assert.ok((await q.a.me(q.token)).notifications.some((n) => n.text.includes("다시 제출")));
    await scan(q.a, q.token, fact, "blurred");
    const again = (await q.admin("GET", "")).data.find((c) => c.fact === fact);
    assert.deepEqual([again?.rejections, again?.lastReason], [1, reason]);
  }
});

test("a married person stays out until a new document is approved", async () => {
  const q = await queue();
  await q.reject("marital", "married", { fact: "marital", married: true });
  const date = await q.a.onDay(q.token, 14);
  assert.deepEqual(code(await q.a.buy(q.token, date.id)), [409, "checkRequired"]);
  await scan(q.a, q.token, "marital", "family-single");
  await q.approve("marital");
  assert.equal((await q.a.buy(q.token, date.id)).status, 200);
});

test("a reason must fit what the operator read", async () => {
  const q = await queue();
  const married = { fact: "marital", married: true };
  for (const [fact, reason, found] of [
    ["marital", "married", null],
    ["marital", "married", FOUND.marital],
    ["marital", "mismatch", married],
    ["job", "married", null],
    ["job", "other", null],
  ] as const)
    assert.deepEqual(code(await q.reject(fact, reason, found)), [400, "badRequest"]);
});

test("a count of rejections belongs to one value", async () => {
  const q = await queue();
  await q.reject("job", "wrongType");
  await facts(q.a, q.token, "교육·연구", "대졸");
  await scan(q.a, q.token, "job", "job-teaching");
  const job = (await q.admin("GET", "")).data.find((c) => c.fact === "job");
  assert.deepEqual([job?.value, job?.rejections, job?.lastReason], ["교육·연구", 0, null]);
});

test("a decision needs an open submission", async () => {
  const q = await queue();
  const [marital, job, education] = [
    await q.idOfFact("marital"),
    await q.idOfFact("job"),
    await q.idOfFact("education"),
  ];
  await q.approve("marital");
  await facts(q.a, q.token, "교육·연구", "대졸");
  await q.a.call("DELETE", `/checks/submissions/${education}`, q.token);
  for (const [fact, id] of [
    ["marital", marital],
    ["job", job],
    ["education", education],
  ] as const) {
    assert.deepEqual(code(await q.approve(fact, FOUND[fact], id)), [409, "decided"]);
    assert.deepEqual(code(await q.reject(fact, "unreadable", null, id)), [409, "decided"]);
  }
  assert.equal(factOf(await checksOf(q.a, q.token), "marital").state, "checked");
  assert.equal(factOf(await checksOf(q.a, q.token), "job").state, "entered");

  await scan(q.a, q.token, "education", "education-university");
  const last = await q.idOfFact("education");
  q.a.clock.now += CHECK_REVIEW_MS;
  const cookie = await q.a.operator(PASSWORD);
  const late = await q.a.call<Refusal>(
    "POST",
    `/admin/checks/${last}/approve`,
    null,
    { found: FOUND.education },
    { cookie }
  );
  assert.deepEqual(code(late), [409, "decided"]);
});

test("only the operator reaches the review", async () => {
  const q = await queue();
  const id = await q.idOfFact("marital");
  const paths = [
    ["GET", "/admin/checks"],
    ["GET", `/admin/checks/${id}/file`],
    ["POST", `/admin/checks/${id}/approve`],
    ["POST", `/admin/checks/${id}/reject`],
  ] as const;
  const body = { found: FOUND.marital, reason: "unreadable" };
  for (const [method, path] of paths)
    for (const token of [null, q.token])
      assert.equal((await q.a.call(method, path, token, body)).status, 401, path);
  delete process.env.ADMIN_PASSWORD;
  try {
    for (const [method, path] of paths)
      assert.equal((await q.a.call(method, path, q.token, body)).status, 404, path);
  } finally {
    process.env.ADMIN_PASSWORD = PASSWORD;
  }
  assert.equal(factOf(await checksOf(q.a, q.token), "marital").state, "review");
});
