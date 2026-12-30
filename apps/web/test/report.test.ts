import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AUTO_RELEASE_MS,
  CONTACT_MS,
  type AnswerInput,
  type DayView,
  type ImpressionId,
  type ImpressionReport,
} from "@hanbakwi/domain";
import { app, START } from "./app.ts";
import {
  answer,
  code,
  END,
  idOf,
  meetup,
  MINUTE,
  NEVER,
  NOTE,
  PASSWORD,
  ROUND,
  running,
  start,
  talked,
  YES,
  type Answer,
  type App,
  type Person,
  type Running,
} from "./meetup.ts";

const RELEASE = END + AUTO_RELEASE_MS;
const NOTHING: ImpressionReport = {
  conversations: 0,
  givers: 0,
  groups: [
    { id: "look", items: [] },
    { id: "charm", items: [] },
  ],
  meetup: null,
  meetups: 0,
};
const MEETUP = { startsAt: START, title: "성수 한바퀴 클래식" };

type Report = ImpressionReport & { code: string };
const reportOf = (a: App, token: string | null, id?: string) =>
  a.call<Report>("GET", id === undefined ? "/report" : `/days/${id}/report`, token);
const gives = (...impressions: ImpressionId[]): AnswerInput => ({ ...YES, impressions });
const top = (id: ImpressionId, count: number, percent: number) => ({
  count,
  id,
  percent,
  top: true,
});

/** The first man talks to a woman in this round, and she sends the given answer, or none. */
async function talk(r: Running, number: number, round: number, her: AnswerInput | null) {
  r.a.clock.now = START + (round - 1) * ROUND;
  const made = await r.connect(r.man(1), { number });
  assert.equal(made.status, 200, JSON.stringify(made.data));
  const id = idOf(made.data);
  await r.act(r.man(1), id, "end");
  if (her) assert.equal((await answer(r, r.woman(number), id, her)).status, 200);
  return id;
}

test("both reports count the conversations, also one without an answer", async () => {
  const r = await running();
  await talk(r, 1, 1, gives("looks", "coolSmile", "humor"));
  await talk(r, 2, 2, gives("looks"));
  await talk(r, 3, 3, null);
  r.a.clock.now = RELEASE;
  const expected = {
    conversations: 3,
    givers: 2,
    groups: [
      { id: "look", items: [top("looks", 2, 67), { ...top("coolSmile", 1, 33), top: false }] },
      { id: "charm", items: [top("humor", 1, 33)] },
    ],
    meetups: 1,
  };
  // The whole answer, so it has no name, number, choice, note or ID of a connection.
  const { token } = r.man(1);
  assert.deepEqual((await reportOf(r.a, token, "day")).data, { ...expected, meetup: MEETUP });
  assert.deepEqual((await reportOf(r.a, token)).data, { ...expected, meetup: null });
  // Without an answer of the man, each woman still has the conversation.
  const hers = (await reportOf(r.a, r.woman(1).token)).data;
  assert.deepEqual(hers, { ...NOTHING, conversations: 1, meetups: 1 });
  // The results have the same impressions.
  const people = (await r.m.day(token)).results?.people ?? [];
  assert.equal(people.filter((p) => p.impressions.includes("looks")).length, 2);
});

test("nothing is in a report before the exact release", async () => {
  const { id, man, r, woman } = await talked();
  assert.equal((await answer(r, woman, id, gives("handsome", "trust"))).status, 200);
  for (const now of [START + MINUTE, END, RELEASE - 1]) {
    r.a.clock.now = now;
    assert.deepEqual(code(await reportOf(r.a, man.token, "day")), [409, "notReleased"]);
    const all = await reportOf(r.a, man.token);
    assert.deepEqual([all.status, all.data], [200, NOTHING]);
  }
  r.a.clock.now = RELEASE;
  const expected = {
    conversations: 1,
    givers: 1,
    groups: [
      { id: "look", items: [top("handsome", 1, 100)] },
      { id: "charm", items: [top("trust", 1, 100)] },
    ],
    meetups: 1,
  };
  for (const now of [RELEASE, RELEASE + CONTACT_MS - 1, RELEASE + CONTACT_MS]) {
    r.a.clock.now = now;
    assert.deepEqual((await reportOf(r.a, man.token, "day")).data, { ...expected, meetup: MEETUP });
    assert.deepEqual((await reportOf(r.a, man.token)).data, { ...expected, meetup: null });
  }
});

test("a wrong connection and an own neverMet do not count", async () => {
  const wrong = await talked();
  await answer(wrong.r, wrong.woman, wrong.id, gives("looks"));
  assert.equal((await wrong.r.act(wrong.man, wrong.id, "wrong")).status, 200);
  const never = await talked();
  await answer(never.r, never.woman, never.id, gives("looks"));
  await answer(never.r, never.man, never.id, NEVER);
  for (const { man, r } of [wrong, never]) {
    r.a.clock.now = RELEASE;
    assert.deepEqual((await reportOf(r.a, man.token)).data, NOTHING);
    assert.deepEqual((await reportOf(r.a, man.token, "day")).data, { ...NOTHING, meetup: MEETUP });
  }
});

test("neverMet of the other person looks like no answer", async () => {
  const seen = [];
  for (const other of [NEVER, null]) {
    const { id, man, r, woman } = await talked();
    if (other) assert.equal((await answer(r, woman, id, other)).status, 200);
    r.a.clock.now = RELEASE;
    seen.push((await reportOf(r.a, man.token, "day")).data);
  }
  assert.deepEqual(seen[0], { ...NOTHING, conversations: 1, meetup: MEETUP, meetups: 1 });
  assert.deepEqual(seen[1], seen[0]);
});

