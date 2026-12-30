import assert from "node:assert/strict";
import { test } from "node:test";
import { NOTE_KEEP_MS, RELEASE_MS, type AnswerInput, type DayView } from "@hanbakwi/domain";
import { checkInCode } from "../src/server/check-in.ts";
import { handle } from "../src/server/router.ts";
import { app, START } from "./app.ts";
import {
  code,
  idOf,
  MINUTE,
  PASSWORD,
  ROUND,
  running,
  start,
  venue,
  type Answer,
  type Person,
} from "./meetup.ts";

type Running = Awaited<ReturnType<typeof running>>;

const NOTE = "비밀 메모예요";
const YES: AnswerInput = { choice: "yes", impressions: ["humor"], note: NOTE };
const NEVER: AnswerInput = { choice: "neverMet", impressions: [], note: "" };
/** The end of a meetup with 3 people of each gender. */
const END = START + 3 * ROUND;
const RELEASE = END + RELEASE_MS;

const answer = (r: Running, p: Person, id: string, body: unknown = YES) =>
  r.a.call<Answer>("POST", `/days/day/connections/${id}/answer`, p.token, body);
const remove = (r: Running, p: Person, id: string) =>
  r.a.call<Answer>("DELETE", `/days/day/notes/${id}`, p.token);
const rows = (r: Running, table: "answers" | "notes") =>
  r.a.db
    .prepare(`SELECT * FROM ${table}`)
    .all()
    .map((row) => ({ ...row }));
const talksOf = (day: DayView) => day.answers?.talks.map((t) => [t.round, t.number, t.answered]);

/** A meetup in which the first man and the first woman ended their conversation. */
async function talked() {
  const r = await running();
  const id = idOf((await r.connect(r.man(1), { number: 1 })).data);
  await r.act(r.man(1), id, "end");
  return { id, man: r.man(1), r, woman: r.woman(1) };
}

test("both people answer separately when a conversation is over", async () => {
  const { id, man, r, woman } = await talked();
  for (const person of [man, woman])
    assert.deepEqual(talksOf(await r.m.day(person.token)), [[1, 1, false]]);
  const sent = await answer(r, man, id);
  assert.deepEqual([sent.status, talksOf(sent.data)], [200, [[1, 1, true]]]);
  assert.deepEqual(sent.data.answers?.until, RELEASE);
  assert.equal(sent.data.answers?.leftMs, RELEASE - r.a.clock.now);
  assert.deepEqual(talksOf(await r.m.day(woman.token)), [[1, 1, false]]);
  assert.equal((await answer(r, woman, id, NEVER)).status, 200);
  assert.deepEqual(rows(r, "answers"), [
    { author_id: man.id, choice: "yes", connection_id: id, impressions: '["humor"]' },
    { author_id: woman.id, choice: "neverMet", connection_id: id, impressions: "[]" },
  ]);

  // The end of the round ends the conversation too.
  const second = idOf((await r.connect(r.man(2), { number: 2 })).data);
  assert.deepEqual(talksOf(await r.m.day(r.woman(2).token)), []);
  r.a.clock.now = START + ROUND - 1;
  assert.deepEqual(code(await answer(r, r.man(2), second)), [409, "stillTalking"]);
  r.a.clock.now = START + ROUND;
  for (const person of [r.man(2), r.woman(2)])
    assert.deepEqual(talksOf(await r.m.day(person.token)), [[1, 2, false]]);
});

test("nobody answers before the check-in, before the start or while connected", async () => {
  const r = await running();
  const absent = await r.m.member(40);
  assert.deepEqual(
    [(await r.m.day(absent.token)).answers, (await r.m.day(absent.token)).notes],
    [null, []]
  );
  const id = idOf((await r.connect(r.man(1), { number: 1 })).data);
  assert.deepEqual(code(await answer(r, r.man(1), id)), [409, "stillTalking"]);
  r.a.db.exec("UPDATE schedules SET started_at = NULL WHERE id = 'day'");
  assert.equal((await r.m.day(r.man(1).token)).answers, null);
});

