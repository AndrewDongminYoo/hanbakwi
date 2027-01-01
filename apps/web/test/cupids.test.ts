import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AUTO_RELEASE_MS,
  confirmationDeadline,
  CONTACT_MS,
  CUPID_ANSWER_MS,
  CUPID_CONTACT_MS,
  CUPID_SEND_MS,
  type AnswerInput,
  type CupidAction,
  type Cupids,
  type DayView,
  type ReceivedCupid,
  type SentCupid,
} from "@hanbakwi/domain";
import { app, consents, START } from "./app.ts";
import {
  anonymous,
  answer,
  code,
  END,
  idOf,
  meetup,
  NEVER,
  ready,
  ROUND,
  running,
  talked,
  YES,
  type App,
  type Person,
  type Running,
} from "./meetup.ts";

const RELEASE = END + AUTO_RELEASE_MS;
const NO: AnswerInput = { choice: "no", impressions: [], note: "" };
const PROFILE = { idealType: "차분한 이상형", introduction: "산책하는 자기소개" };
const SHOWN = { ...PROFILE, education: null, maritalChecked: true };
const PATHS = ["/cupids", "/me", "/days/day", "/matches", "/orders"];
type Reply = Cupids & { code: string };

/** The name and the phone number of `join(n)`, as they are in JSON. */
const contactOf = (n: number) => ({
  name: `테스트${n}`,
  phone: `0101234${String(n).padStart(4, "0")}`,
});
const has = (text: string, { name, phone }: { name: string; phone: string }) =>
  text.includes(`"${name}"`) || text.includes(phone);

const list = async (a: App, p: Person) => (await a.call<Reply>("GET", "/cupids", p.token)).data;
const send = (
  a: App,
  p: Person,
  connectionId: string,
  over: { expectedCash?: number; useCredit?: boolean } = {}
) =>
  a.call<Reply>("POST", "/cupids", p.token, {
    connectionId,
    expectedCash: 30_000,
    useCredit: false,
    ...over,
  });
const reply = (a: App, p: Person, id: string, action: "accept" | "decline") =>
  a.call<Reply>("POST", `/cupids/${id}/${action}`, p.token);
const actionsOf = async (r: Running, p: Person): Promise<CupidAction[]> =>
  (await r.m.day(p.token)).results?.people.map((person) => person.cupid) ?? [];
const give = (a: App, p: Person, amount: number) =>
  a.db
    .prepare("INSERT INTO credits (user_id, amount, created_at) VALUES (?, ?, 0)")
    .run(p.id, amount);
const count = (a: App, table: "credits" | "cupids" | "notifications") =>
  Number(a.db.prepare(`SELECT count(*) AS n FROM ${table}`).get()?.n);
const written = (a: App) => [count(a, "cupids"), count(a, "credits"), count(a, "notifications")];
const entries = (a: App, p: Person) =>
  a.db
    .prepare(
      "SELECT amount, created_at AS at FROM credits WHERE user_id = ? AND cupid_id IS NOT NULL ORDER BY id"
    )
    .all(p.id)
    .map((row) => ({ ...row }));
const texts = async (a: App, p: Person) =>
  (await a.me(p.token)).notifications
    .filter((n) => n.text.includes("큐피드"))
    .map((n) => [n.text, n.createdAt]);
const RETURNED = "큐피드가 이어지지 않아서 30,000원을 금액권으로 돌려드렸어요.";
const ACCEPTED = "큐피드가 이어졌어요. 앱의 큐피드에서 연락처를 확인해 주세요.";

function only<T extends ReceivedCupid | SentCupid>(cupids: T[]): T {
  assert.equal(cupids.length, 1);
  return cupids[0] as T;
}

