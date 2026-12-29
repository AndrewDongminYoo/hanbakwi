import type { DayView, Gender, VenueView } from "@hanbakwi/domain";
import { checkInCode } from "../src/server/check-in.ts";
import type { app } from "./app.ts";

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
