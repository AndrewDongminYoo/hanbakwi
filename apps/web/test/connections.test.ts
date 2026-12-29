import assert from "node:assert/strict";
import { test } from "node:test";
import { birthBand, type DayView } from "@hanbakwi/domain";
import { handle } from "../src/server/router.ts";
import { app, START } from "./app.ts";
import { MINUTE, meetup, PASSWORD, start, type Answer, type App } from "./meetup.ts";

const ROUND = 10 * MINUTE;
type Person = { id: string; token: string };
type Target = { card: string } | { number: number };

/** A running meetup with men and women who are all checked in, in the order of their numbers. */
async function running(men = 3, women = 3) {
  const a = app();
  const m = meetup(a, START);
  const people = async (count: number, gender: "female" | "male", from: number) => {
    const list: Person[] = [];
    for (let i = 0; i < count; i += 1) {
      const person = await m.member(from + i, gender);
      await m.enter(person.token);
      list.push(person);
    }
    return list;
  };
  const [man, woman] = [await people(men, "male", 1), await people(women, "female", 20)];
  const cookie = await a.operator(PASSWORD);
  await start(a, cookie);
  const send = (p: Person, body: { last: string | null; round: number; target: Target }) =>
    a.call<Answer>("POST", "/days/day/connections", p.token, body);
  /** Sends what the app would send from the state of this moment. */
  async function connect(p: Person, target: Target) {
    const day = await m.day(p.token);
    return send(p, { last: day.connect?.last ?? null, round: day.round?.current ?? 0, target });
  }
  const act = (p: Person, id: string, action: "end" | "wrong") =>
    a.call<Answer>("POST", `/days/day/connections/${id}/${action}`, p.token);
  const at = (list: Person[], i: number) => {
    const person = list[i];
    assert.ok(person);
    return person;
  };
  return {
    a,
    act,
    connect,
    cookie,
    m,
    man: (i: number) => at(man, i - 1),
    send,
    woman: (i: number) => at(woman, i - 1),
  };
}
const code = (r: { data: { code: string }; status: number }) => [r.status, r.data.code];
const idOf = (day: DayView) => {
  assert.ok(day.connection);
  return day.connection.id;
};

test("one number connects both people, and each sees the profile of the other", async () => {
  const r = await running();
  await r.a.call("POST", "/profile", r.woman(1).token, {
    idealType: "",
    introduction: "빵을 구워요.",
  });
  const mine = await r.connect(r.man(1), { number: 1 });
  assert.equal(mine.status, 200);
  const { connection } = mine.data;
  assert.deepEqual([connection?.byMe, connection?.method, connection?.number], [true, "number", 1]);
  assert.deepEqual(connection?.profile, {
    birthBand: birthBand(1993),
    idealType: "",
    introduction: "빵을 구워요.",
    jobGroup: "개발·데이터",
  });
  const theirs = await r.m.day(r.woman(1).token);
  assert.deepEqual([theirs.connection?.byMe, theirs.connection?.id], [false, connection.id]);
  assert.deepEqual([theirs.connect, mine.data.connect, theirs.ended], [null, null, null]);
});

test("a personal code connects, only in its own meetup", async () => {
  const r = await running();
  const { card } = await r.m.day(r.woman(2).token);
  assert.match(card ?? "", /^[0-9a-f]{32}$/);
  const made = await r.connect(r.man(1), { card: card ?? "" });
  assert.deepEqual([made.status, made.data.connection?.method], [200, "scan"]);

  const other = meetup(r.a, START, "m01", "other");
  const guest = await other.member(50, "female");
  const foreign = (await other.enter(guest.token)).data.card ?? "";
  assert.match(foreign, /^[0-9a-f]{32}$/);
  assert.deepEqual(code(await r.connect(r.man(2), { card: foreign })), [404, "personNotFound"]);
  const evening = meetup(r.a, START, "m07", "evening");
  assert.equal((await evening.enter((await evening.member(51)).token)).data.card, null);
});