test("older rounds can be answered during the third one", async () => {
  const r = await running();
  const ids: string[] = [];
  for (const number of [1, 2]) {
    ids.push(idOf((await r.connect(r.man(1), { number })).data));
    r.a.clock.now += ROUND;
  }
  const now = idOf((await r.connect(r.man(1), { number: 3 })).data);
  for (const id of ids.toReversed()) assert.equal((await answer(r, r.man(1), id)).status, 200);
  assert.deepEqual(code(await answer(r, r.man(1), now)), [409, "stillTalking"]);
  const day = await r.m.day(r.man(1).token);
  assert.deepEqual(talksOf(day), [
    [1, 1, true],
    [2, 2, true],
  ]);
  assert.deepEqual(
    day.notes,
    ids.map((id, i) => ({ id, number: i + 1, round: i + 1, text: NOTE }))
  );
});

test("an answer is possible until the exact release", async () => {
  const { id, man, r, woman } = await talked();
  r.a.clock.now = RELEASE - 1;
  assert.equal((await r.m.day(man.token)).answers?.leftMs, 1);
  assert.equal((await answer(r, man, id)).status, 200);
  r.a.clock.now = RELEASE;
  assert.deepEqual(code(await answer(r, woman, id)), [409, "answersClosed"]);
  // The app unlocks a form after "answersClosed", so a saved answer must have its own code.
  assert.deepEqual(code(await answer(r, man, id)), [409, "alreadyAnswered"]);
  const day = await r.m.day(man.token);
  assert.deepEqual([day.answers, day.notes.length], [null, 1]);
  assert.equal(rows(r, "answers").length, 1);
});

test("only the author still sees after the release that an answer was sent", async () => {
  const { id, man, r, woman } = await talked();
  assert.deepEqual((await r.m.day(man.token)).sent, []);
  r.a.clock.now = RELEASE - 1;
  // The response is ignored, as if it was lost, and no other state arrives before the release.
  await answer(r, man, id);
  for (const now of [RELEASE - 1, RELEASE, RELEASE + MINUTE]) {
    r.a.clock.now = now;
    assert.deepEqual((await r.m.day(man.token)).sent, [{ id, number: 1, round: 1 }]);
    assert.deepEqual((await r.m.day(woman.token)).sent, []);
  }
  assert.equal((await r.m.day(man.token)).answers, null);
});

test("an answer whose body arrives after the release is refused", async () => {
  const { id, man, r } = await talked();
  r.a.clock.now = RELEASE - 1;
  const body = new ReadableStream(
    {
      pull(controller) {
        r.a.clock.now = RELEASE;
        controller.enqueue(new TextEncoder().encode(JSON.stringify(YES)));
        controller.close();
      },
    },
    { highWaterMark: 0 }
  );
  const response = await handle(
    new Request(`http://test/api/days/day/connections/${id}/answer`, {
      body,
      duplex: "half",
      headers: { authorization: `Bearer ${man.token}`, "content-type": "application/json" },
      method: "POST",
    } as RequestInit),
    r.a.db,
    () => r.a.clock.now
  );
  assert.deepEqual(code({ data: await response.json(), status: response.status }), [
    409,
    "answersClosed",
  ]);
  assert.deepEqual([rows(r, "answers"), rows(r, "notes")], [[], []]);
});

test("a second answer changes nothing", async () => {
  const { id, man, r } = await talked();
  await answer(r, man, id);
  const before = [rows(r, "answers"), rows(r, "notes")];
  for (const body of [YES, NEVER, { choice: "no", impressions: [], note: "다른 메모" }])
    assert.deepEqual(code(await answer(r, man, id, body)), [409, "alreadyAnswered"]);
  assert.deepEqual([rows(r, "answers"), rows(r, "notes")], before);
  await remove(r, man, id);
  assert.deepEqual(code(await answer(r, man, id)), [409, "alreadyAnswered"]);
  assert.deepEqual(rows(r, "notes"), []);
});