test("a phrase must be in the list for the gender of the other person", async () => {
  const { id, man, r, woman } = await talked();
  const saved = () => r.a.db.prepare("SELECT author_id, impressions FROM answers").all();
  assert.deepEqual(code(await answer(r, man, id, gives("coolSmile"))), [400, "answerInput"]);
  assert.deepEqual(code(await answer(r, woman, id, gives("prettySmile"))), [400, "answerInput"]);
  assert.deepEqual(saved(), []);
  assert.equal((await answer(r, woman, id, gives("coolSmile"))).status, 200);
  assert.deepEqual(
    saved().map((row) => ({ ...row })),
    [{ author_id: woman.id, impressions: '["coolSmile"]' }]
  );
});

/** A meetup of one man and one woman, in which she gives him these impressions. */
async function pair(
  a: App,
  m: ReturnType<typeof meetup>,
  cookie: string,
  [man, woman]: readonly [Person, Person],
  impressions: ImpressionId[]
) {
  for (const { token } of [man, woman]) assert.equal((await m.enter(token)).status, 200);
  assert.equal((await start(a, cookie, m.id)).status, 200);
  const path = `/days/${m.id}/connections`;
  const input = { last: null, round: 1, target: { number: 1 } };
  const id = idOf((await a.call<Answer>("POST", path, man.token, input)).data);
  a.clock.now += ROUND;
  const sent = await a.call<DayView>(
    "POST",
    `${path}/${id}/answer`,
    woman.token,
    gives(...impressions)
  );
  assert.equal(sent.status, 200);
}

test("the report of all meetups adds up the reports of each one", async () => {
  const a = app();
  const secondStart = START + 5 * 60 * MINUTE;
  const [first, second] = [meetup(a, START), meetup(a, secondStart, "m01", "second")];
  const people = [await first.member(1), await first.member(20, "female")] as const;
  for (const { id } of people) second.book(id);
  const cookie = await a.operator(PASSWORD);
  await pair(a, first, cookie, people, ["looks", "humor"]);
  a.clock.now = secondStart;
  await pair(a, second, cookie, people, ["looks", "style"]);

  const { token } = people[0];
  // The first one is released, and the second one is not.
  assert.deepEqual((await reportOf(a, token)).data.meetups, 1);
  assert.deepEqual(code(await reportOf(a, token, "second")), [409, "notReleased"]);
  a.clock.now = secondStart + ROUND + AUTO_RELEASE_MS;
  assert.deepEqual((await reportOf(a, token)).data, {
    conversations: 2,
    givers: 2,
    groups: [
      { id: "look", items: [top("looks", 2, 100), { ...top("style", 1, 50), top: false }] },
      { id: "charm", items: [top("humor", 1, 50)] },
    ],
    meetup: null,
    meetups: 2,
  });
  const one = { conversations: 1, givers: 1, meetups: 1 };
  assert.deepEqual((await reportOf(a, token, "day")).data, {
    ...one,
    groups: [
      { id: "look", items: [top("looks", 1, 100)] },
      { id: "charm", items: [top("humor", 1, 100)] },
    ],
    meetup: MEETUP,
  });
  assert.deepEqual((await reportOf(a, token, "second")).data, {
    ...one,
    groups: [
      { id: "look", items: [top("looks", 1, 100), top("style", 1, 100)] },
      { id: "charm", items: [] },
    ],
    meetup: { ...MEETUP, startsAt: secondStart },
  });
});

test("only a member of the meetup gets its report", async () => {
  const r = await running();
  const absent = await r.m.member(40);
  const stranger = await r.a.join(41);
  r.a.clock.now = RELEASE;
  for (const [token, id] of [
    [stranger, "day"],
    [r.man(1).token, "unknown"],
  ] as const)
    assert.deepEqual(code(await reportOf(r.a, token, id)), [404, "notFound"]);
  assert.deepEqual(code(await reportOf(r.a, absent.token, "day")), [409, "notReleased"]);
  for (const token of [absent.token, stranger])
    assert.deepEqual((await reportOf(r.a, token)).data, NOTHING);
  for (const id of [undefined, "day"])
    assert.deepEqual(code(await reportOf(r.a, null, id)), [401, "signInRequired"]);
});

test("a meetup without rounds or without a start has no report", async () => {
  const a = app();
  const [day, evening] = [meetup(a, START), meetup(a, START, "m07", "evening")];
  const { id, token } = await day.member(1);
  evening.book(id);
  for (const m of [day, evening]) assert.equal((await m.enter(token)).status, 200);
  a.clock.now = START + 5 * 60 * MINUTE;
  for (const m of [day, evening])
    assert.deepEqual(code(await reportOf(a, token, m.id)), [409, "notReleased"]);
  assert.deepEqual((await reportOf(a, token)).data, NOTHING);
});

test("a report tells nothing about one person", async () => {
  const { id, man, r, woman } = await talked();
  await answer(r, man, id);
  await answer(r, woman, id, { choice: "yes", impressions: ["looks"], note: NOTE });
  r.a.clock.now = RELEASE;
  for (const day of [undefined, "day"]) {
    const { data } = await reportOf(r.a, man.token, day);
    const text = JSON.stringify(data);
    for (const secret of ["테스트20", "01012340020", "yes", "both", NOTE, id, woman.id, "number"])
      assert.ok(!text.includes(secret), secret);
  }
});