/** The first man and the first woman talked, sent these answers, and see the results. */
async function released(man: AnswerInput | null = NO, woman: AnswerInput | null = NO) {
  const t = await talked();
  await t.r.a.call("POST", "/profile", t.man.token, PROFILE);
  if (man) assert.equal((await answer(t.r, t.man, t.id, man)).status, 200);
  if (woman) assert.equal((await answer(t.r, t.woman, t.id, woman)).status, 200);
  t.r.a.clock.now = RELEASE;
  // Writes the notifications about the release, so that a test can count its own ones.
  await t.r.a.call("GET", "/home", null);
  return { ...t, a: t.r.a };
}

/** The man also sent a Cupid at the release. */
async function sent(woman: AnswerInput | null = NO) {
  const t = await released(NO, woman);
  const first = await send(t.a, t.man, t.id);
  assert.equal(first.status, 200, JSON.stringify(first.data));
  return { ...t, cupid: only(first.data.sent).id };
}

/** A session also lasts 30 days. */
async function signInAgain(a: App, man: Person, woman: Person) {
  man.token = await a.join(1);
  woman.token = await a.join(20, "female");
}

/** The settlement still has `before`, and everything after it has `after`. */
function moveAfterSettlement(a: App, before: number, after: number) {
  let reads = 0;
  Object.defineProperty(a.clock, "now", {
    configurable: true,
    get: () => (reads++ === 0 ? before : after),
  });
  return () => {
    assert.ok(reads > 1, "the change must read the clock again");
    Object.defineProperty(a.clock, "now", { configurable: true, value: after, writable: true });
  };
}

test("a member can send one for each relation, and the other person sees who and how much", async () => {
  for (const [mine, theirs, wait] of [
    [YES, YES, CONTACT_MS],
    [YES, NO, 0],
    [NO, YES, 0],
    [NO, NO, 0],
  ] as const) {
    const { a, id, man, woman } = await released(mine, theirs);
    a.clock.now = RELEASE + wait;
    const first = await send(a, man, id);
    assert.equal(first.status, 200, JSON.stringify(first.data));
    const cupid = only(first.data.sent);
    const until = a.clock.now + CUPID_ANSWER_MS;
    const person = {
      birthBand: "90년대 초반",
      jobChecked: false,
      jobGroup: "개발·데이터",
      metAt: START,
      number: 1,
      title: "성수 한바퀴 클래식",
    };
    const shared = {
      contact: null,
      id: cupid.id,
      leftMs: CUPID_ANSWER_MS,
      person,
      price: 30_000,
      until,
    };
    assert.deepEqual(first.data, {
      at: a.clock.now,
      received: [],
      sent: [{ ...shared, state: "waiting" }],
    });
    const other = await list(a, woman);
    assert.deepEqual(other, {
      at: a.clock.now,
      received: [{ ...shared, profile: SHOWN, state: "open" }],
      sent: [],
    });
    assert.ok(!has(JSON.stringify(other), contactOf(1)));
    assert.deepEqual(await texts(a, woman), [
      [
        "성수 한바퀴 클래식에서 만난 분이 3만 원을 내고 큐피드를 보냈어요. 7일 안에 답해 주세요.",
        a.clock.now,
      ],
    ]);
    assert.deepEqual(await texts(a, man), []);
    assert.equal(a.push.sent.length, 0);
  }
});

test("a send is possible from the release until 30 days after it", async () => {
  const { a, id, man, r, woman } = await released(YES, NO);
  a.clock.now = RELEASE - 1;
  assert.deepEqual(code(await send(a, man, id)), [409, "notReleased"]);
  a.clock.now = RELEASE;
  assert.deepEqual(await actionsOf(r, man), ["possible"]);
  a.clock.now = RELEASE + CUPID_SEND_MS - 1;
  await signInAgain(a, man, woman);
  assert.deepEqual(await actionsOf(r, man), ["possible"]);
  assert.equal((await send(a, man, id)).status, 200);

  const late = await released(YES, NO);
  late.a.clock.now = RELEASE + CUPID_SEND_MS;
  await signInAgain(late.a, late.man, late.woman);
  assert.deepEqual(await actionsOf(late.r, late.man), [null]);
  const before = written(late.a);
  assert.deepEqual(code(await send(late.a, late.man, late.id)), [409, "cupidClosed"]);
  assert.deepEqual(written(late.a), before);

  const early = await released(YES, NO);
  assert.equal((await send(early.a, early.man, early.id)).status, 200);

  const both = await released(YES, YES);
  both.a.clock.now = RELEASE + CONTACT_MS - 1;
  assert.deepEqual(await actionsOf(both.r, both.man), [null]);
  assert.deepEqual(code(await send(both.a, both.man, both.id)), [409, "contactOpen"]);
  both.a.clock.now += 1;
  assert.deepEqual(await actionsOf(both.r, both.man), ["possible"]);
  assert.equal((await send(both.a, both.man, both.id)).status, 200);
});

