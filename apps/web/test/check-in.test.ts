import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DAY,
  HOUR,
  profileError,
  type DayView,
  type MatchSession,
  type OrderView,
} from "@hanbakwi/domain";
import { listVenues } from "../src/server/venue.ts";
import { listAtRisk } from "../src/server/offers.ts";
import { handle } from "../src/server/router.ts";
import { app, START } from "./app.ts";
import { MINUTE, meetup, PASSWORD, start, venue, type App } from "./meetup.ts";

const penalties = (a: App, userId: string) =>
  a.db
    .prepare("SELECT kind, at FROM penalties WHERE user_id = ?")
    .all(userId)
    .map((p) => ({ ...p }));
const sessionOf = async (a: App, token: string, id = "day") =>
  (await a.call<MatchSession[]>("GET", "/matches", token)).data.find((s) => s.scheduleId === id);

test("the current and the previous code work, older and wrong ones do not", async () => {
  const a = app();
  const m = meetup(a, START + 10 * MINUTE);
  const [now, before, old, wrong] = [
    await m.member(1),
    await m.member(2),
    await m.member(3),
    await m.member(4),
  ];
  assert.match(m.code(), /^\d{6}$/);
  assert.equal((await m.enter(now.token)).status, 200);
  assert.equal((await m.enter(before.token, m.code(START - 30_000))).status, 200);
  const refused = await m.enter(old.token, m.code(START - 60_000));
  assert.deepEqual([refused.status, refused.data.code], [400, "checkInCode"]);
  for (const code of ["12345", "", "abcdef"])
    assert.equal((await m.enter(wrong.token, code)).data.code, "checkInCode");
  meetup(a, START + 10 * MINUTE, "m01", "other");
  assert.equal((await m.day(old.token)).checkedInAt, null);
});

test("another schedule has another code", async () => {
  const a = app();
  const [m, other] = [meetup(a, START), meetup(a, START, "m01", "other")];
  assert.notEqual(m.code() + m.code(START + HOUR), other.code() + other.code(START + HOUR));
});

test("check-in needs a paid order for a confirmed schedule and the open window", async () => {
  const a = app();
  const m = meetup(a, START + 30 * MINUTE);
  const [{ token }, stranger] = [await m.member(1), await a.join(2)];
  assert.equal((await m.enter(stranger)).status, 404);
  assert.equal((await a.call("GET", "/days/day", stranger)).status, 404);
  assert.equal((await a.call("GET", "/days/day", null)).status, 401);
  a.clock.now = START - 1;
  assert.equal((await m.day(token)).phase, "early");
  assert.deepEqual((await m.enter(token)).data.code, "checkInClosed");
  a.clock.now = START;
  assert.equal((await m.day(token)).phase, "checkIn");
  a.db.exec("UPDATE schedules SET state = 'open' WHERE id = 'day'");
  // The deadline has passed, so the state is settled by the next request.
  a.db.exec("UPDATE schedules SET state = 'cancelled' WHERE id = 'day'");
  assert.deepEqual((await m.enter(token)).data.code, "checkInClosed");
  a.db.exec("UPDATE schedules SET state = 'confirmed' WHERE id = 'day'");
  a.clock.now = START + 150 * MINUTE;
  assert.deepEqual((await m.enter(token)).data.code, "checkInClosed");
  assert.equal((await m.day(token)).phase, "notStarted");
  a.db.exec("UPDATE orders SET status = 'cancelled' WHERE schedule_id = 'day'");
  assert.equal((await m.enter(token)).status, 404);
});

test("a second check-in keeps the first time and number, whatever the code is", async () => {
  const a = app();
  const m = meetup(a, START + 10 * MINUTE);
  const { token } = await m.member(1);
  const first = (await m.enter(token)).data;
  assert.deepEqual([first.phase, first.checkedInAt, first.number], ["waiting", START, 1]);
  a.clock.now += MINUTE;
  const again = await m.enter(token, "wrong");
  assert.deepEqual([again.status, again.data.checkedInAt, again.data.number], [200, START, 1]);
});