test("both can act at the same time, also with an old state", async () => {
  const r = await running();
  const first = await r.send(r.man(1), { last: null, round: 1, target: { number: 1 } });
  const second = await r.send(r.woman(1), { last: "old", round: 1, target: { number: 1 } });
  assert.deepEqual([second.status, idOf(second.data)], [200, idOf(first.data)]);
  assert.equal(second.data.connection?.byMe, false);
});

test("people who cannot be a partner are refused", async () => {
  const r = await running(2, 2);
  const absent = await r.m.member(40, "female");
  r.a.clock.now += MINUTE;
  const own = (await r.m.day(r.man(1).token)).card ?? "";
  const man = (await r.m.day(r.man(2).token)).card ?? "";
  for (const target of [{ card: own }, { card: man }, { card: "x" }, { number: 9 }, { number: 0 }])
    assert.deepEqual(code(await r.connect(r.man(1), target)), [404, "personNotFound"]);
  assert.deepEqual(code(await r.connect(absent, { number: 1 })), [409, "notInRound"]);
  const late = await r.m.enter(absent.token);
  assert.equal(late.data.number, 3);
  assert.deepEqual(code(await r.connect(r.man(1), { number: 3 })), [409, "personNotInRound"]);
  assert.deepEqual(code(await r.connect(absent, { number: 1 })), [409, "notInRound"]);
  r.a.db.prepare("UPDATE orders SET status = 'cancelled' WHERE id = ?").run(`day-${r.woman(2).id}`);
  assert.deepEqual(code(await r.connect(r.man(1), { number: 2 })), [404, "personNotFound"]);
  const stranger = { id: "", token: await r.a.join(60) };
  assert.equal((await r.connect(stranger, { number: 1 })).status, 404);
  assert.equal((await r.a.call("POST", "/days/day/connections", null)).status, 401);
});

test("a broken request is refused", async () => {
  const r = await running(1, 1);
  for (const body of [
    {},
    { last: null, round: 1 },
    { last: 5, round: 1, target: { number: 1 } },
    { last: null, round: "1", target: { number: 1 } },
    { last: null, round: 1, target: { number: "1" } },
    { last: null, round: 1, target: null },
  ])
    assert.equal(
      (await r.a.call("POST", "/days/day/connections", r.man(1).token, body)).status,
      400
    );
});

test("nobody has two connections in a round, and a pair meets once", async () => {
  const r = await running();
  await r.connect(r.man(1), { number: 1 });
  assert.deepEqual(code(await r.connect(r.man(2), { number: 1 })), [409, "personBusy"]);
  const last = idOf(await r.m.day(r.man(1).token));
  assert.deepEqual(code(await r.send(r.man(1), { last, round: 1, target: { number: 2 } })), [
    409,
    "alreadyConnected",
  ]);
  r.a.clock.now += ROUND;
  assert.deepEqual(code(await r.connect(r.man(1), { number: 1 })), [409, "alreadyMet"]);
  assert.equal((await r.connect(r.man(1), { number: 2 })).status, 200);
});

test("a request of another round is refused and leaves both free", async () => {
  const r = await running();
  r.a.clock.now += ROUND;
  for (const round of [1, 3])
    assert.deepEqual(code(await r.send(r.man(1), { last: null, round, target: { number: 1 } })), [
      409,
      "roundChanged",
    ]);
  assert.equal((await r.connect(r.man(1), { number: 1 })).status, 200);
});

test("an early end closes the profile for both until the next round", async () => {
  const r = await running();
  const id = idOf((await r.connect(r.man(1), { number: 1 })).data);
  const ended = await r.act(r.woman(1), id, "end");
  assert.deepEqual([ended.data.connection, ended.data.connect], [null, null]);
  assert.deepEqual(ended.data.ended, { id, number: 1 });
  const other = await r.m.day(r.man(1).token);
  assert.deepEqual([other.connection, other.connect, other.ended?.id], [null, null, id]);
  assert.deepEqual(code(await r.send(r.man(1), { last: id, round: 1, target: { number: 2 } })), [
    409,
    "alreadyConnected",
  ]);
  assert.deepEqual(code(await r.connect(r.man(2), { number: 1 })), [409, "personBusy"]);
  r.a.clock.now += ROUND;
  assert.equal((await r.m.day(r.man(1).token)).ended, null);
  assert.equal((await r.connect(r.man(1), { number: 2 })).status, 200);
});