test("an evening meetup has no Cupid", async () => {
  const a = app();
  const m = meetup(a, START, "m07", "evening");
  const [man, woman] = [await m.member(1), await m.member(20, "female")];
  for (const p of [man, woman]) assert.equal((await m.enter(p.token)).status, 200);
  a.db
    .prepare(
      `INSERT INTO connections (id, schedule_id, round, man_id, woman_id, made_by, method, at)
      VALUES ('direct', 'evening', 1, ?, ?, ?, 'scan', ?)`
    )
    .run(man.id, woman.id, man.id, START);
  a.clock.now = START + 2 * CONTACT_MS;
  await a.call("GET", "/home", null);
  const before = written(a);
  assert.deepEqual(code(await send(a, man, "direct")), [404, "notFound"]);
  assert.deepEqual(written(a), before);
});

test("only a conversation in the own results can get one", async () => {
  const { a, id, r } = await released();
  const before = written(a);
  assert.deepEqual(code(await send(a, r.man(2), id)), [404, "notFound"]);
  assert.deepEqual(code(await send(a, r.man(1), "nothing")), [404, "notFound"]);
  assert.deepEqual(written(a), before);

  const wrong = await talked();
  await wrong.r.act(wrong.woman, wrong.id, "wrong");
  const never = await talked();
  await answer(never.r, never.man, never.id, NEVER);
  for (const t of [wrong, never]) {
    t.r.a.clock.now = RELEASE;
    assert.deepEqual(code(await send(t.r.a, t.man, t.id)), [404, "notFound"]);
    assert.equal(count(t.r.a, "cupids"), 0);
  }
});

test("the credit pays first, and the server refuses another amount than the shown one", async () => {
  for (const [credit, useCredit, used] of [
    [0, true, 0],
    [10_000, true, 10_000],
    [30_000, true, 30_000],
    [50_000, true, 30_000],
    [50_000, false, 0],
  ] as const) {
    const { a, id, man } = await released();
    if (credit) give(a, man, credit);
    const cash = 30_000 - used;
    const before = written(a);
    for (const expectedCash of [cash + 1, cash === 30_000 ? 0 : 30_000]) {
      assert.deepEqual(code(await send(a, man, id, { expectedCash, useCredit })), [
        409,
        "priceChanged",
      ]);
      assert.deepEqual(written(a), before);
    }
    assert.equal((await send(a, man, id, { expectedCash: cash, useCredit })).status, 200);
    assert.deepEqual(
      { ...a.db.prepare("SELECT price, credit_used, cash, sent_at FROM cupids").get() },
      { cash, credit_used: used, price: 30_000, sent_at: RELEASE }
    );
    assert.equal((await a.me(man.token)).credit, credit - used);
    assert.deepEqual(entries(a, man), used ? [{ amount: -used, at: RELEASE }] : []);
  }
});

