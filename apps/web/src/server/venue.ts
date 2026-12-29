import {
  ApiError,
  CHECK_IN_OPENS_MS,
  checkInOpen,
  CODE_MS,
  GENDERS,
  hasRounds,
  meetupEnd,
  ROUND_MS,
  roundAt,
  type Gender,
  type PerGender,
  type VenueItem,
  type VenueView,
} from "@hanbakwi/domain";
import { addCheckIn, checkInCode, DAY_SQL, loadDay, raiseRevision, type Day } from "./check-in.ts";
import { transaction, type Db } from "./db.ts";
import { all, run } from "./service.ts";

/** Confirmed meetups from the opening of the check-in until their end. */
export function listVenues(db: Db, now: number): VenueItem[] {
  return all<Day>(
    db,
    `${DAY_SQL} WHERE s.state = 'confirmed' AND s.arrivals_settled = 0 AND s.starts_at <= ? ORDER BY s.starts_at, s.id`,
    now + CHECK_IN_OPENS_MS
  )
    .filter((day) => now < meetupEnd(day))
    .map((day) => ({ scheduleId: day.id, startsAt: day.startsAt, title: day.title }));
}

interface Guest {
  checkedIn: number;
  gender: Gender;
  id: string;
  npc: number;
}

const loadGuests = (db: Db, scheduleId: string) =>
  all<Guest>(
    db,
    `SELECT u.id, u.gender, u.npc, c.at IS NOT NULL AS checkedIn FROM orders o JOIN users u ON u.id = o.user_id
    LEFT JOIN check_ins c ON c.schedule_id = o.schedule_id AND c.user_id = o.user_id
    WHERE o.schedule_id = ? AND o.status = 'paid' ORDER BY o.rowid`,
    scheduleId
  );

const count = (guests: readonly Guest[]): PerGender<number> => ({
  female: guests.filter((g) => g.gender === "female").length,
  male: guests.filter((g) => g.gender === "male").length,
});

function loadVenue(db: Db, scheduleId: string): Day {
  const day = loadDay(db, scheduleId);
  if (day.state !== "confirmed")
    throw new ApiError(404, "notFound", "확정된 모임을 찾을 수 없어요.");
  return day;
}

/** Guests can see this screen, so it has no names. */
export function venueView(db: Db, scheduleId: string, now: number): VenueView {
  const day = loadVenue(db, scheduleId);
  const endsAt = meetupEnd(day);
  const guests = loadGuests(db, scheduleId);
  const waiting = hasRounds(day.programId) && day.startedAt === null && now < endsAt;
  // Sample people have no phone. The start checks them in, so they count as present before it.
  const present = count(guests.filter((g) => g.checkedIn || (waiting && g.npc)));
  const paid = count(guests);
  const rounds = Math.max(paid.female, paid.male);
  const running =
    day.startedAt !== null && day.rounds !== null ? roundAt(day.startedAt, day.rounds, now) : null;
  const open = checkInOpen(day.startsAt, endsAt, now);
  const change = CODE_MS - (now % CODE_MS);
  return {
    canStart: waiting && now >= day.startsAt && GENDERS.every((g) => present[g] > 0),
    code: open ? checkInCode(day.secret, now) : null,
    codeEndsInMs: open ? Math.min(change, endsAt - now) : change,
    ended: now >= endsAt,
    endsAt,
    hasRounds: hasRounds(day.programId),
    paid,
    plan: waiting ? { endsAt: now + rounds * ROUND_MS, rounds } : null,
    present,
    round:
      running && day.rounds !== null
        ? { current: running.round, remainingMs: running.endsAt - now, total: day.rounds }
        : null,
    scheduleId,
    startedAt: day.startedAt,
    startsAt: day.startsAt,
    title: day.title,
  };
}

/** A second start changes nothing and returns the first one. */
export function startRounds(db: Db, scheduleId: string, clock: () => number): VenueView {
  return transaction(db, () => {
    const now = clock();
    const day = loadVenue(db, scheduleId);
    if (day.startedAt === null) {
      const { canStart, plan } = venueView(db, scheduleId, now);
      if (!canStart || !plan)
        throw new ApiError(
          409,
          "cannotStart",
          "지금은 시작할 수 없어요. 시작 시각이 지나고 남녀가 한 명 이상씩 체크인해야 해요."
        );
      for (const guest of loadGuests(db, scheduleId))
        if (guest.npc && !guest.checkedIn) addCheckIn(db, day, guest, now);
      run(
        db,
        "UPDATE schedules SET started_at = ?, rounds = ? WHERE id = ?",
        now,
        plan.rounds,
        scheduleId
      );
      raiseRevision(db, scheduleId);
    }
    return venueView(db, scheduleId, now);
  });
}
