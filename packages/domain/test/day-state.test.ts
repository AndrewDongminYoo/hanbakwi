import assert from "node:assert/strict";
import { test } from "node:test";
import {
  answered,
  closingConnection,
  contactsLeft,
  denied,
  EMPTY_DAY,
  failed,
  paused,
  profileLeft,
  roundLeft,
  type DayAnswer,
  type DayFacts,
  type DayState,
  type Moment,
} from "../src/index.ts";

/** `apps/mobile` has no test runner, so these tests play whole sequences. */
type Facts = DayFacts & { name: string };
const at = (ms: number): Moment => ({ steady: ms, wall: 1_000_000 + ms });
const MINUTE = 60_000;

function answer(sent: number, over: Partial<Facts> = {}, received = sent): DayAnswer<Facts> {
  const data = {
    at: sent,
    connection: { id: "c1" },
    name: "",
    revision: 1,
    round: { remainingMs: 5 * MINUTE },
    ...over,
  };
  return { data, receivedAt: at(received), sentAt: at(sent) };
}
const play = (...answers: DayAnswer<Facts>[]) =>
  answers.reduce<DayState<Facts>>((state, a) => answered(state, a), EMPTY_DAY);
const left = (state: DayState<Facts>, ms: number, active = true) =>
  profileLeft(state, active, at(ms));

test("the profile is visible for 10 seconds after the request was sent", () => {
  const state = play(answer(0, {}, 200));
  assert.equal(left(state, 200), 9800);
  assert.equal(left(state, 9999), 1);
  assert.equal(left(state, 10_000), 0);
  // The phone slept: only the wall clock moved.
  assert.equal(profileLeft(state, true, { steady: 300, wall: 1_010_000 }), 0);
  assert.equal(left(EMPTY_DAY, 0), 0);
});

test("the profile disappears at the end of the round", () => {
  const state = play(answer(0, { round: { remainingMs: 3000 } }));
  assert.deepEqual([left(state, 2999), left(state, 3000)], [1, 0]);
});

test("a slow answer never shows a profile after the round", () => {
  const state = play(answer(0, { round: { remainingMs: 3000 } }, 4000));
  // The screen can still have the time from before the answer.
  assert.deepEqual([left(state, 0), left(state, 4000)], [0, 0]);
});

test("the end of the connection by the other person hides the profile", () => {
  const state = play(answer(0), answer(5000, { connection: null, revision: 2 }));
  assert.equal(left(state, 5000), 0);
});

test("a failed request hides the profile until the next success", () => {
  const shown = play(answer(5000));
  assert.equal(left(failed(shown, at(6000)), 6000), 0);
  assert.ok(left(failed(shown, at(4000)), 6000) > 0, "an older request failed late");
  const twice = failed(failed(shown, at(7000)), at(6000));
  assert.deepEqual(twice.failedAt, at(7000));
  assert.ok(left(answered(twice, answer(8000)), 8000) > 0);
});

test("a late answer to a change does not bring a closed profile back", () => {
  const closed = play(
    answer(100, { revision: 2 }),
    answer(3000, { connection: null, revision: 3 })
  );
  const late = answered(closed, answer(50, { at: 60, revision: 2 }, 3500));
  assert.equal(late, closed);
});

test("a poll that the server answered before a change does not undo it", () => {
  const changed = play(answer(0, { name: "checked in", revision: 2 }));
  const poll = answer(10, { at: 0, name: "check-in form", revision: 1 }, 500);
  assert.equal(answered(changed, poll).answer?.data.name, "checked in");
});

test("two polls in the wrong order do not bring the old round back", () => {
  const second = answer(0, { at: 9000, name: "round 2" }, 9100);
  const first = answer(100, { at: 200, name: "round 1" }, 9200);
  assert.equal(play(second, first).answer?.data.name, "round 2");
  assert.equal(play(first, second).answer?.data.name, "round 2");
});