test("a repeated send returns the first one and takes nothing", async () => {
  const { a, id, man, woman } = await released();
  give(a, man, 30_000);
  const input = { expectedCash: 0, useCredit: true };
  const cupid = only((await send(a, man, id, input)).data.sent).id;
  const saved = written(a);
  const again = async (state: SentCupid["state"]) => {
    const second = await send(a, man, id, input);
    assert.equal(second.status, 200, JSON.stringify(second.data));
    const { id: same, state: seen } = only(second.data.sent);
    assert.deepEqual([same, seen], [cupid, state]);
  };
  await again("waiting");
  assert.deepEqual(written(a), saved);
  assert.equal((await a.me(man.token)).credit, 0);
  await reply(a, woman, cupid, "accept");
  await again("accepted");
  a.clock.now = RELEASE + CUPID_SEND_MS;
  await signInAgain(a, man, woman);
  await again("accepted");
  assert.deepEqual([count(a, "cupids"), entries(a, man).length], [1, 1]);
});

test("an accept works until the deadline, and gives both the contact", async () => {
  const { a, cupid, man, woman } = await sent();
  a.clock.now = RELEASE + CUPID_ANSWER_MS - 1;
  const accepted = await reply(a, woman, cupid, "accept");
  assert.equal(accepted.status, 200);
  const until = a.clock.now + CUPID_CONTACT_MS;
  const seen = ({ contact, leftMs, state, until: end }: ReceivedCupid | SentCupid) => ({
    contact,
    leftMs,
    state,
    until: end,
  });
  const open = { leftMs: CUPID_CONTACT_MS, state: "accepted", until };
  const received = only(accepted.data.received);
  assert.deepEqual(seen(received), { ...open, contact: contactOf(1) });
  assert.equal(received.profile, null);
  assert.deepEqual(seen(only((await list(a, man)).sent)), { ...open, contact: contactOf(20) });
  assert.deepEqual(await texts(a, man), [[ACCEPTED, a.clock.now]]);

  a.clock.now += 1000;
  const again = await reply(a, woman, cupid, "accept");
  assert.deepEqual([again.status, only(again.data.received).until], [200, until]);
  // Also after the deadline of the Cupid.
  for (const later of [0, CUPID_ANSWER_MS]) {
    a.clock.now += later;
    assert.deepEqual(code(await reply(a, woman, cupid, "decline")), [409, "alreadyAccepted"]);
    assert.equal((await reply(a, woman, cupid, "accept")).status, 200);
  }
  assert.equal((await texts(a, man)).length, 1);

  const late = await sent();
  late.a.clock.now = RELEASE + CUPID_ANSWER_MS;
  for (const action of ["accept", "decline"] as const)
    assert.deepEqual(code(await reply(late.a, late.woman, late.cupid, action)), [409, "cupidOver"]);
  assert.deepEqual((await list(late.a, late.woman)).received, []);
});

test("nobody answers a Cupid after its amount came back", async () => {
  const { a, cupid, man, r, woman } = await sent();
  a.clock.now = RELEASE + CUPID_ANSWER_MS;
  await a.call("GET", "/home", null);
  a.clock.now -= 1;
  const over = only((await list(a, man)).sent);
  assert.deepEqual([over.state, over.leftMs], ["returned", 0]);
  assert.deepEqual((await list(a, woman)).received, []);
  assert.deepEqual(await actionsOf(r, woman), ["possible"]);
  assert.equal(only((await list(a, man)).sent).state, "returned");
  assert.deepEqual(await actionsOf(r, man), ["returned"]);
  for (const action of ["accept", "decline"] as const)
    assert.deepEqual(code(await reply(a, woman, cupid, action)), [409, "cupidOver"]);
});

test("a decline can become an accept, but not the other way", async () => {
  const { a, cupid, man, woman } = await sent();
  a.clock.now += ROUND;
  const declined = only((await reply(a, woman, cupid, "decline")).data.received);
  assert.deepEqual(
    [declined.state, declined.profile, declined.contact, declined.until],
    ["declined", SHOWN, null, RELEASE + CUPID_ANSWER_MS]
  );
  const row = () => ({ ...a.db.prepare("SELECT declined_at, accepted_at FROM cupids").get() });
  const first = row();
  a.clock.now += ROUND;
  assert.equal((await reply(a, woman, cupid, "decline")).status, 200);
  assert.deepEqual(row(), first);
  assert.equal(only((await reply(a, woman, cupid, "accept")).data.received).state, "accepted");
  assert.deepEqual(code(await reply(a, woman, cupid, "decline")), [409, "alreadyAccepted"]);
  assert.equal(only((await list(a, man)).sent).state, "accepted");
});

