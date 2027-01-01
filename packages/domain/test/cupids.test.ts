import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CUPID_ANSWER_MS,
  CUPID_CONTACT_MS,
  CUPID_PRICE,
  CUPID_SEND_MS,
  cupidLeft,
  cupidPayment,
  cupidsAnswered,
  cupidsDenied,
  newerCupids,
  nextCupidEnd,
  NO_CUPIDS,
  openCupids,
  receivedState,
  sentState,
  type CupidAnswer,
  type Moment,
  type ReceivedCupid,
  type SentCupid,
} from "../src/index.ts";

const at = (ms: number): Moment => ({ steady: ms, wall: 1_000_000 + ms });
/** `time` is the one of the server. `state` makes the answers of a test different from each other. */
function answer(
  time: number,
  sent: number,
  received = sent,
  state: SentCupid["state"] = "waiting"
): CupidAnswer {
  const person = { birthBand: "", jobChecked: false, jobGroup: "", metAt: 0, number: 1, title: "" };
  const cupid = { contact: null, id: "k", leftMs: 5000, person, price: CUPID_PRICE, until: 0 };
  return {
    data: { at: time, received: [], sent: [{ ...cupid, state }] },
    receivedAt: at(received),
    sentAt: at(sent),
  };
}

test("the price and the time limits are the decided ones", () => {
  const day = 86_400_000;
  assert.deepEqual(
    [CUPID_PRICE, CUPID_ANSWER_MS / day, CUPID_CONTACT_MS / day, CUPID_SEND_MS / day],
    [30_000, 7, 7, 30]
  );
});

test("the credit pays first and the rest is cash", () => {
  const seen = [0, 10_000, 30_000, 50_000].map((credit) => {
    const { cash, couponDiscount, creditUsed, price } = cupidPayment(credit, true);
    assert.deepEqual([couponDiscount, price], [0, 30_000]);
    return [creditUsed, cash];
  });
  assert.deepEqual(seen, [
    [0, 30_000],
    [10_000, 20_000],
    [30_000, 0],
    [30_000, 0],
  ]);
  const unused = cupidPayment(50_000, false);
  assert.deepEqual([unused.creditUsed, unused.cash], [0, 30_000]);
});

test("a Cupid is over exactly 7 days after the send, except after an accept", () => {
  const [last, over] = [1000 + CUPID_ANSWER_MS - 1, 1000 + CUPID_ANSWER_MS];
  const open = { acceptedAt: null, declinedAt: null, returnedAt: null, sentAt: 1000 };
  const accepted = { ...open, acceptedAt: 2000 };
  assert.deepEqual([sentState(open, last), sentState(open, over)], ["waiting", "returned"]);
  assert.deepEqual(
    [sentState(accepted, last), sentState(accepted, over)],
    ["accepted", "accepted"]
  );
  assert.deepEqual([receivedState(open, last), receivedState(open, over)], ["open", "over"]);
  const declined = { ...open, declinedAt: 1500 };
  assert.deepEqual(
    [receivedState(declined, last), receivedState(declined, over)],
    ["declined", "over"]
  );
  for (const c of [accepted, { ...accepted, declinedAt: 1500 }])
    assert.deepEqual([receivedState(c, last), receivedState(c, over)], ["accepted", "accepted"]);
  // The amount was returned already.
  for (const c of [open, declined]) {
    const returned = { ...c, returnedAt: over };
    assert.deepEqual(
      [sentState(returned, last), receivedState(returned, last)],
      ["returned", "over"]
    );
  }
});

test("an answer that the server gave earlier does not replace the shown one", () => {
  const shown = answer(100, 0, 60);
  assert.equal(newerCupids(null, shown), shown);
  assert.equal(newerCupids(shown, answer(99, 50)), shown);
  const next = answer(101, 50);
  assert.equal(newerCupids(shown, next), next);
});

