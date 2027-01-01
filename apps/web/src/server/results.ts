import {
  birthBand,
  CONTACT_MS,
  CUPID_SEND_MS,
  hasRounds,
  IMPRESSIONS,
  meetupEnd,
  relationOf,
  releaseAt,
  type Choice,
  type DayView,
} from "@hanbakwi/domain";
import { PARTNER_SQL } from "./answers.ts";
import type { User } from "./auth.ts";
import { DAY_SQL, loadCheckIn, type Day } from "./check-in.ts";
import { cupidActions } from "./cupids.ts";
import { joinTransaction, type Db } from "./db.ts";
import { all, notify, run } from "./service.ts";

/** The only part of the day view with the choices and impressions of other people. */
export function resultsOf(db: Db, user: User, day: Day, now: number): DayView["results"] {
  if (!hasRounds(day.programId) || day.startedAt === null) return null;
  const release = releaseAt(meetupEnd(day), day.leftAt);
  if (now < release || !loadCheckIn(db, day.id, user.id)) return null;
  const contactsUntil = release + CONTACT_MS;
  const contactsOpen = now < contactsUntil;
  const rows = all<{
    birthYear: number;
    id: string;
    impressions: string | null;
    jobChecked: number;
    jobGroup: string;
    metAt: number;
    mine: Choice | null;
    name: string;
    number: number;
    phone: string;
    round: number;
    theirs: Choice | null;
  }>(
    db,
    `SELECT c.id, c.round, c.at AS metAt, p.number, u.birth_year AS birthYear, u.job_group AS jobGroup,
      u.job_checked_at IS NOT NULL AS jobChecked, u.name, u.phone, mine.choice AS mine, theirs.choice AS theirs, theirs.impressions
    FROM connections c ${PARTNER_SQL} JOIN users u ON u.id = p.user_id
    LEFT JOIN answers mine ON mine.connection_id = c.id AND mine.author_id = ?
    LEFT JOIN answers theirs ON theirs.connection_id = c.id AND theirs.author_id = p.user_id
    WHERE c.schedule_id = ? AND ? IN (c.man_id, c.woman_id) AND c.wrong_at IS NULL ORDER BY c.round`,
    user.id,
    user.id,
    day.id,
    user.id
  );
  const met = rows.flatMap((r) => {
    const relation = relationOf(r.mine, r.theirs);
    return relation === null
      ? []
      : { ...r, contactOpen: relation === "both" && contactsOpen, relation };
  });
  const cupids = cupidActions(db, user, met, cupidsOpen(day, now), now);
  const people = met.map((r) => {
    const given = JSON.parse(r.impressions ?? "[]") as string[];
    return {
      birthBand: birthBand(r.birthYear),
      contact: r.contactOpen ? { name: r.name, phone: r.phone } : null,
      cupid: cupids.get(r.id) ?? null,
      id: r.id,
      impressions: IMPRESSIONS.map((i) => i.id).filter((id) => given.includes(id)),
      jobChecked: r.jobChecked === 1,
      jobGroup: r.jobGroup,
      metAt: r.metAt,
      number: r.number,
      relation: r.relation,
      round: r.round,
    };
  });
  return { contactsOpen, contactsUntil, people };
}

/** Whether the time to send a new Cupid is not over. */
export const cupidsOpen = (day: Day, now: number): boolean =>
  now < releaseAt(meetupEnd(day), day.leftAt) + CUPID_SEND_MS;

/**
 * Tells each member with a conversation once that the results are open. The text
 * is the same for everybody, so that it never tells whether there is a match.
 */
export function announceResults(db: Db, now: number): void {
  const due = () =>
    all<Day>(db, `${DAY_SQL} WHERE s.started_at IS NOT NULL AND s.results_announced = 0`).filter(
      (day) => now >= releaseAt(meetupEnd(day), day.leftAt)
    );
  if (due().length === 0) return;
  joinTransaction(db, () => {
    for (const day of due()) {
      run(db, "UPDATE schedules SET results_announced = 1 WHERE id = ?", day.id);
      for (const person of all<{ id: string }>(
        db,
        `SELECT man_id AS id FROM connections WHERE schedule_id = ? AND wrong_at IS NULL
        UNION SELECT woman_id FROM connections WHERE schedule_id = ? AND wrong_at IS NULL`,
        day.id,
        day.id
      ))
        notify(
          db,
          person.id,
          `${day.title} 모임의 결과가 공개됐어요. 앱의 매칭에서 확인해 주세요.`,
          null,
          releaseAt(meetupEnd(day), day.leftAt)
        );
    }
  });
}
