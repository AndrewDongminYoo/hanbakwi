import { createHmac, timingSafeEqual } from "node:crypto";
import {
  ApiError,
  arrivalPenalty,
  blockText,
  CHECK_IN_OPENS_MS,
  checkInOpen,
  CODE_MS,
  factNames,
  firstRound,
  fitsJobGroup,
  hasRounds,
  meetupEnd,
  missingChecks,
  partnerNumber,
  requiredFor,
  roundAt,
  tableOf,
  type DayRound,
  type DayView,
  type Gender,
  type ProgramId,
  type ScheduleState,
} from "@hanbakwi/domain";
import { answerState } from "./answers.ts";
import type { User } from "./auth.ts";
import { checkedFacts, shownFacts } from "./checks.ts";
import { CONDITION_COLUMNS, toCondition, type ConditionRow } from "./condition.ts";
import { connectionState } from "./connections.ts";
import { returnDueCupids } from "./cupids.ts";
import { joinTransaction, transaction, type Db } from "./db.ts";
import { resultsOf } from "./results.ts";
import { all, one, run } from "./service.ts";

const MAX_FAILURES = 5;
const FAILURE_WINDOW = 5 * 60_000;

/** The facts of one meetup day. `secret` must never leave the server. */
export interface Day extends ConditionRow {
  durationMinutes: number;
  id: string;
  /** When the operator confirmed that everybody left. */
  leftAt: number | null;
  programId: ProgramId;
  revision: number;
  rounds: number | null;
  secret: string;
  startedAt: number | null;
  startsAt: number;
  state: ScheduleState;
  title: string;
  venue: string;
}

export const DAY_SQL = `SELECT s.id, s.starts_at AS startsAt, s.state, s.venue, s.check_in_secret AS secret,
  s.started_at AS startedAt, s.left_at AS leftAt, s.rounds, s.revision, ${CONDITION_COLUMNS}, m.title, m.program_id AS programId, m.duration_minutes AS durationMinutes
  FROM schedules s JOIN meetups m ON m.id = s.meetup_id`;

export function loadDay(db: Db, id: string): Day {
  const day = one<Day>(db, `${DAY_SQL} WHERE s.id = ?`, id);
  if (!day) throw new ApiError(404, "notFound", "모임을 찾을 수 없어요.");
  return day;
}

/** Why this person cannot take part in the date, or null. An order does not change it. */
export function accessProblem(
  db: Db,
  day: Day,
  person: { gender: Gender; id: string }
): ApiError | null {
  const condition = toCondition(day);
  const { jobGroup } = shownFacts(db, person.id);
  if (!fitsJobGroup(condition, { gender: person.gender, jobGroup }))
    return new ApiError(409, "jobGroup", blockText("jobGroup", condition, person.gender));
  const missing = missingChecks(requiredFor(condition, person.gender), checkedFacts(db, person.id));
  return missing.length === 0
    ? null
    : new ApiError(
        409,
        "checkRequired",
        `이 모임은 인증이 필요해요: ${factNames(missing)}. 운영자에게 알려 주세요.`
      );
}

/** From the time when the check-in opens until the end, also for a member who does not check in. */
export function captureBlockIn(db: Db, user: User, now: number): number | null {
  const waits = all<Day>(
    db,
    `${DAY_SQL} WHERE s.state = 'confirmed'
    AND s.id IN (SELECT schedule_id FROM orders WHERE user_id = ? AND status = 'paid')`,
    user.id
  )
    .filter((day) => now < meetupEnd(day))
    .map((day) => Math.max(0, day.startsAt - CHECK_IN_OPENS_MS - now));
  return waits.length ? Math.min(...waits) : null;
}

/** Six digits that change with every step of `CODE_MS`. */
export function checkInCode(secret: string, now: number): string {
  const step = String(Math.floor(now / CODE_MS));
  const value = createHmac("sha256", secret).update(step).digest().readUInt32BE(0);
  return String(value % 1_000_000).padStart(6, "0");
}