test("the time that is left counts from the send of the request", () => {
  const slow = answer(100, 0, 3000);
  // The screen can still have the time from before the answer.
  assert.deepEqual([cupidLeft(slow, 5000, at(0)), cupidLeft(slow, 5000, at(3000))], [2000, 2000]);
  // No other answer arrives.
  assert.deepEqual(
    [4999, 5000, 9000].map((ms) => cupidLeft(slow, 5000, at(ms))),
    [1, 0, 0]
  );
  // The phone slept: only the wall clock moved.
  const shown = answer(100, 0);
  assert.equal(cupidLeft(shown, 5000, { steady: 10, wall: 1_005_000 }), 0);
  assert.equal(cupidLeft(shown, 0, at(0)), 0);
});

test("the open ones leave the list at their own deadline without a new answer", () => {
  const { data, ...times } = answer(100, 0);
  const received = (
    [
      ["late", 9000, "open"],
      ["declined", 1000, "declined"],
      ["first", 3000, "open"],
      ["over", 0, "open"],
      ["contact", 500, "accepted"],
    ] as const
  ).map(([id, leftMs, state]) => ({
    contact: null,
    id,
    leftMs,
    person: { birthBand: "", jobChecked: false, jobGroup: "", metAt: 0, number: 1, title: "" },
    price: CUPID_PRICE,
    profile: null,
    state,
    until: 0,
  }));
  const shown = { ...times, data: { ...data, received } };
  const open = (ms: number) => openCupids(shown, at(ms)).map((c) => c.id);
  assert.deepEqual(
    [open(0), open(2999)],
    [
      ["first", "late"],
      ["first", "late"],
    ]
  );
  assert.deepEqual([open(3000), open(9000)], [["late"], []]);
  // The sent one of `answer` ends after 5 seconds.
  assert.deepEqual(
    [0, 500, 1000, 3000, 5000, 9000].map((ms) => nextCupidEnd(shown, at(ms))),
    [500, 500, 2000, 2000, 4000, Number.POSITIVE_INFINITY]
  );
});

test("a load that was sent before a change was answered does not undo it", () => {
  const start = cupidsAnswered(NO_CUPIDS, answer(50, 0), "load");
  const accept = answer(100, 20, 30, "accepted");
  const changed = cupidsAnswered(start, accept, "change");
  assert.equal(changed.answer, accept);
  // The server handled both in the same millisecond, and the answers arrive in both orders.
  const old = answer(100, 10, 40);
  assert.equal(cupidsAnswered(changed, old, "load").answer, accept);
  const first = cupidsAnswered(start, old, "load");
  assert.equal(cupidsAnswered(first, accept, "change").answer, accept);
  // The next load counts.
  const next = answer(100, 31);
  assert.equal(cupidsAnswered(changed, next, "load").answer, next);
});

test("an answered one stops counting for every reader of the list, also when the next load fails", () => {
  const load = answer(100, 0);
  const cupid = { ...load.data.sent[0], profile: null } as unknown as ReceivedCupid;
  const withState = (from: CupidAnswer, state: ReceivedCupid["state"]): CupidAnswer => ({
    ...from,
    data: { ...from.data, received: [{ ...cupid, state }] },
  });
  const before = cupidsAnswered(NO_CUPIDS, withState(load, "open"), "load");
  assert.ok(before.answer);
  assert.equal(openCupids(before.answer, at(20)).length, 1);
  for (const state of ["accepted", "declined"] as const) {
    const after = cupidsAnswered(before, withState(answer(110, 10), state), "change");
    assert.ok(after.answer);
    assert.equal(openCupids(after.answer, at(20)).length, 0);
    // A load of another screen that was already on its way does not bring it back.
    assert.equal(
      cupidsAnswered(after, withState(answer(110, 5, 15), "open"), "load").answer,
      after.answer
    );
  }
});

test("after the session is over, an answer to an older request shows nothing", () => {
  // The refusal of a request from before 20 arrives at 20.
  const gone = cupidsDenied(cupidsAnswered(NO_CUPIDS, answer(50, 0), "load"), at(20));
  assert.equal(gone.answer, null);
  // The server handled the others before the end of the session, also one that was sent last.
  for (const sent of [10, 19, 20])
    assert.equal(cupidsAnswered(gone, answer(100, sent, 500), "load").answer, null);
  const next = answer(200, 600);
  assert.equal(cupidsAnswered(gone, next, "load").answer, next);
});