test("numbers count separately for each gender, and an evening has none", async () => {
  const a = app();
  const m = meetup(a, START);
  const numbers = [];
  for (const [n, gender] of [
    [1, "male"],
    [2, "female"],
    [3, "male"],
    [4, "female"],
  ] as const)
    numbers.push((await m.enter((await m.member(n, gender)).token)).data.number);
  assert.deepEqual(numbers, [1, 1, 2, 2]);
  const evening = meetup(a, START, "m07", "evening");
  const view = (await evening.enter((await evening.member(5)).token)).data;
  assert.deepEqual([view.hasRounds, view.number, view.phase], [false, null, "waiting"]);
});

test("5 wrong codes block that member for 5 minutes", async () => {
  const a = app();
  const m = meetup(a, START);
  const [blocked, other] = [await m.member(1), await m.member(2)];
  for (let i = 0; i < 5; i += 1)
    assert.equal((await m.enter(blocked.token, "wrong")).data.code, "checkInCode");
  a.clock.now += 5 * MINUTE - 1;
  const refused = await m.enter(blocked.token);
  assert.deepEqual([refused.status, refused.data.code], [429, "tooManyAttempts"]);
  assert.equal((await m.enter(other.token)).status, 200);
  a.clock.now += 1;
  assert.equal((await m.enter(blocked.token)).status, 200);
});

test("the block starts at the fifth wrong code, also when the first one is old", async () => {
  const a = app();
  const m = meetup(a, START);
  const { token } = await m.member(1);
  await m.enter(token, "wrong");
  a.clock.now += 5 * MINUTE - 1;
  for (let i = 0; i < 4; i += 1) await m.enter(token, "wrong");
  a.clock.now += 5 * MINUTE - 1;
  assert.equal((await m.enter(token)).data.code, "tooManyAttempts");
  a.clock.now += 1;
  assert.equal((await m.enter(token)).status, 200);
});

test("the time after the body counts, not the time before it", async () => {
  const a = app();
  const m = meetup(a, START - 2 * HOUR + 1);
  const { token } = await m.member(1);
  const code = m.code();
  const body = new ReadableStream(
    {
      pull(controller) {
        a.clock.now = START + 1;
        controller.enqueue(new TextEncoder().encode(JSON.stringify({ code })));
        controller.close();
      },
    },
    { highWaterMark: 0 }
  );
  const request = new Request("http://test/api/days/day/check-in", {
    body,
    duplex: "half",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    method: "POST",
  } as RequestInit);
  const response = await handle(request, a.db, () => a.clock.now);
  assert.equal(((await response.json()) as { code: string }).code, "checkInClosed");
});

test("an arrival is late after 5 minutes, and a missing person is a no-show, once", async () => {
  const a = app();
  const m = meetup(a, START);
  const cookie = await a.operator(PASSWORD);
  const [early, onTime, late, absent] = [
    await m.member(1),
    await m.member(2),
    await m.member(3),
    await m.member(4, "female"),
  ];
  const woman = await m.member(5, "female");
  await m.enter(early.token);
  await m.enter(woman.token);
  assert.equal((await start(a, cookie)).status, 200);
  a.clock.now = START + 5 * MINUTE;
  assert.equal((await m.enter(onTime.token)).data.late, false);
  a.clock.now += 1;
  assert.equal((await m.enter(late.token)).data.late, true);
  assert.deepEqual(penalties(a, late.id), []);
  // 3 men, so 3 rounds. The next request comes days later.
  a.clock.now = START + 3 * DAY;
  for (let i = 0; i < 3; i += 1) await a.call("GET", "/home", null);
  assert.deepEqual(penalties(a, early.id), []);
  assert.deepEqual(penalties(a, onTime.id), []);
  assert.deepEqual(penalties(a, late.id), [{ at: START + 5 * MINUTE + 1, kind: "late" }]);
  assert.deepEqual(penalties(a, absent.id), [{ at: START + 30 * MINUTE, kind: "noShow" }]);
});