test("a wrong mark frees both, and a new request can connect them again", async () => {
  const r = await running();
  const id = idOf((await r.connect(r.man(1), { number: 1 })).data);
  const marked = await r.act(r.woman(1), id, "wrong");
  assert.deepEqual([marked.data.connection, marked.data.ended], [null, null]);
  assert.deepEqual(marked.data.connect, { canType: true, last: id });
  // The same millisecond, so the time cannot tell which connection is newer.
  const again = await r.connect(r.man(1), { number: 1 });
  assert.equal(again.status, 200);
  const second = idOf(again.data);
  assert.notEqual(second, id);
  await r.act(r.man(1), second, "wrong");
  assert.equal((await r.m.day(r.man(1).token)).connect?.last, second);
  assert.equal((await r.connect(r.man(1), { number: 2 })).status, 200);
});

test("a repeated request does not open the profile after a wrong mark", async () => {
  const r = await running();
  const request = { last: null, round: 1, target: { number: 1 } };
  const id = idOf((await r.send(r.man(1), request)).data);
  // This one only returns the connection of the other person.
  assert.equal(idOf((await r.send(r.woman(1), request)).data), id);
  await r.act(r.woman(1), id, "wrong");
  assert.deepEqual(code(await r.send(r.man(1), request)), [409, "outdated"]);
  assert.deepEqual(code(await r.send(r.woman(1), request)), [409, "outdated"]);
  assert.equal((await r.m.day(r.man(1).token)).connection, null);
});

test("an early end can still be marked as wrong in the same round", async () => {
  const r = await running();
  const id = idOf((await r.connect(r.man(2), { number: 1 })).data);
  await r.act(r.man(2), id, "end");
  assert.equal((await r.act(r.woman(1), id, "wrong")).data.connect?.last, id);
  assert.equal((await r.connect(r.man(1), { number: 1 })).status, 200);
  assert.equal((await r.connect(r.man(2), { number: 2 })).status, 200);
  assert.deepEqual(code(await r.act(r.man(3), id, "wrong")), [404, "notFound"]);

  const late = await running();
  const old = idOf((await late.connect(late.man(1), { number: 1 })).data);
  await late.act(late.man(1), old, "end");
  late.a.clock.now += ROUND;
  assert.deepEqual(code(await late.act(late.woman(1), old, "wrong")), [409, "connectionOver"]);
});

test("a wrong mark after an early end does not reopen the profile of that person", async () => {
  const r = await running();
  const id = idOf((await r.connect(r.man(1), { number: 1 })).data);
  // The woman ended the conversation. The man must not get her profile back in this round.
  await r.act(r.woman(1), id, "end");
  await r.act(r.man(1), id, "wrong");
  const { card } = await r.m.day(r.woman(1).token);
  for (const target of [{ number: 1 }, { card: card ?? "" }])
    assert.deepEqual(code(await r.connect(r.man(1), target)), [409, "connectionOver"]);
  assert.deepEqual(code(await r.connect(r.woman(1), { number: 1 })), [409, "connectionOver"]);
  // The plan can bring them together later. Then only the person who ended it can open it again.
  r.a.clock.now += ROUND;
  for (const target of [{ number: 1 }, { card: card ?? "" }])
    assert.deepEqual(code(await r.connect(r.man(1), target)), [409, "partnerFirst"]);
  assert.equal((await r.m.day(r.man(1).token)).connection, null);
  const reopened = await r.connect(r.woman(1), { number: 1 });
  assert.equal(reopened.status, 200);
  assert.ok((await r.m.day(r.man(1).token)).connection);
});

