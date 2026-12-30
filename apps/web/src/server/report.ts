import { ApiError, impressionReport, type ImpressionReport } from "@hanbakwi/domain";
import type { User } from "./auth.ts";
import { DAY_SQL, loadDay, requireOrder, type Day } from "./check-in.ts";
import type { Db } from "./db.ts";
import { resultsOf } from "./results.ts";
import { all } from "./service.ts";

/**
 * Adds up the results that the member can already see, so it cannot show more than they do.
 * Without a meetup it is about all of them.
 */
export function loadReport(
  db: Db,
  user: User,
  scheduleId: string | null,
  now: number
): ImpressionReport {
  let meetup: ImpressionReport["meetup"] = null;
  let days: Day[];
  if (scheduleId === null) {
    days = all<Day>(
      db,
      `${DAY_SQL} WHERE s.id IN (SELECT schedule_id FROM orders WHERE user_id = ? AND status = 'paid')`,
      user.id
    );
  } else {
    requireOrder(db, user, scheduleId);
    const day = loadDay(db, scheduleId);
    meetup = { startsAt: day.startsAt, title: day.title };
    days = [day];
  }
  const results = days.flatMap((day) => resultsOf(db, user, day, now) ?? []);
  if (scheduleId !== null && results.length === 0)
    throw new ApiError(409, "notReleased", "아직 결과가 공개되지 않았어요.");
  return {
    ...impressionReport(results.flatMap((r) => r.people.map((p) => p.impressions))),
    meetup,
    meetups: results.filter((r) => r.people.length > 0).length,
  };
}