test("without a start nobody gets a penalty, but an evening has no exception", async () => {
  const a = app();
  const [rounds, evening] = [meetup(a, START), meetup(a, START, "m07", "evening")];
  const [one, two] = [await rounds.member(1), await evening.member(2)];
  evening.book("npc-male-0");
  a.clock.now = START + 150 * MINUTE - 1;
  await a.call("GET", "/home", null);
  assert.deepEqual(penalties(a, two.id), []);
  a.clock.now += 1;
  await a.call("GET", "/home", null);
  assert.deepEqual(penalties(a, one.id), []);
  assert.deepEqual(penalties(a, two.id), [{ at: START + 150 * MINUTE, kind: "noShow" }]);
  assert.deepEqual(penalties(a, "npc-male-0"), []);
  assert.equal((await a.me(one.token)).restriction.active, false);
});

test("nobody can cancel after check-in", async () => {
  const a = app();
  const m = meetup(a, START + 10 * MINUTE);
  const { token } = await m.member(1);
  const order = async () =>
    (await a.call<OrderView[]>("GET", "/orders", token)).data.find((o) => o.scheduleId === "day");
  const before = await order();
  assert.ok(before?.cancel && before.cancelWarning);
  await m.enter(token);
  const after = await order();
  assert.deepEqual([after?.cancel, after?.cancelWarning], [null, null]);
  const refused = await a.call<{ code: string }>("POST", `/orders/${before.id}/cancel`, token, {
    cash: 0,
    credit: 0,
  });
  assert.deepEqual([refused.status, refused.data.code], [409, "checkedIn"]);
});

test("the end of a started meetup is calculated from the start", async () => {
  const a = app();
  const m = meetup(a, START);
  const cookie = await a.operator(PASSWORD);
  const [man, woman] = [await m.member(1), await m.member(2, "female")];
  await m.enter(man.token);
  await m.enter(woman.token);
  assert.equal((await sessionOf(a, man.token))?.endsAt, START + 2 * HOUR);
  await start(a, cookie);
  assert.equal((await sessionOf(a, man.token))?.endsAt, START + 10 * MINUTE);
  a.clock.now = START + 10 * MINUTE;
  assert.equal((await m.day(man.token)).phase, "ended");
});

test("a meetup with rounds has no picks, also when both people picked before", async () => {
  const a = app();
  const m = meetup(a, START);
  const cookie = await a.operator(PASSWORD);
  const [man, woman] = [await m.member(1), await m.member(2, "female")];
  await m.enter(man.token);
  await m.enter(woman.token);
  await start(a, cookie);
  const pick = a.db.prepare("INSERT INTO picks VALUES ('day', ?, ?)");
  pick.run(man.id, woman.id);
  pick.run(woman.id, man.id);
  a.db.prepare("INSERT INTO pick_submissions VALUES ('day', ?)").run(man.id);
  a.clock.now = START + HOUR;
  const session = await sessionOf(a, man.token);
  assert.deepEqual(
    [session?.people, session?.submitted, session?.result, session?.phase],
    [[], false, "later", "open"]
  );
  const told = (await a.me(man.token)).notifications.length;
  for (const ids of [[], [man.id]]) {
    const refused = await a.call<{ code: string }>("POST", "/matches/day/picks", woman.token, {
      ids,
    });
    assert.deepEqual([refused.status, refused.data.code], [409, "noPicks"]);
  }
  assert.equal((await a.me(man.token)).notifications.length, told);
  assert.equal(
    a.db.prepare("SELECT count(*) AS n FROM pick_submissions WHERE schedule_id = 'day'").get()?.n,
    1
  );
});

test("a meetup with rounds that nobody started has no result", async () => {
  const a = app();
  const { token } = await meetup(a, START).member(1);
  a.clock.now = START + 2 * HOUR - 1;
  assert.equal((await sessionOf(a, token))?.result, "later");
  a.clock.now += 1;
  assert.equal((await sessionOf(a, token))?.result, "none");
});

