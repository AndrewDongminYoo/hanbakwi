import assert from "node:assert/strict";
import {
  CONSENTS,
  kstDayNumber,
  kstTime,
  parseDayKey,
  type Me,
  type MeetupDetail,
  type OrderView,
  type Payment,
  type ScheduleView,
} from "@hanbakwi/domain";
import { openDb } from "../src/server/db.ts";
import type { PushMessage, PushResult } from "../src/server/push.ts";
import { handle } from "../src/server/router.ts";

export const START = kstTime(parseDayKey("2027-03-10") ?? 0, 12);
export const consents = CONSENTS.map((c) => c.id);

export function app() {
  const db = openDb(":memory:", START);
  const clock = { now: START };
  const push = {
    answer: (_: PushMessage): PushResult => "accepted",
    sent: [] as PushMessage[],
  };
  async function call<T>(
    method: string,
    path: string,
    token: string | null,
    body?: unknown,
    extra: Record<string, string> = {}
  ): Promise<{ data: T; headers: Headers; status: number }> {
    const headers: Record<string, string> = { "x-client": "native", ...extra };
    if (token) headers.authorization = `Bearer ${token}`;
    if (method === "POST") headers["content-type"] = "application/json";
    const request = new Request(`http://test/api${path}`, {
      body: method === "POST" ? JSON.stringify(body ?? {}) : undefined,
      headers,
      method,
    });
    const response = await handle(
      request,
      db,
      () => clock.now,
      async (messages) => {
        push.sent.push(...messages);
        return messages.map((m) => push.answer(m));
      }
    );
    return {
      data: (await response.json()) as T,
      headers: response.headers,
      status: response.status,
    };
  }
  /** A new member has the check of the marital status, because most meetups need it. */
  async function join(
    n: number,
    gender: "female" | "male" = "male",
    birthDate = "1993-05-05",
    { checked = true } = {}
  ) {
    const phone = `0101234${String(n).padStart(4, "0")}`;
    const code = (await call<{ demoCode: string }>("POST", "/auth/request", null, { phone })).data
      .demoCode;
    const identity = { birthDate, gender, jobGroup: "개발·데이터", name: `테스트${n}` };
    const login = await call<{ token: string }>("POST", "/auth/verify", null, {
      code,
      identity,
      phone,
    });
    assert.equal(login.status, 200, JSON.stringify(login.data));
    if (checked)
      db.prepare("UPDATE users SET marital_checked_at = ? WHERE phone = ?").run(START, phone);
    return login.data.token;
  }
  async function schedules(meetup: string, token: string | null) {
    return (await call<MeetupDetail>("GET", `/meetups/${meetup}`, token)).data.schedules;
  }
  async function onDay(token: string | null, days: number, meetup = "m01"): Promise<ScheduleView> {
    const found = (await schedules(meetup, token)).find(
      (s) => kstDayNumber(s.startsAt) - kstDayNumber(START) === days
    );
    assert.ok(found, `no schedule at D-${days}`);
    return found;
  }
  async function buy(
    token: string,
    scheduleId: string,
    over: { couponId?: string; useCredit?: boolean } = {}
  ) {
    const input = {
      couponId: over.couponId ?? null,
      scheduleId,
      useCredit: over.useCredit ?? false,
    };
    const quote = await call<Payment>("POST", "/quote", token, input);
    return call<OrderView & { code: string }>("POST", "/orders", token, {
      ...input,
      consents,
      expectedCash: quote.data.cash,
    });
  }
  /** Signs in as the operator and returns the cookie. */
  async function operator(password: string): Promise<string> {
    const login = await call("POST", "/admin/login", null, { password });
    assert.equal(login.status, 200);
    return login.headers.get("set-cookie")?.split(";")[0] ?? "";
  }
  const me = async (token: string) => (await call<Me>("GET", "/me", token)).data;
  return { buy, call, clock, db, join, me, onDay, operator, push, schedules };
}