test("only the other person can answer", async () => {
  const { a, cupid, man, r } = await sent();
  for (const action of ["accept", "decline"] as const) {
    // The sender gets the same answer as a stranger.
    for (const p of [man, r.woman(2)])
      assert.deepEqual(code(await reply(a, p, cupid, action)), [404, "notFound"]);
    assert.deepEqual(code(await reply(a, man, "nothing", action)), [404, "notFound"]);
  }
});

/** Everything that the sender can receive, at each time that matters. */
async function seenBySender(woman: AnswerInput | null, decline: boolean): Promise<string[]> {
  const t = await released(NO, woman);
  // This code is random for each member.
  t.a.db.prepare("UPDATE users SET invite_code = 'FIXED' WHERE id = ?").run(t.man.id);
  // The ones about the release are in the order of random IDs. All later IDs are compared.
  t.a.db.prepare("DELETE FROM notifications").run();
  give(t.a, t.man, 10_000);
  const input = { expectedCash: 20_000, useCredit: true };
  const cupid = only((await send(t.a, t.man, t.id, input)).data.sent).id;
  t.a.clock.now += ROUND;
  if (decline)
    assert.equal(
      only((await reply(t.a, t.woman, cupid, "decline")).data.received).state,
      "declined"
    );
  const seen = [];
  const deadline = RELEASE + CUPID_ANSWER_MS;
  for (const now of [t.a.clock.now, deadline - 1, deadline, deadline + CONTACT_MS]) {
    t.a.clock.now = now;
    const answers: unknown[] = [];
    for (const path of PATHS) answers.push(await t.a.call("GET", path, t.man.token));
    answers.push(await send(t.a, t.man, t.id, input));
    for (const action of ["accept", "decline"] as const)
      answers.push(await reply(t.a, t.man, cupid, action));
    seen.push(anonymous(answers));
  }
  return seen;
}

test("the sender cannot see a decline", async () => {
  const [open, declined] = [await seenBySender(NO, false), await seenBySender(NO, true)];
  assert.equal(new Set(open).size, 4);
  assert.deepEqual(declined, open);
});

test("a person who answered that they never met gets it, and the sender does not notice", async () => {
  assert.deepEqual(await seenBySender(NEVER, false), await seenBySender(null, false));
  const { a, cupid, man, r, woman } = await sent(NEVER);
  assert.deepEqual(await actionsOf(r, woman), []);
  assert.equal(only((await list(a, woman)).received).state, "open");
  assert.equal((await reply(a, woman, cupid, "accept")).status, 200);
  assert.deepEqual(only((await list(a, man)).sent).contact, contactOf(20));
});

test("without an accept the full amount comes back once, with the time of the deadline", async () => {
  const deadline = RELEASE + CUPID_ANSWER_MS;
  for (const used of [0, 10_000, 30_000]) {
    const { a, id, man, woman } = await released();
    if (used) give(a, man, used);
    const input = { expectedCash: 30_000 - used, useCredit: true };
    const cupid = only((await send(a, man, id, input)).data.sent).id;
    a.clock.now = deadline - 1;
    assert.equal((await a.me(man.token)).credit, 0);
    a.clock.now = deadline + ROUND;
    for (let i = 0; i < 2; i += 1) {
      assert.equal((await a.me(man.token)).credit, 30_000);
      assert.equal(only((await list(a, man)).sent).state, "returned");
      assert.deepEqual((await list(a, woman)).received, []);
    }
    assert.deepEqual(entries(a, man), [
      ...(used ? [{ amount: -used, at: RELEASE }] : []),
      { amount: 30_000, at: deadline },
    ]);
    assert.deepEqual(await texts(a, man), [[RETURNED, deadline]]);
    assert.equal(a.db.prepare("SELECT returned_at AS at FROM cupids").get()?.at, deadline);
    assert.throws(
      () =>
        a.db
          .prepare(
            "INSERT INTO credits (user_id, amount, cupid_id, created_at) VALUES (?, 1, ?, 0)"
          )
          .run(man.id, cupid),
      /UNIQUE/
    );
  }

  const { a, cupid, man, woman } = await sent();
  await reply(a, woman, cupid, "accept");
  a.clock.now = deadline + ROUND;
  assert.equal((await a.me(man.token)).credit, 0);
  assert.deepEqual(entries(a, man), []);
  assert.throws(() => a.db.prepare("UPDATE cupids SET returned_at = 1").run(), /CHECK/);
});