test("an evening keeps its picks, also without a check-in", async () => {
  const a = app();
  const evening = meetup(a, START, "m07", "evening");
  const [man, woman] = [await evening.member(1), await evening.member(2, "female")];
  const pick = (token: string, id: string) =>
    a.call<MatchSession & { code: string }>("POST", "/matches/evening/picks", token, { ids: [id] });
  a.clock.now = START + 150 * MINUTE - 1;
  assert.equal((await pick(man.token, woman.id)).data.code, "pickClosed");
  a.clock.now += 1;
  assert.equal((await sessionOf(a, man.token, "evening"))?.result, "picks");
  assert.equal((await pick(man.token, woman.id)).status, 200);
  const mutual = await pick(woman.token, man.id);
  assert.equal(mutual.data.people[0]?.contact?.name, "테스트1");
  a.clock.now += DAY;
  assert.equal((await sessionOf(a, man.token, "evening"))?.phase, "closed");
});

test("the ended meetup of a new member is an evening, without a penalty", async () => {
  const a = app();
  const token = await a.join(1);
  const { id } = await a.me(token);
  const session = await sessionOf(a, token, `demo-${id}`);
  assert.deepEqual([session?.result, session?.phase], ["picks", "open"]);
  assert.equal(session?.endsAt, START - HOUR);
  a.clock.now += DAY;
  await a.call("GET", "/home", null);
  assert.deepEqual(penalties(a, id), []);
});

test("the server says when the screen of the day can be opened", async () => {
  const a = app();
  const m = meetup(a, START + DAY);
  const { token } = await m.member(1);
  const open = async () => (await sessionOf(a, token))?.dayOpen;
  a.clock.now = START - 1;
  assert.equal(await open(), false);
  a.clock.now = START;
  assert.equal(await open(), true);
  a.clock.now = START + DAY + 2 * HOUR - 1;
  assert.equal(await open(), true);
  a.clock.now += 1;
  assert.equal(await open(), false);
});

test("only the operator can open the venue screen and start", async () => {
  const a = app();
  const m = meetup(a, START);
  const { token } = await m.member(1);
  assert.equal((await venue(a, "")).status, 401);
  assert.equal((await start(a, "")).status, 401);
  assert.equal((await a.call("POST", "/admin/venues/day/start", token)).status, 401);
  delete process.env.ADMIN_PASSWORD;
  try {
    assert.equal((await venue(a, "")).status, 404);
    assert.equal((await start(a, "")).status, 404);
  } finally {
    process.env.ADMIN_PASSWORD = PASSWORD;
  }
});

test("the start needs the time, a rotation program and one person of each gender", async () => {
  const a = app();
  const m = meetup(a, START + 10 * MINUTE);
  const cookie = await a.operator(PASSWORD);
  const refused = async (id?: string) => {
    const answer = await start(a, cookie, id);
    assert.deepEqual([answer.status, answer.data.code], [409, "cannotStart"]);
  };
  const [man, woman] = [await m.member(1), await m.member(2, "female")];
  await m.enter(man.token);
  await m.enter(woman.token);
  a.clock.now = START + 10 * MINUTE - 1;
  assert.equal((await venue(a, cookie)).data.canStart, false);
  await refused();
  a.clock.now = START + 130 * MINUTE;
  await refused();

  a.clock.now = START + 10 * MINUTE;
  const alone = meetup(a, a.clock.now, "m01", "alone");
  await alone.enter((await alone.member(3)).token);
  await alone.member(4, "female");
  await refused("alone");
  const evening = meetup(a, a.clock.now, "m07", "evening");
  await evening.enter((await evening.member(5)).token);
  await evening.enter((await evening.member(6, "female")).token);
  await refused("evening");
  assert.equal((await start(a, cookie, "nothing")).status, 404);

  assert.equal((await venue(a, cookie)).data.canStart, true);
  const first = await start(a, cookie);
  assert.deepEqual([first.status, first.data.startedAt], [200, a.clock.now]);
  a.clock.now += MINUTE;
  const second = await start(a, cookie);
  assert.deepEqual([second.status, second.data.startedAt], [200, first.data.startedAt]);
});