test("a closing connection is hidden before the server answers", () => {
  const closing = closingConnection(play(answer(0)), "c1");
  assert.equal(left(closing, 1), 0);
  const polled = answered(closing, answer(5000));
  assert.equal(left(polled, 5000), 0);
  assert.ok(
    left(answered(polled, answer(6000, { connection: { id: "c2" }, revision: 2 })), 6000) > 0
  );
  assert.equal(answered(polled, answer(6000, { connection: null, revision: 2 })).closing, null);
});

test("after the access is gone, an answer to an older request shows nothing", () => {
  const gone = denied(play(answer(0)), at(5000));
  assert.equal(gone.answer, null);
  const late = answered(gone, answer(4000, { revision: 9 }, 6000));
  assert.equal(late.answer, null);
  assert.ok(left(answered(late, answer(7000)), 7000) > 0);
  // The refusals can arrive in the wrong order too.
  const twice = denied(gone, at(1000));
  assert.equal(answered(twice, answer(4000, {}, 6000)).answer, null);
});

test("after a pause only an answer to a new request shows the profile", () => {
  const state = play(answer(0));
  assert.equal(left(state, 100, false), 0);
  const back = paused(paused(state, at(100)), at(2000));
  assert.equal(left(back, 2000), 0);
  assert.equal(left(answered(back, answer(1000, {}, 2100)), 2100), 0);
  assert.ok(left(answered(back, answer(2050)), 2100) > 0);
  // The app asks directly when it comes back, so both times can be the same.
  assert.ok(left(answered(back, answer(2000)), 2100) > 0);
});

const HOUR = 60 * MINUTE;
/** The clock of the server differs from the one of the phone, and 1 hour is left. */
const results = (sent: number, received = sent) => {
  const data = { at: 5_000_000, connection: null, results: { contactsUntil: 5_000_000 + HOUR } };
  const { receivedAt, sentAt } = answer(sent, {}, received);
  return { data: { ...data, revision: 1, round: null }, receivedAt, sentAt };
};

test("the contacts disappear on time when no other answer arrives", () => {
  const shown = results(0);
  assert.equal(contactsLeft(shown, at(0)), HOUR);
  assert.equal(contactsLeft(shown, at(HOUR - 1)), 1);
  assert.equal(contactsLeft(shown, at(HOUR)), 0);
  assert.equal(contactsLeft(shown, at(2 * HOUR)), 0);
  assert.equal(contactsLeft({ ...shown, data: { ...shown.data, results: null } }, at(0)), 0);
});

test("a slow answer does not show the contacts longer", () => {
  const slow = results(0, 8000);
  // The screen can still have the time from before the answer.
  assert.equal(contactsLeft(slow, at(0)), HOUR - 8000);
  assert.equal(contactsLeft(slow, at(HOUR)), 0);
});

test("the contacts are gone after a sleep that stopped the steady clock", () => {
  const shown = results(0);
  assert.equal(contactsLeft(shown, { steady: 100, wall: 1_000_000 + HOUR }), 0);
  assert.equal(contactsLeft(shown, { steady: 100, wall: 1_000_000 + HOUR - 1 }), 1);
});

test("the countdown of a round never goes below 0", () => {
  const shown = answer(0, { round: { remainingMs: 3000 } });
  assert.deepEqual([roundLeft(shown, at(2999)), roundLeft(shown, at(9000))], [1, 0]);
  assert.equal(roundLeft(answer(0, { round: null }), at(0)), 0);
});

test("a clock that went back before the answer does not end the round", () => {
  const shown = answer(1000, { round: { remainingMs: 10 * MINUTE } }, 1200);
  // The screen still has the time from before the change, when the clock was 20 minutes fast.
  const old = { steady: 0, wall: 1_000_000 + 20 * MINUTE };
  assert.equal(roundLeft(shown, old), 10 * MINUTE - 200);
  // A later time on the fast clock still counts, because it can come from a sleep.
  assert.equal(roundLeft(shown, { ...old, steady: 1200 }), 0);
});
