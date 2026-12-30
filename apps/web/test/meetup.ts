import assert from "node:assert/strict";
import type { AnswerInput, DayView, Gender, VenueView } from "@hanbakwi/domain";
import { checkInCode } from "../src/server/check-in.ts";
import { app, START } from "./app.ts";

export const MINUTE = 60_000;
export const PASSWORD = "operator-password-1";
process.env.ADMIN_PASSWORD = PASSWORD;

export type App = ReturnType<typeof app>;
export type Answer = DayView & { code: string };

/** A confirmed schedule that starts at `startsAt`, with the given people. */
export function meetup(a: App, startsAt: number, meetupId = "m01", id = "day") {
  a.db
    .prepare(
      `INSERT INTO schedules (id, meetup_id, starts_at, state, venue, list_male, list_female, cap_male, cap_female, check_in_secret)
      VALUES (?, ?, ?, 'confirmed', '테스트 장소', 0, 0, 12, 12, ?)`
    )
    // A fixed secret, because two random codes can be equal by chance.
    .run(id, meetupId, startsAt, `test-secret-of-the-schedule-${id}`);
  const code = (now = a.clock.now) => {
    const row = a.db.prepare("SELECT check_in_secret AS s FROM schedules WHERE id = ?").get(id);
    return checkInCode(String(row?.s), now);
  };
  const book = (userId: string) =>
    a.db
      .prepare(
        `INSERT INTO orders (id, user_id, schedule_id, price, coupon_discount, credit_used, cash, created_at)
        VALUES (?, ?, ?, 0, 0, 0, 0, 0)`
      )
      .run(`${id}-${userId}`, userId, id);
  async function member(n: number, gender: Gender = "male") {
    const token = await a.join(n, gender);
    const userId = (await a.me(token)).id;
    book(userId);
    return { id: userId, token };
  }
  const enter = (token: string, value = code()) =>
    a.call<Answer>("POST", `/days/${id}/check-in`, token, { code: value });
  const day = async (token: string) => (await a.call<DayView>("GET", `/days/${id}`, token)).data;
  return { book, code, day, enter, id, member };
}

export const start = (a: App, cookie: string, id = "day") =>
  a.call<VenueView & { code: string }>("POST", `/admin/venues/${id}/start`, null, {}, { cookie });
export const venue = (a: App, cookie: string, id = "day") =>
  a.call<VenueView>("GET", `/admin/venues/${id}`, null, undefined, { cookie });

export const ROUND = 10 * MINUTE;
export type Person = { id: string; token: string };
export type Target = { card: string } | { number: number };

/** A running meetup with men and women who are all checked in, in the order of their numbers. */
export async function running(men = 3, women = 3) {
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
export const code = (r: { data: { code: string }; status: number }) => [r.status, r.data.code];
export const idOf = (day: DayView) => {
  assert.ok(day.connection);
  return day.connection.id;
};

export type Running = Awaited<ReturnType<typeof running>>;

export const NOTE = "비밀 메모예요";
export const YES: AnswerInput = { choice: "yes", impressions: ["humor"], note: NOTE };
export const NEVER: AnswerInput = { choice: "neverMet", impressions: [], note: "" };
/** The end of a meetup with 3 people of each gender. */
export const END = START + 3 * ROUND;

export const answer = (r: Running, p: Person, id: string, body: unknown = YES) =>
  r.a.call<Answer>("POST", `/days/day/connections/${id}/answer`, p.token, body);

/** A meetup in which the first man and the first woman ended their conversation. */
export async function talked() {
  const r = await running();
  const id = idOf((await r.connect(r.man(1), { number: 1 })).data);
  await r.act(r.man(1), id, "end");
  return { id, man: r.man(1), r, woman: r.woman(1) };
}

/** One man alone in the sample meetup, during the first round. */
export async function ready() {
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

/** Two runs of the same story have different random IDs. */
export const anonymous = (value: unknown) =>
  JSON.stringify(value).replace(/[0-9a-f]{32}|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, "id");