test("absent people count for the rounds, and a late person joins the next round", async () => {
  const a = app();
  const m = meetup(a, START);
  const cookie = await a.operator(PASSWORD);
  const [man, woman, late] = [
    await m.member(1),
    await m.member(2, "female"),
    await m.member(3, "female"),
  ];
  await m.member(4, "female");
  await m.enter(man.token);
  await m.enter(woman.token);
  const before = (await venue(a, cookie)).data;
  assert.deepEqual(before.present, { female: 1, male: 1 });
  assert.deepEqual(before.paid, { female: 3, male: 1 });
  assert.deepEqual(before.plan, { endsAt: START + 30 * MINUTE, rounds: 3 });
  assert.equal((await start(a, cookie)).data.round?.total, 3);

  const first = (await m.day(man.token)).round;
  assert.deepEqual(first, {
    current: 1,
    nextTable: 2,
    partner: 1,
    remainingMs: 10 * MINUTE,
    table: 1,
    total: 3,
  });
  a.clock.now = START + 4 * MINUTE;
  const arrived = (await m.enter(late.token)).data;
  assert.deepEqual([arrived.number, arrived.phase, arrived.firstRound], [2, "waiting", 2]);
  assert.deepEqual([arrived.round?.remainingMs, arrived.round?.table], [6 * MINUTE, null]);
  a.clock.now = START + 10 * MINUTE;
  assert.deepEqual((await m.day(man.token)).round?.partner, 2);
  const joined = await m.day(late.token);
  assert.deepEqual([joined.phase, joined.round?.partner], ["round", 1]);
  // Nobody has the number 3.
  a.clock.now = START + 20 * MINUTE;
  const rest = (await m.day(man.token)).round;
  assert.deepEqual([rest?.table, rest?.partner, rest?.nextTable], [3, null, null]);
});

test("a person who arrives in the last round has no conversation", async () => {
  const a = app();
  const m = meetup(a, START);
  const cookie = await a.operator(PASSWORD);
  const [man, woman, late] = [
    await m.member(1),
    await m.member(2, "female"),
    await m.member(3, "female"),
  ];
  await m.enter(man.token);
  await m.enter(woman.token);
  await start(a, cookie);
  a.clock.now = START + 11 * MINUTE;
  const view = (await m.enter(late.token)).data;
  assert.deepEqual([view.phase, view.firstRound, view.round?.total], ["waiting", 3, 2]);
  assert.equal(view.round?.nextTable, null);
});

test("the ready sample meetup can be tried at once, with 3 rounds for two testers", async () => {
  const a = app();
  assert.deepEqual(
    listAtRisk(a.db, START).map((s) => s.meetupId),
    ["m17", "m18"]
  );
  const [ready] = listVenues(a.db, START);
  assert.equal(ready?.startsAt, START + 30 * MINUTE);
  const id = ready.scheduleId;
  const cookie = await a.operator(PASSWORD);
  const [man, woman] = [await a.join(1, "male", "1960-05-05"), await a.join(2, "female")];
  for (const token of [man, woman]) assert.equal((await a.buy(token, id)).status, 200);
  const { code } = (await venue(a, cookie, id)).data;
  assert.equal((await a.call("POST", `/days/${id}/check-in`, man, { code })).status, 200);
  a.clock.now = START + 30 * MINUTE;
  const before = (await venue(a, cookie, id)).data;
  assert.deepEqual([before.present, before.canStart], [{ female: 2, male: 3 }, true]);
  const running = (await start(a, cookie, id)).data;
  assert.equal(running.round?.total, 3);
  const day = (await a.call<DayView>("GET", `/days/${id}`, man)).data;
  assert.deepEqual([day.number, day.round?.partner], [1, 1]);
  const late = (
    await a.call<DayView>("POST", `/days/${id}/check-in`, woman, { code: running.code })
  ).data;
  assert.deepEqual([late.number, late.firstRound], [3, 1]);
  const alone = await a.call<DayView>("POST", `/days/${id}/connections`, woman, {
    last: null,
    round: 1,
    target: { number: 3 },
  });
  const profile = alone.data.connection?.profile;
  assert.ok(profile?.introduction && profile.idealType);
  // The rounds end at 60 minutes, and nobody confirms the exit.
  const listed = (now: number) => listVenues(a.db, now).map((v) => v.scheduleId);
  assert.deepEqual(listed(START + 120 * MINUTE - 1), [id]);
  assert.deepEqual(listed(START + 120 * MINUTE), []);
});