test("the decision of each person counts when both end the conversation", async () => {
  const r = await running();
  const id = idOf((await r.connect(r.man(1), { number: 1 })).data);
  await r.act(r.man(1), id, "end");
  const second = await r.act(r.woman(1), id, "end");
  assert.deepEqual([second.status, second.data.ended?.id], [200, id]);
  await r.act(r.man(1), id, "wrong");
  r.a.clock.now += ROUND;
  // Both ended it, so neither can reopen the profile of the other.
  for (const person of [r.man(1), r.woman(1)])
    assert.deepEqual(code(await r.connect(person, { number: 1 })), [409, "bothEnded"]);
});

test("a first end that arrives after the round changes nothing", async () => {
  const r = await running();
  const id = idOf((await r.connect(r.man(1), { number: 1 })).data);
  await r.act(r.man(1), id, "end");
  await r.act(r.man(1), id, "wrong");
  r.a.clock.now += ROUND;
  assert.deepEqual(code(await r.act(r.woman(1), id, "end")), [409, "connectionOver"]);
  assert.equal((await r.act(r.man(1), id, "end")).status, 200);
  // The man ended it, so he can still connect them again.
  assert.equal((await r.connect(r.man(1), { number: 1 })).status, 200);
});

test("an end counts in the same round, also after a wrong mark", async () => {
  const r = await running();
  const id = idOf((await r.connect(r.man(1), { number: 1 })).data);
  await r.act(r.man(1), id, "end");
  await r.act(r.man(1), id, "wrong");
  assert.equal((await r.act(r.woman(1), id, "end")).status, 200);
  r.a.clock.now += ROUND;
  assert.deepEqual(code(await r.connect(r.man(1), { number: 1 })), [409, "bothEnded"]);
});

test("the same action twice is accepted, another action after the end is not", async () => {
  const r = await running();
  const [ended, wrong, over] = [
    idOf((await r.connect(r.man(1), { number: 1 })).data),
    idOf((await r.connect(r.man(2), { number: 2 })).data),
    idOf((await r.connect(r.man(3), { number: 3 })).data),
  ];
  await r.act(r.man(1), ended, "end");
  await r.act(r.man(2), wrong, "wrong");
  assert.deepEqual(code(await r.act(r.man(2), wrong, "end")), [409, "connectionOver"]);
  r.a.clock.now += ROUND;
  assert.equal((await r.act(r.man(1), ended, "end")).status, 200);
  assert.equal((await r.act(r.man(2), wrong, "wrong")).status, 200);
  const next = idOf((await r.connect(r.man(3), { number: 1 })).data);
  for (const action of ["end", "wrong"] as const)
    assert.deepEqual(code(await r.act(r.man(3), over, action)), [409, "connectionOver"]);
  assert.equal(idOf(await r.m.day(r.man(3).token)), next);
});

test("three wrong typed numbers leave only the scan", async () => {
  const r = await running(1, 3);
  for (const by of ["man", "woman", "man"] as const) {
    const id = idOf((await r.connect(r.man(1), { number: 2 })).data);
    await r.act(by === "man" ? r.man(1) : r.woman(2), id, "wrong");
  }
  assert.equal((await r.m.day(r.man(1).token)).connect?.canType, false);
  assert.deepEqual(code(await r.connect(r.man(1), { number: 1 })), [409, "typingBlocked"]);
  const { card } = await r.m.day(r.woman(3).token);
  const scanned = await r.connect(r.man(1), { card: card ?? "" });
  assert.equal(scanned.status, 200);
  await r.act(r.man(1), idOf(scanned.data), "wrong");
  assert.equal((await r.connect(r.woman(1), { number: 1 })).status, 200);
});

