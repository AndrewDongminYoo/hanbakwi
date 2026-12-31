import { elapsed, type Moment } from "./time.ts";

/** A phone shows a profile for at most this time after the last request that succeeded was sent. */
export const PROFILE_FRESH_MS = 10_000;

/** The parts of a day view that decide which answer counts. */
export interface DayFacts {
  /** The time of the server for this answer. */
  at: number;
  connection: { id: string } | null;
  /** Grows with every change of the meetup day, but not with the time. */
  revision: number;
  round: { remainingMs: number } | null;
}

export interface DayAnswer<T extends DayFacts> {
  data: T;
  receivedAt: Moment;
  sentAt: Moment;
}

export interface DayState<T extends DayFacts> {
  answer: DayAnswer<T> | null;
  /** When the request was sent that lost the access, for example because the member signed out. */
  deniedAt: Moment | null;
  /** The connection that the member just ended here. Its profile is hidden before the server answers. */
  closing: string | null;
  /** When the newest failed request was sent. */
  failedAt: Moment | null;
  /** When the app was last inactive. */
  pausedAt: Moment | null;
}

export const EMPTY_DAY = {
  answer: null,
  closing: null,
  deniedAt: null,
  failedAt: null,
  pausedAt: null,
};

export const later = (a: Moment, b: Moment) => a.steady > b.steady;

/**
 * Takes an answer only when the server gave it after the shown one. The order
 * of the requests says nothing, because the server can handle them in another order.
 */
export function answered<T extends DayFacts>(
  state: DayState<T>,
  answer: DayAnswer<T>
): DayState<T> {
  if (state.deniedAt && later(state.deniedAt, answer.sentAt)) return state;
  const shown = state.answer?.data;
  const { at, connection, revision } = answer.data;
  if (shown && (revision < shown.revision || (revision === shown.revision && at < shown.at)))
    return state;
  return {
    ...state,
    answer,
    closing: connection?.id === state.closing ? state.closing : null,
    failedAt: state.failedAt && later(state.failedAt, answer.sentAt) ? state.failedAt : null,
  };
}

export function failed<T extends DayFacts>(state: DayState<T>, sentAt: Moment): DayState<T> {
  if (state.failedAt && later(state.failedAt, sentAt)) return state;
  return { ...state, failedAt: sentAt };
}

/** Forgets the shown answer, and ignores every answer to a request that was sent before. */
export const denied = <T extends DayFacts>(state: DayState<T>, sentAt: Moment): DayState<T> => ({
  ...state,
  answer: null,
  closing: null,
  deniedAt: state.deniedAt && later(state.deniedAt, sentAt) ? state.deniedAt : sentAt,
});

export const closingConnection = <T extends DayFacts>(
  state: DayState<T>,
  id: string
): DayState<T> => ({ ...state, closing: id });

/** Called when the app stops being active, and again when it becomes active. */
export const paused = <T extends DayFacts>(state: DayState<T>, at: Moment): DayState<T> => ({
  ...state,
  pausedAt: at,
});

/** The time since the request of an answer was sent. */
export function sinceSent(answer: { receivedAt: Moment; sentAt: Moment }, now: Moment): number {
  const { receivedAt, sentAt } = answer;
  const received = elapsed(sentAt, receivedAt);
  // The time of the screen can be older than the answer. Its wall clock then says
  // nothing, because somebody can have changed the clock since.
  return later(receivedAt, now) ? received : Math.max(received, elapsed(sentAt, now));
}

/** Milliseconds until the round is over. 0 without a round. */
export function roundLeft(answer: DayAnswer<DayFacts>, now: Moment): number {
  const { round } = answer.data;
  return round ? Math.max(0, round.remainingMs - sinceSent(answer, now)) : 0;
}

/**
 * Milliseconds until the contacts of the mutual choices must disappear, also
 * without a network. 0 hides them.
 */
export function contactsLeft(
  answer: DayAnswer<DayFacts & { results: { contactsUntil: number } | null }>,
  now: Moment
): number {
  const { at, results } = answer.data;
  return results ? Math.max(0, results.contactsUntil - at - sinceSent(answer, now)) : 0;
}

/** Milliseconds until the profile of the partner must disappear. 0 hides it. */
export function profileLeft<T extends DayFacts>(
  state: DayState<T>,
  active: boolean,
  now: Moment
): number {
  const { answer, closing, failedAt, pausedAt } = state;
  if (!active || !answer?.data.connection || !answer.data.round) return 0;
  if (answer.data.connection.id === closing) return 0;
  if (failedAt && later(failedAt, answer.sentAt)) return 0;
  if (pausedAt && later(pausedAt, answer.sentAt)) return 0;
  const limit = Math.min(answer.data.round.remainingMs, PROFILE_FRESH_MS);
  return Math.max(0, limit - sinceSent(answer, now));
}