test("nobody can buy a seat after the start, also when the request is older", async () => {
  const a = app();
  const cookie = await a.operator(PASSWORD);
  const buyer = await a.join(1);
  a.clock.now = START + 30 * MINUTE;
  await start(a, cookie, "ready");
  // Another process can start the rounds while this request waits for the database.
  a.clock.now -= 1;
  const refused = await a.buy(buyer, "ready");
  assert.deepEqual([refused.status, refused.data.code], [409, "started"]);
});

test("nobody can cancel after the start, also when the request is older", async () => {
  const a = app();
  const cookie = await a.operator(PASSWORD);
  const token = await a.join(1);
  const { id } = (await a.buy(token, "ready")).data;
  a.clock.now = START + 30 * MINUTE;
  await start(a, cookie, "ready");
  a.clock.now -= 1;
  const refused = await a.call<{ code: string }>("POST", `/orders/${id}/cancel`, token, {
    cash: 0,
    credit: 0,
  });
  assert.deepEqual([refused.status, refused.data.code], [409, "started"]);
});

test("the venue screen does not show a code longer than the check-in is open", async () => {
  const a = app();
  meetup(a, START + 10_000);
  const cookie = await a.operator(PASSWORD);
  a.clock.now = START + 2 * HOUR + 3000;
  assert.equal((await venue(a, cookie)).data.codeEndsInMs, 7000);
});

test("the sample people of the ready meetup have a valid profile", () => {
  const { db } = app();
  const people = db
    .prepare(
      `SELECT u.name, p.introduction, p.ideal_type AS idealType FROM orders o JOIN users u ON u.id = o.user_id
      LEFT JOIN profiles p ON p.user_id = u.id WHERE o.schedule_id = 'ready'`
    )
    .all();
  assert.equal(people.length, 4);
  for (const p of people) {
    const profile = { idealType: String(p.idealType), introduction: String(p.introduction) };
    assert.ok(p.introduction && p.idealType);
    assert.equal(profileError(profile, String(p.name)), null);
  }
});

test("no answer contains the secret or a name of the venue's guests", async () => {
  const a = app();
  const m = meetup(a, START);
  const { token } = await m.member(1);
  const cookie = await a.operator(PASSWORD);
  const secret = String(
    a.db.prepare("SELECT check_in_secret AS s FROM schedules WHERE id = 'day'").get()?.s
  );
  const random = a.db
    .prepare("SELECT check_in_secret AS s FROM schedules WHERE id IN ('ready', 'past')")
    .all()
    .map((row) => String(row.s));
  assert.ok(random.every((s) => /^[0-9a-f]{64}$/.test(s)) && random[0] !== random[1]);
  const screen = JSON.stringify((await venue(a, cookie)).data);
  assert.ok(!screen.includes("테스트1") && !screen.includes("샘플"));
  for (const path of ["/days/day", "/matches", "/orders", "/meetups/m01", "/me", "/home"])
    assert.ok(!JSON.stringify((await a.call("GET", path, token)).data).includes(secret), path);
  assert.ok(!screen.includes(secret));
});