test("a broken answer writes nothing", async () => {
  const { id, man, r } = await talked();
  for (const over of [
    { choice: "maybe" },
    { impressions: ["unknown"] },
    { impressions: ["humor", "humor"] },
    { impressions: ["humor", "taste", "bright", "listener"] },
    { note: "가".repeat(201) },
    { choice: "neverMet" },
    { choice: "neverMet", impressions: [] },
  ])
    assert.deepEqual(code(await answer(r, man, id, { ...YES, ...over })), [400, "answerInput"]);
  for (const over of [
    { note: undefined },
    { note: "가".repeat(2001) },
    { choice: 1 },
    { impressions: "humor" },
    { impressions: undefined },
  ])
    assert.equal((await answer(r, man, id, { ...YES, ...over })).status, 400);
  assert.deepEqual([rows(r, "answers"), rows(r, "notes")], [[], []]);
  assert.deepEqual(talksOf(await r.m.day(man.token)), [[1, 1, false]]);
});

test("the note is cleaned, and an empty one is not saved", async () => {
  const { id, man, r, woman } = await talked();
  const sent = await answer(r, man, id, { ...YES, note: ` 🙂\r\n${"가".repeat(198)}  ` });
  assert.deepEqual(sent.data.notes, [{ id, number: 1, round: 1, text: `🙂\n${"가".repeat(198)}` }]);
  const empty = await answer(r, woman, id, { ...YES, note: " \n " });
  assert.deepEqual([empty.status, empty.data.notes], [200, []]);
  assert.equal(rows(r, "notes").length, 1);
});

test("a person outside the connection or without an order finds nothing", async () => {
  const { id, man, r } = await talked();
  const stranger = { id: "", token: await r.a.join(60) };
  for (const person of [r.man(2), r.woman(2), stranger])
    assert.deepEqual(code(await answer(r, person, id)), [404, "notFound"]);
  assert.deepEqual(code(await answer(r, man, "unknown")), [404, "notFound"]);
  assert.deepEqual(code(await remove(r, stranger, id)), [404, "notFound"]);
  assert.equal(
    (await r.a.call("POST", `/days/day/connections/${id}/answer`, null, YES)).status,
    401
  );
  assert.deepEqual(rows(r, "answers"), []);
});

test("the other person learns nothing, also not from the revision", async () => {
  const { id, man, r, woman } = await talked();
  const next = idOf((await r.connect(r.man(2), { number: 2 })).data);
  await r.act(r.woman(2), next, "end");
  const seen = async () => {
    const answers: unknown[] = [];
    for (const person of [man, r.man(2)])
      for (const path of ["/days/day", "/matches", "/me", "/orders"])
        answers.push((await r.a.call("GET", path, person.token)).data);
    answers.push((await venue(r.a, r.cookie)).data);
    return answers;
  };
  for (const now of [START + MINUTE, END + MINUTE]) {
    r.a.clock.now = now;
    const before = await seen();
    if (now < END) {
      assert.equal((await answer(r, woman, id)).status, 200);
      assert.deepEqual(await seen(), before);
      await remove(r, woman, id);
    } else assert.equal((await answer(r, r.woman(2), next, NEVER)).status, 200);
    assert.deepEqual(await seen(), before);
  }
  assert.equal(r.a.push.sent.length, 0);
});

test("only the author ever gets the text of a note", async () => {
  const { id, man, r, woman } = await talked();
  await answer(r, man, id);
  const check = async () => {
    for (const person of [woman, r.man(2)])
      for (const path of ["/days/day", "/matches", "/me", "/orders"])
        assert.ok(
          !JSON.stringify((await r.a.call("GET", path, person.token)).data).includes(NOTE),
          path
        );
    assert.ok(!JSON.stringify((await venue(r.a, r.cookie)).data).includes(NOTE));
    assert.equal((await r.m.day(man.token)).notes[0]?.text, NOTE);
  };
  await check();
  await r.act(woman, id, "wrong");
  await check();
  r.a.clock.now = RELEASE;
  await check();
});