test("an amount that is due between the settlement and a payment is in the balance", async () => {
  const deadline = RELEASE + CUPID_ANSWER_MS;
  const r = await running();
  const [man, other] = [r.man(1), r.woman(1)];
  const first = idOf((await r.connect(man, { number: 1 })).data);
  r.a.clock.now = START + ROUND;
  const second = idOf((await r.connect(man, { number: 2 })).data);
  r.a.clock.now = RELEASE;
  assert.equal((await send(r.a, man, first)).status, 200);
  let finish = moveAfterSettlement(r.a, deadline - 1, deadline);
  const next = await send(r.a, man, second, { expectedCash: 0, useCredit: true });
  finish();
  assert.equal(next.status, 200, JSON.stringify(next.data));
  assert.deepEqual(entries(r.a, man), [
    { amount: 30_000, at: deadline },
    { amount: -30_000, at: deadline },
  ]);
  assert.equal((await r.a.me(man.token)).credit, 0);
  assert.equal((await list(r.a, other)).received.length, 0);

  const t = await sent();
  // The meetups of the sample data are over by then.
  meetup(t.a, deadline + 10 * CONTACT_MS, "m01", "next");
  t.a.db.prepare("UPDATE schedules SET list_male = 49000 WHERE id = 'next'").run();
  finish = moveAfterSettlement(t.a, deadline - 1, deadline);
  const order = await t.a.call("POST", "/orders", t.man.token, {
    consents,
    couponId: null,
    expectedCash: 19_000,
    scheduleId: "next",
    useCredit: true,
  });
  finish();
  assert.equal(order.status, 200, JSON.stringify(order.data));
  assert.equal((await t.a.me(t.man.token)).credit, 0);
  assert.deepEqual(entries(t.a, t.man), [{ amount: 30_000, at: deadline }]);
});

test("credit of a meetup that is cancelled just before the send is in the balance", async () => {
  const { a, id, man } = await released();
  const startsAt = START + 5 * CONTACT_MS;
  const next = meetup(a, startsAt, "m01", "next");
  next.book(man.id);
  a.db.prepare("UPDATE schedules SET state = 'open' WHERE id = 'next'").run();
  a.db
    .prepare("UPDATE orders SET price = 30000, credit_used = 30000 WHERE schedule_id = 'next'")
    .run();
  const deadline = confirmationDeadline(startsAt);
  const finish = moveAfterSettlement(a, deadline - 1, deadline);
  const paid = await send(a, man, id, { expectedCash: 0, useCredit: true });
  finish();
  assert.equal(paid.status, 200, JSON.stringify(paid.data));
  assert.equal((await a.me(man.token)).credit, 0);
});