/** The code before the current one still works, because a scan and typing take time. */
function codeMatches(secret: string, code: string, now: number): boolean {
  const given = Buffer.from(code);
  return [now, now - CODE_MS].some((at) => {
    const expected = Buffer.from(checkInCode(secret, at));
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

/** Numbers are never reused, because a member cannot cancel after check-in. */
export function addCheckIn(
  db: Db,
  day: Day,
  person: { gender: Gender; id: string },
  now: number
): void {
  run(
    db,
    `INSERT INTO check_ins (schedule_id, user_id, gender, at, number)
    SELECT ?, ?, ?, ?, CASE WHEN ? THEN coalesce(max(number), 0) + 1 END
    FROM check_ins WHERE schedule_id = ? AND gender = ?`,
    day.id,
    person.id,
    person.gender,
    now,
    hasRounds(day.programId) ? 1 : 0,
    day.id,
    person.gender
  );
}

/** The app uses this number to tell which of two answers is newer. */
export function raiseRevision(db: Db, scheduleId: string): void {
  run(db, "UPDATE schedules SET revision = revision + 1 WHERE id = ?", scheduleId);
}

export function requireOrder(db: Db, user: User, scheduleId: string): void {
  const order = one(
    db,
    "SELECT 1 FROM orders WHERE user_id = ? AND schedule_id = ? AND status = 'paid'",
    user.id,
    scheduleId
  );
  if (!order) throw new ApiError(404, "notFound", "신청한 모임을 찾을 수 없어요.");
}

/** The block lasts for the full window after the last wrong code. A refused attempt is not stored. */
function isBlocked(db: Db, scheduleId: string, userId: string, now: number): boolean {
  const failures = all<{ at: number }>(
    db,
    "SELECT at FROM check_in_failures WHERE schedule_id = ? AND user_id = ? ORDER BY at DESC LIMIT ?",
    scheduleId,
    userId,
    MAX_FAILURES
  );
  const [last, first] = [failures[0], failures[MAX_FAILURES - 1]];
  if (!last || !first) return false;
  return now < last.at + FAILURE_WINDOW && last.at < first.at + FAILURE_WINDOW;
}

export function checkIn(
  db: Db,
  user: User,
  scheduleId: string,
  code: string,
  clock: () => number
): DayView {
  // A wrong code is returned and not thrown, because its record must be committed.
  const result = transaction(db, () => {
    const now = clock();
    requireOrder(db, user, scheduleId);
    const day = loadDay(db, scheduleId);
    if (day.state !== "confirmed" || !checkInOpen(day.startsAt, meetupEnd(day), now))
      throw new ApiError(
        409,
        "checkInClosed",
        "지금은 체크인할 수 없어요. 모임 시작 30분 전부터 끝날 때까지 할 수 있어요."
      );
    if (!loadCheckIn(db, scheduleId, user.id)) {
      const problem = accessProblem(db, day, user);
      if (problem) throw problem;
      if (isBlocked(db, scheduleId, user.id, now))
        throw new ApiError(
          429,
          "tooManyAttempts",
          "코드를 여러 번 잘못 입력했어요. 5분 뒤에 다시 시도해 주세요."
        );
      if (!codeMatches(day.secret, code, now)) {
        run(db, "INSERT INTO check_in_failures VALUES (?, ?, ?)", scheduleId, user.id, now);
        return new ApiError(
          400,
          "checkInCode",
          "코드가 맞지 않아요. 지금 화면에 보이는 코드를 입력해 주세요."
        );
      }
      addCheckIn(db, day, user, now);
      raiseRevision(db, scheduleId);
    }
    return dayView(db, user, scheduleId, now);
  });
  if (result instanceof ApiError) throw result;
  return result;
}

export const loadCheckIn = (db: Db, scheduleId: string, userId: string) =>
  one<{ at: number; card: string; number: number | null; revision: number }>(
    db,
    "SELECT at, card, number, revision FROM check_ins WHERE schedule_id = ? AND user_id = ?",
    scheduleId,
    userId
  );

/** The round in which this person takes part now, or null. */
export function currentRound(db: Db, day: Day, userId: string, now: number): number | null {
  if (day.startedAt === null || day.rounds === null) return null;
  const running = roundAt(day.startedAt, day.rounds, now);
  const arrival = loadCheckIn(db, day.id, userId);
  if (!running || !arrival || firstRound(arrival.at, day.startedAt) > running.round) return null;
  return running.round;
}

export function dayView(db: Db, user: User, scheduleId: string, now: number): DayView {
  requireOrder(db, user, scheduleId);
  // For both people the results end a Cupid at the deadline, so the amount must be back by then.
  returnDueCupids(db, now);
  const day = loadDay(db, scheduleId);
  const endsAt = meetupEnd(day);
  const mine = loadCheckIn(db, scheduleId, user.id);
  const rotation = hasRounds(day.programId);
  const { rounds, startedAt } = day;
  const running = startedAt !== null && rounds !== null ? roundAt(startedAt, rounds, now) : null;
  const first = mine && startedAt !== null ? firstRound(mine.at, startedAt) : null;

  let round: DayRound | null = null;
  if (running && rounds !== null && startedAt !== null && first !== null && mine?.number) {
    const own = mine.number;
    const seat = (r: number) =>
      r >= first && r <= rounds ? tableOf(user.gender, own, r, rounds) : null;
    const wanted = partnerNumber(user.gender, own, running.round, rounds);
    const partner = one<{ at: number }>(
      db,
      "SELECT at FROM check_ins WHERE schedule_id = ? AND gender != ? AND number = ?",
      scheduleId,
      user.gender,
      wanted
    );
    const table = seat(running.round);
    const meets =
      table !== null && partner !== undefined && firstRound(partner.at, startedAt) <= running.round;
    round = {
      current: running.round,
      nextTable: seat(running.round + 1),
      partner: meets ? wanted : null,
      remainingMs: running.endsAt - now,
      table,
      total: rounds,
    };
  }

  const phase = (): DayView["phase"] => {
    if (now >= endsAt) return rotation && startedAt === null ? "notStarted" : "ended";
    if (mine) return round?.table ? "round" : "waiting";
    const open = day.state === "confirmed" && checkInOpen(day.startsAt, endsAt, now);
    return open ? "checkIn" : "early";
  };
  const own = currentRound(db, day, user.id, now);
  return {
    ...(own === null
      ? { connect: null, connection: null, ended: null }
      : connectionState(db, user, scheduleId, own)),
    ...answerState(db, user, day, now),
    at: now,
    card: rotation ? (mine?.card ?? null) : null,
    checkedInAt: mine?.at ?? null,
    endsAt,
    firstRound: first,
    gender: user.gender,
    hasRounds: rotation,
    late: mine !== undefined && arrivalPenalty(day.startsAt, mine.at) === "late",
    number: mine?.number ?? null,
    opensAt: day.startsAt - CHECK_IN_OPENS_MS,
    phase: phase(),
    results: resultsOf(db, user, day, now),
    // Both only grow. The own one counts changes that nobody else may notice.
    revision: day.revision + (mine?.revision ?? 0),
    round,
    scheduleId,
    startsAt: day.startsAt,
    title: day.title,
    venue: day.state === "confirmed" ? day.venue : null,
  };
}

/**
 * Writes the late and no-show records of each meetup that has ended, once.
 * The records get the time of the event and not the time of this request.
 */
export function settleArrivals(db: Db, now: number): void {
  const due = () =>
    all<Day>(
      db,
      `${DAY_SQL} WHERE s.state = 'confirmed' AND s.arrivals_settled = 0 AND s.starts_at <= ?`,
      now
    ).filter((day) => meetupEnd(day) <= now);
  if (due().length === 0) return;
  joinTransaction(db, () => {
    for (const day of due()) {
      run(db, "UPDATE schedules SET arrivals_settled = 1 WHERE id = ?", day.id);
      if (hasRounds(day.programId) && day.startedAt === null) continue;
      for (const person of all<{ at: number | null; id: string }>(
        db,
        `SELECT u.id, c.at FROM orders o JOIN users u ON u.id = o.user_id
        LEFT JOIN check_ins c ON c.schedule_id = o.schedule_id AND c.user_id = o.user_id
        WHERE o.schedule_id = ? AND o.status = 'paid' AND u.npc = 0`,
        day.id
      )) {
        const kind = arrivalPenalty(day.startsAt, person.at);
        if (kind)
          run(
            db,
            "INSERT INTO penalties (user_id, kind, at) VALUES (?, ?, ?)",
            person.id,
            kind,
            person.at ?? meetupEnd(day)
          );
      }
    }
  });
}