test("only the author deletes a note", async () => {
  const { id, man, r, woman } = await talked();
  await answer(r, man, id);
  const revision = (await r.m.day(woman.token)).revision;
  const other = await remove(r, woman, id);
  assert.deepEqual([other.status, other.data.revision], [200, revision]);
  assert.equal((await r.m.day(man.token)).notes.length, 1);
  const first = await remove(r, man, id);
  assert.deepEqual([first.status, first.data.notes, rows(r, "notes")], [200, [], []]);
  const second = await remove(r, man, id);
  assert.deepEqual([second.status, second.data.revision], [200, first.data.revision]);
  assert.deepEqual(talksOf(second.data), [[1, 1, true]]);
});

test("a note is only deleted through its own meetup", async () => {
  const { id, man, r } = await talked();
  await answer(r, man, id);
  r.a.db.exec(
    `INSERT INTO schedules (id, meetup_id, starts_at, state, venue, list_male, list_female, cap_male, cap_female)
    SELECT 'other', meetup_id, starts_at, state, venue, 0, 0, 12, 12 FROM schedules WHERE id = 'day'`
  );
  r.a.db
    .prepare(
      `INSERT INTO orders (id, user_id, schedule_id, price, coupon_discount, credit_used, cash, created_at)
      VALUES ('other', ?, 'other', 0, 0, 0, 0, 0)`
    )
    .run(man.id);
  assert.equal((await r.a.call("DELETE", `/days/other/notes/${id}`, man.token)).status, 200);
  assert.equal(rows(r, "notes").length, 1);
});

test("a note is gone 30 days after the end", async () => {
  const { id, man, r } = await talked();
  await answer(r, man, id);
  const limit = END + NOTE_KEEP_MS;
  r.a.clock.now = limit - 1;
  // A session lasts 30 days too.
  const token = await r.a.join(1);
  const get = () => r.a.call<DayView>("GET", "/days/day", token);
  const last = await get();
  assert.deepEqual([last.status, last.data.notes.length], [200, 1]);
  // The settlement runs before the limit, and the answer is built after it.
  const times = [limit - 1, limit];
  const response = await handle(
    new Request("http://test/api/days/day", { headers: { authorization: `Bearer ${token}` } }),
    r.a.db,
    () => times.shift() ?? limit
  );
  const slow = (await response.json()) as DayView;
  assert.deepEqual([response.status, slow.notes, rows(r, "notes").length], [200, [], 1]);
  r.a.clock.now = limit;
  assert.equal((await r.a.call("GET", "/home", null)).status, 200);
  assert.deepEqual(rows(r, "notes"), []);
  const after = await get();
  assert.deepEqual([after.status, after.data.notes], [200, []]);
});

test("an answer raises the revision of its author by 1", async () => {
  const { id, man, r } = await talked();
  const before = (await r.m.day(man.token)).revision;
  const sent = await answer(r, man, id);
  assert.equal(sent.data.revision, before + 1);
  assert.equal((await answer(r, man, id)).status, 409);
  assert.equal((await r.m.day(man.token)).revision, before + 1);
  assert.equal((await remove(r, man, id)).data.revision, before + 2);
});