test("no answer says that a Cupid is over before its amount is back", async () => {
  const deadline = RELEASE + CUPID_ANSWER_MS;
  const requests: Array<
    [name: string, request: (t: Awaited<ReturnType<typeof sent>>) => Promise<string | undefined>]
  > = [
    ["the list", async ({ a, man }) => only((await list(a, man)).sent).state],
    [
      "the results",
      async ({ man, r }) => (await actionsOf(r, man)).find((action) => action !== null) ?? "",
    ],
    ["a repeated send", async ({ a, id, man }) => only((await send(a, man, id)).data.sent).state],
  ];
  for (const [name, request] of requests) {
    const t = await sent();
    const finish = moveAfterSettlement(t.a, deadline - 1, deadline);
    assert.equal(await request(t), "returned", name);
    finish();
    // Read from the database, because the next request settles again.
    const row = t.a.db.prepare("SELECT returned_at AS at FROM cupids").get();
    assert.equal(row?.at, deadline, name);
    assert.deepEqual(entries(t.a, t.man), [{ amount: 30_000, at: deadline }], name);
    assert.deepEqual(await texts(t.a, t.man), [[RETURNED, deadline]], name);
    assert.equal((await t.a.me(t.man.token)).credit, 30_000, name);
    assert.equal(entries(t.a, t.man).length, 1, name);
  }
});

test("the other direction waits for an answer and for the end of the contact", async () => {
  const { a, cupid, id, man, r, woman } = await sent();
  const refused = async (reason: string) => {
    const before = written(a);
    assert.deepEqual(code(await send(a, woman, id)), [409, reason]);
    assert.deepEqual(written(a), before);
  };
  assert.deepEqual(
    [await actionsOf(r, man), await actionsOf(r, woman)],
    [["waiting"], ["received"]]
  );
  await refused("answerFirst");
  await reply(a, woman, cupid, "decline");
  assert.deepEqual(
    [await actionsOf(r, man), await actionsOf(r, woman)],
    [["waiting"], ["received"]]
  );
  await refused("answerFirst");
  await reply(a, woman, cupid, "accept");
  assert.deepEqual(
    [await actionsOf(r, man), await actionsOf(r, woman)],
    [["accepted"], ["accepted"]]
  );
  await refused("contactOpen");
  a.clock.now = RELEASE + CUPID_CONTACT_MS - 1;
  await refused("contactOpen");
  a.clock.now += 1;
  assert.deepEqual(
    [await actionsOf(r, man), await actionsOf(r, woman)],
    [["accepted"], ["possible"]]
  );
  assert.equal((await send(a, woman, id)).status, 200);
  assert.deepEqual(
    [await actionsOf(r, man), await actionsOf(r, woman)],
    [["received"], ["waiting"]]
  );

  const back = await sent();
  back.a.clock.now = RELEASE + CUPID_ANSWER_MS;
  assert.deepEqual(
    [await actionsOf(back.r, back.man), await actionsOf(back.r, back.woman)],
    [["returned"], ["possible"]]
  );
  const reverse = only((await send(back.a, back.woman, back.id)).data.sent).id;
  await reply(back.a, back.man, reverse, "accept");
  assert.deepEqual(await actionsOf(back.r, back.man), ["accepted"]);
  // The contact of the second one is over, so the own one counts again.
  back.a.clock.now += CUPID_CONTACT_MS;
  assert.deepEqual(await actionsOf(back.r, back.man), ["returned"]);
});

test("the contact is only for the two people, and only for 7 days after the accept", async () => {
  const { a, cupid, man, r, woman } = await sent();
  const pairs = [
    [man, contactOf(20)],
    [woman, contactOf(1)],
  ] as const;
  const everything = async (p: Person) => {
    const answers = [];
    for (const path of [...PATHS, "/report", "/days/day/report"])
      answers.push((await a.call("GET", path, p.token)).data);
    return JSON.stringify(answers);
  };
  const hidden = async () => {
    for (const [p, partner] of pairs) assert.ok(!has(await everything(p), partner));
  };
  const outside = async () => {
    for (const p of [r.man(2), r.woman(2)]) {
      const text = await everything(p);
      assert.ok(!has(text, contactOf(1)) && !has(text, contactOf(20)));
      assert.ok(!text.includes(PROFILE.introduction));
    }
  };
  await hidden();
  await outside();
  await reply(a, woman, cupid, "decline");
  await hidden();
  await reply(a, woman, cupid, "accept");
  await outside();
  a.clock.now = RELEASE + CUPID_CONTACT_MS - 1;
  for (const [p, partner] of pairs) assert.ok(has(JSON.stringify(await list(a, p)), partner));
  // Only the list of the Cupids has it.
  for (const [p, partner] of pairs)
    for (const path of PATHS.slice(1))
      assert.ok(!has(JSON.stringify((await a.call("GET", path, p.token)).data), partner));
  await outside();
  a.clock.now += 1;
  await hidden();
  const over = only((await list(a, man)).sent);
  assert.deepEqual([over.state, over.leftMs, over.contact], ["accepted", 0, null]);
});

