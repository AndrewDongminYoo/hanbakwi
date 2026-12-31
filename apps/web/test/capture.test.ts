import assert from "node:assert/strict";
import { test } from "node:test";
import { CHECK_IN_OPENS_MS, meetupEnd } from "@hanbakwi/domain";
import { loadDay } from "../src/server/check-in.ts";
import { app, START } from "./app.ts";
import { meetup, MINUTE, PASSWORD, start, type App } from "./meetup.ts";

const HOUR = 60 * MINUTE;
const blockIn = async (a: App, token: string) => (await a.me(token)).captureBlockInMs;
const endOf = (a: App, id = "day") => meetupEnd(loadDay(a.db, id));

test("the app blocks captures from the check-in until the end", async () => {
  const a = app();
  const startsAt = START + 2 * HOUR;
  const m = meetup(a, startsAt);
  assert.equal(await blockIn(a, await a.join(9)), null);
  const { token } = await m.member(1);
  assert.equal(await blockIn(a, token), 2 * HOUR - CHECK_IN_OPENS_MS);
  a.clock.now = startsAt - CHECK_IN_OPENS_MS - 1;
  assert.equal(await blockIn(a, token), 1);
  a.clock.now += 1;
  assert.equal(await blockIn(a, token), 0);
  assert.equal((await m.enter(token)).status, 200);
  assert.equal(await blockIn(a, token), 0);
  a.clock.now = endOf(a) - 1;
  assert.equal(await blockIn(a, token), 0);
  a.clock.now += 1;
  assert.equal(await blockIn(a, token), null);
});

test("a late start of the operator moves the end of the block", async () => {
  const a = app();
  const m = meetup(a, START);
  const man = await m.member(1);
  const woman = await m.member(2, "female");
  await m.enter(man.token);
  await m.enter(woman.token);
  const planned = endOf(a);
  a.clock.now = planned - MINUTE;
  assert.equal((await start(a, await a.operator(PASSWORD))).status, 200);
  const moved = endOf(a);
  assert.ok(moved > planned);
  a.clock.now = planned;
  assert.equal(await blockIn(a, man.token), 0);
  a.clock.now = moved;
  assert.equal(await blockIn(a, man.token), null);
});

test("only a confirmed and paid meetup blocks captures", async () => {
  const a = app();
  const m = meetup(a, START);
  const { token } = await m.member(1);
  assert.equal(await blockIn(a, token), 0);
  a.db.prepare("UPDATE orders SET status = 'cancelled' WHERE schedule_id = 'day'").run();
  assert.equal(await blockIn(a, token), null);
  const later = meetup(a, START + 72 * HOUR, "m01", "open");
  a.db.prepare("UPDATE schedules SET state = 'open' WHERE id = 'open'").run();
  const other = await later.member(2);
  assert.equal(await blockIn(a, other.token), null);
});

test("the next of two meetups counts", async () => {
  const a = app();
  const first = meetup(a, START + HOUR);
  const second = meetup(a, START + 9 * HOUR, "m01", "second");
  const { id, token } = await first.member(1);
  second.book(id);
  assert.equal(await blockIn(a, token), HOUR - CHECK_IN_OPENS_MS);
  a.clock.now = endOf(a);
  assert.equal(await blockIn(a, token), START + 9 * HOUR - CHECK_IN_OPENS_MS - a.clock.now);
});

test("a meetup without rounds blocks captures too", async () => {
  const a = app();
  const m = meetup(a, START, "m07", "evening");
  const { token } = await m.member(1);
  assert.equal(await blockIn(a, token), 0);
  a.clock.now = endOf(a, "evening");
  assert.equal(await blockIn(a, token), null);
});