test("a wrong mark cancels the answers and gives no hint about them", async () => {
  const marked = async (answers: boolean) => {
    const { id, man, r, woman } = await talked();
    if (answers) await answer(r, man, id);
    const response = await r.act(woman, id, "wrong");
    return { id, man, r, response, woman };
  };
  const anonymous = (value: unknown) =>
    JSON.stringify(value).replace(/[0-9a-f]{32}|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, "id");
  const [{ id, man, r, response, woman }, silent] = [await marked(true), await marked(false)];
  assert.equal(response.status, 200);
  assert.equal(anonymous(response.data), anonymous(silent.response.data));
  for (const person of [man, woman]) {
    const day = await r.m.day(person.token);
    assert.deepEqual([talksOf(day), day.sent], [[], []]);
  }
  assert.deepEqual(code(await answer(r, woman, id)), [409, "connectionWrong"]);
  assert.deepEqual(code(await answer(r, man, id)), [409, "alreadyAnswered"]);
  assert.deepEqual(code(await answer(silent.r, silent.man, silent.id)), [409, "connectionWrong"]);
  assert.equal((await r.m.day(man.token)).notes[0]?.text, NOTE);
  assert.deepEqual((await r.m.day(woman.token)).notes, []);
});

test("the database keeps one answer and one note of an author for a connection", async () => {
  const { id, man, r } = await talked();
  await answer(r, man, id);
  assert.throws(
    () => r.a.db.prepare("INSERT INTO answers VALUES (?, ?, 'no', '[]')").run(id, man.id),
    /UNIQUE/
  );
  assert.throws(
    () => r.a.db.prepare("INSERT INTO notes VALUES (?, ?, 'x', 0)").run(id, man.id),
    /UNIQUE/
  );
});

/** One man alone in the sample meetup, during the first round. */
async function ready() {
  const a = app();
  const token = await a.join(1);
  const id = (await a.me(token)).id;
  a.db
    .prepare(
      `INSERT INTO orders (id, user_id, schedule_id, price, coupon_discount, credit_used, cash, created_at)
      VALUES ('ready', ?, 'ready', 0, 0, 0, 0, 0)`
    )
    .run(id);
  a.clock.now = START + 30 * MINUTE;
  const cookie = await a.operator(PASSWORD);
  const secret = a.db
    .prepare("SELECT check_in_secret AS s FROM schedules WHERE id = 'ready'")
    .get();
  await a.call("POST", "/days/ready/check-in", token, {
    code: checkInCode(String(secret?.s), a.clock.now),
  });
  assert.equal((await start(a, cookie, "ready")).status, 200);
  const day = async () => (await a.call<DayView>("GET", "/days/ready", token)).data;
  const connect = async (number: number) => {
    const { connect: state, round } = await day();
    return a.call<Answer>("POST", "/days/ready/connections", token, {
      last: state?.last ?? null,
      round: round?.current,
      target: { number },
    });
  };
  const saved = (connection: string) =>
    a.db
      .prepare("SELECT choice, impressions FROM answers WHERE connection_id = ?")
      .all(connection)
      .map((row) => ({ ...row }));
  return { a, connect, day, saved, token };
}

test("a sample person answers by the number when the connection is made", async () => {
  const s = await ready();
  const expected = [
    [1, { choice: "yes", impressions: '["comfortable"]' }],
    [2, { choice: "no", impressions: "[]" }],
  ] as const;
  for (const [number, answers] of expected) {
    const before = (await s.day()).revision;
    const made = await s.connect(number);
    assert.equal(made.status, 200);
    assert.equal(made.data.revision, before + 1);
    assert.deepEqual(s.saved(idOf(made.data)), [answers]);
    assert.ok(!JSON.stringify(made.data).includes("comfortable"));
    s.a.clock.now += ROUND;
    assert.equal((await s.day()).answers?.talks.at(-1)?.answered, false);
  }
});

test("a new connection to a sample person after a wrong mark has an own answer", async () => {
  const s = await ready();
  const first = idOf((await s.connect(1)).data);
  await s.a.call("POST", `/days/ready/connections/${first}/wrong`, s.token);
  const second = idOf((await s.connect(1)).data);
  assert.notEqual(second, first);
  assert.deepEqual(s.saved(second), s.saved(first));
  assert.equal(s.saved(second).length, 1);
});