test("each Cupid has its own end", async () => {
  const r = await running();
  const { a } = r;
  // In the first round man 1 meets woman 1 and man 2 meets woman 2, and in the second round man 2 meets woman 1.
  const one = idOf((await r.connect(r.man(1), { number: 1 })).data);
  const other = idOf((await r.connect(r.man(2), { number: 2 })).data);
  a.clock.now = START + ROUND;
  const two = idOf((await r.connect(r.man(2), { number: 1 })).data);
  a.clock.now = RELEASE;
  await send(a, r.man(1), one);
  a.clock.now += ROUND;
  await send(a, r.man(2), two);
  await send(a, r.man(2), other);
  const received = (await list(a, r.woman(1))).received;
  // The newest one is first.
  assert.deepEqual(
    received.map((c) => [c.person.number, c.leftMs]),
    [
      [2, CUPID_ANSWER_MS],
      [1, CUPID_ANSWER_MS - ROUND],
    ]
  );
  await reply(a, r.woman(1), received[0]?.id ?? "", "accept");
  assert.deepEqual(
    (await list(a, r.woman(1))).received.map((c) => c.state),
    ["accepted", "open"]
  );
  assert.deepEqual(
    (await list(a, r.man(2))).sent.map((c) => c.state),
    ["waiting", "accepted"]
  );
  a.clock.now = RELEASE + CUPID_ANSWER_MS;
  const credits = async () => [
    (await a.me(r.man(1).token)).credit,
    (await a.me(r.man(2).token)).credit,
  ];
  assert.deepEqual(await credits(), [30_000, 0]);
  a.clock.now += ROUND;
  assert.deepEqual(await credits(), [30_000, 30_000]);
});

test("one tester alone sees an accept and a refund", async () => {
  const s = await ready();
  const ids: string[] = [];
  for (const number of [1, 2]) {
    const id = idOf((await s.connect(number)).data);
    ids.push(id);
    s.a.clock.now += ROUND;
    const saved = await s.a.call("POST", `/days/ready/connections/${id}/answer`, s.token, NO);
    assert.equal(saved.status, 200);
  }
  s.a.clock.now = (await s.day()).answers?.until ?? 0;
  const tester = { id: (await s.a.me(s.token)).id, token: s.token };
  const states = async () =>
    (await list(s.a, tester)).sent.map((c) => [c.person.number, c.state, c.contact !== null]);
  for (const id of ids) assert.equal((await send(s.a, tester, id)).status, 200);
  assert.deepEqual(await states(), [
    [2, "waiting", false],
    [1, "accepted", true],
  ]);
  assert.deepEqual(await texts(s.a, tester), [[ACCEPTED, s.a.clock.now]]);
  s.a.clock.now += CUPID_ANSWER_MS;
  assert.deepEqual(await states(), [
    [2, "returned", false],
    [1, "accepted", false],
  ]);
  assert.equal((await s.a.me(s.token)).credit, 30_000);
});

test("every route needs a login", async () => {
  const a = app();
  for (const [method, path] of [
    ["GET", "/cupids"],
    ["POST", "/cupids"],
    ["POST", "/cupids/x/accept"],
    ["POST", "/cupids/x/decline"],
  ] as const)
    assert.deepEqual(code(await a.call<Reply>(method, path, null)), [401, "signInRequired"]);
});