test("the profile is in the answers until the exact end of the round", async () => {
  const r = await running();
  await r.connect(r.man(1), { number: 1 });
  r.a.clock.now = START + ROUND - 1;
  assert.ok((await r.m.day(r.man(1).token)).connection);
  // The settlement starts before the end of the round, and the answer is built after it.
  const times = [START + ROUND - 1, START + ROUND];
  const response = await handle(
    new Request("http://test/api/days/day", {
      headers: { authorization: `Bearer ${r.man(1).token}` },
    }),
    r.a.db,
    () => times.shift() ?? START + ROUND
  );
  const slow = (await response.json()) as DayView;
  assert.deepEqual([slow.connection, slow.round?.current], [null, 2]);
  r.a.clock.now = START + ROUND;
  assert.equal((await r.m.day(r.man(1).token)).connection, null);
});

test("each change raises the revision once, and a repeated request does not", async () => {
  const r = await running(1, 1);
  const revision = async () => (await r.m.day(r.man(1).token)).revision;
  // Two check-ins and the start.
  assert.equal(await revision(), 3);
  await r.m.enter(r.man(1).token);
  await start(r.a, r.cookie);
  assert.equal(await revision(), 3);
  const made = await r.connect(r.man(1), { number: 1 });
  assert.deepEqual([made.data.revision, made.data.at], [4, r.a.clock.now]);
  await r.send(r.woman(1), { last: null, round: 1, target: { number: 1 } });
  assert.equal(await revision(), 4);
  const id = idOf(made.data);
  for (let i = 0; i < 2; i += 1) await r.act(r.man(1), id, "end");
  assert.equal(await revision(), 5);
  for (let i = 0; i < 2; i += 1) await r.act(r.man(1), id, "wrong");
  assert.equal(await revision(), 6);
});

test("no answer names the partner", async () => {
  const r = await running(1, 1);
  const phone = (a: App, id: string) =>
    String(a.db.prepare("SELECT phone FROM users WHERE id = ?").get(id)?.phone);
  const made = await r.connect(r.man(1), { number: 1 });
  const answers = [made.data];
  for (const path of ["/days/day", "/matches", "/me", "/orders"])
    answers.push((await r.a.call<Answer>("GET", path, r.man(1).token)).data);
  const secrets = ["테스트20", phone(r.a, r.woman(1).id), r.woman(1).id];
  for (const data of answers)
    for (const secret of secrets) assert.ok(!JSON.stringify(data).includes(secret), secret);
});

test("the database refuses what the rules forbid", async () => {
  const r = await running(2, 2);
  let n = 0;
  const insert = (round: number | null, man: string | null, woman: string | null) => {
    n += 1;
    r.a.db
      .prepare(
        `INSERT INTO connections (id, schedule_id, round, man_id, woman_id, made_by, method, at)
        VALUES (?, 'day', ?, ?, ?, ?, 'scan', 0)`
      )
      .run(`c${n}`, round, man, woman, r.man(1).id);
  };
  const [m1, m2, w1, w2] = [r.man(1).id, r.man(2).id, r.woman(1).id, r.woman(2).id];
  const absent = await r.m.member(40, "female");
  insert(1, m1, w1);
  assert.throws(() => insert(2, m1, w1), /UNIQUE/);
  assert.throws(() => insert(1, m1, w2), /UNIQUE/);
  assert.throws(() => insert(1, m2, w1), /UNIQUE/);
  assert.throws(() => insert(2, w2, m2), /FOREIGN KEY/);
  assert.throws(() => insert(2, m1, absent.id), /FOREIGN KEY/);
  assert.throws(() => insert(null, m2, w2), /NOT NULL/);
  assert.throws(() => insert(2, null, w2), /NOT NULL/);
  assert.throws(() => insert(2, m2, null), /NOT NULL/);
  assert.throws(
    () =>
      r.a.db
        .prepare(
          `INSERT INTO connections (schedule_id, round, man_id, woman_id, made_by, method, at)
          VALUES ('day', 2, ?, ?, ?, 'scan', 0)`
        )
        .run(m2, w2, m2),
    /NOT NULL/
  );
  r.a.db.exec("UPDATE connections SET wrong_at = 1");
  insert(1, m1, w1);
});
