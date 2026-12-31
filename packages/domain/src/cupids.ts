import type { Cupids, ReceivedCupid } from "./api.ts";
import { quotePayment, type Payment } from "./booking.ts";
import { later, sinceSent } from "./day-state.ts";
import { DAY, type Moment } from "./time.ts";

/** What one Cupid costs. The other person sees the amount. */
export const CUPID_PRICE = 30_000;
/** How long the other person can answer after the send. */
export const CUPID_ANSWER_MS = 7 * DAY;
/** How long both see the contact of the other after the accept. */
export const CUPID_CONTACT_MS = 7 * DAY;
/** How long after the release a member can send one. */
export const CUPID_SEND_MS = 30 * DAY;

export const cupidPayment = (credit: number, useCredit: boolean): Payment =>
  quotePayment(CUPID_PRICE, null, useCredit ? credit : 0);

export type SentState = "accepted" | "returned" | "waiting";

/**
 * What the sender sees. It takes no decline, so it cannot tell the sender about one.
 * A returned amount always ends the Cupid.
 */
export function sentState(
  c: { acceptedAt: number | null; returnedAt: number | null; sentAt: number },
  now: number
): SentState {
  if (c.acceptedAt !== null) return "accepted";
  return c.returnedAt === null && now < c.sentAt + CUPID_ANSWER_MS ? "waiting" : "returned";
}

export type ReceivedState = "accepted" | "declined" | "open" | "over";

/** What the other person sees. An accept wins, because it can follow a decline. */
export function receivedState(
  c: {
    acceptedAt: number | null;
    declinedAt: number | null;
    returnedAt: number | null;
    sentAt: number;
  },
  now: number
): ReceivedState {
  if (c.acceptedAt !== null) return "accepted";
  if (c.returnedAt !== null || now >= c.sentAt + CUPID_ANSWER_MS) return "over";
  return c.declinedAt === null ? "open" : "declined";
}

export interface CupidAnswer {
  data: Cupids;
  receivedAt: Moment;
  sentAt: Moment;
}

/** Keeps the shown answer when the next one is older. */
export const newerCupids = (shown: CupidAnswer | null, next: CupidAnswer): CupidAnswer =>
  shown && next.data.at < shown.data.at ? shown : next;

/** Milliseconds that are left of an entry in the list, also without a network. 0 hides its content. */
export const cupidLeft = (answer: CupidAnswer, leftMs: number, now: Moment): number =>
  Math.max(0, leftMs - sinceSent(answer, now));

export interface CupidList {
  answer: CupidAnswer | null;
  /** When the newest answer to a change arrived. */
  changedAt: Moment | null;
  /** When the newest refusal because of the session arrived. */
  deniedAt: Moment | null;
}

export const NO_CUPIDS: CupidList = { answer: null, changedAt: null, deniedAt: null };

/**
 * Takes the answer to a load or to a change. A load that was sent before a change was answered
 * does not count, because both can have the same time. The next load shows what it had.
 */
export function cupidsAnswered(
  list: CupidList,
  answer: CupidAnswer,
  kind: "change" | "load"
): CupidList {
  if (list.deniedAt && !later(answer.sentAt, list.deniedAt)) return list;
  if (kind === "load" && list.changedAt && !later(answer.sentAt, list.changedAt)) return list;
  return {
    ...list,
    answer: newerCupids(list.answer, answer),
    changedAt: kind === "change" ? answer.receivedAt : list.changedAt,
  };
}

/**
 * Forgets the shown answer, and ignores every answer to a request that was sent before the refusal
 * arrived. The server can have handled one of them before the end of the session, also when it was
 * sent after the refused one.
 */
export const cupidsDenied = (list: CupidList, receivedAt: Moment): CupidList => ({
  ...list,
  answer: null,
  deniedAt: receivedAt,
});

/** Milliseconds until the next deadline or end of a contact in the list. Infinity without one. */
export function nextCupidEnd(answer: CupidAnswer, now: Moment): number {
  const { received, sent } = answer.data;
  const left = [...received, ...sent].map((c) => cupidLeft(answer, c.leftMs, now));
  return Math.min(...left.filter((ms) => ms > 0));
}

/** The received Cupids that wait for an answer now, with the first deadline first. */
export const openCupids = (answer: CupidAnswer, now: Moment): ReceivedCupid[] =>
  answer.data.received
    .filter((c) => c.state === "open" && cupidLeft(answer, c.leftMs, now) > 0)
    .sort((a, b) => a.leftMs - b.leftMs);
