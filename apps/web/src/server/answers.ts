import {
  answerError,
  ApiError,
  cleanText,
  connectionEnd,
  meetupEnd,
  NOTE_KEEP_MS,
  oppositeGender,
  releaseAt,
  type AnswerInput,
  type AnswerRefusal,
  type DayView,
} from "@hanbakwi/domain";
import type { User } from "./auth.ts";
import { dayView, loadCheckIn, loadDay, requireOrder, type Day } from "./check-in.ts";
import { memberConnection } from "./connections.ts";
import { transaction, type Db } from "./db.ts";
import { all, one, run } from "./service.ts";

/** Only for this member. The revision of the meetup would tell the other person about the change. */
function raiseOwnRevision(db: Db, scheduleId: string, userId: string): void {
  run(
    db,
    "UPDATE check_ins SET revision = revision + 1 WHERE schedule_id = ? AND user_id = ?",
    scheduleId,
    userId
  );
}

function addAnswer(
  db: Db,
  connectionId: string,
  authorId: string,
  { choice, impressions }: Pick<AnswerInput, "choice" | "impressions">
): void {
  run(
    db,
    "INSERT INTO answers (connection_id, author_id, choice, impressions) VALUES (?, ?, ?, ?)",
    connectionId,
    authorId,
    choice,
    JSON.stringify(impressions)
  );
}

/**
 * A sample person answers when the connection is made, because no timer could
 * do it later. Real people answer after the conversation.
 */
export function addSampleAnswer(
  db: Db,
  scheduleId: string,
  connectionId: string,
  userId: string
): void {
  const sample = one<{ number: number }>(
    db,
    `SELECT c.number FROM check_ins c JOIN users u ON u.id = c.user_id
    WHERE c.schedule_id = ? AND c.user_id = ? AND u.npc = 1`,
    scheduleId,
    userId
  );
  if (!sample) return;
  addAnswer(
    db,
    connectionId,
    userId,
    sample.number % 2 === 1
      ? { choice: "yes", impressions: ["looks", "comfortable"] }
      : { choice: "no", impressions: [] }
  );
}

/** Saves the one answer of a member. Nothing tells the other person about it before the release. */
export function sendAnswer(
  db: Db,
  user: User,
  scheduleId: string,
  connectionId: string,
  input: AnswerInput,
  clock: () => number
): DayView {
  const problem = answerError(input, oppositeGender(user.gender));
  if (problem) throw new ApiError(400, "answerInput", problem);
  return transaction(db, () => {
    const now = clock();
    requireOrder(db, user, scheduleId);
    const c = memberConnection(db, user, scheduleId, connectionId);
    const refuse = (code: AnswerRefusal, message: string) => new ApiError(409, code, message);
    if (
      one(
        db,
        "SELECT 1 FROM answers WHERE connection_id = ? AND author_id = ?",
        connectionId,
        user.id
      )
    )
      throw refuse("alreadyAnswered", "이미 보낸 답은 바꿀 수 없어요.");
    if (c.wrongAt !== null) throw refuse("connectionWrong", "취소된 연결이라 답을 보낼 수 없어요.");
    const day = loadDay(db, scheduleId);
    if (day.startedAt === null || now < connectionEnd(c, day.startedAt))
      throw refuse("stillTalking", "대화가 끝난 뒤에 답할 수 있어요.");
    const endsAt = meetupEnd(day);
    if (now >= releaseAt(endsAt, day.leftAt))
      throw refuse("answersClosed", "답할 수 있는 시간이 끝났어요.");
    addAnswer(db, connectionId, user.id, input);
    const note = cleanText(input.note);
    if (note)
      run(
        db,
        "INSERT INTO notes (connection_id, author_id, text, expires_at) VALUES (?, ?, ?, ?)",
        connectionId,
        user.id,
        note,
        endsAt + NOTE_KEEP_MS
      );
    raiseOwnRevision(db, scheduleId, user.id);
    return dayView(db, user, scheduleId, now);
  });
}

/** Without an own note it changes nothing, so it never tells whether the other person has one. */
export function deleteNote(
  db: Db,
  user: User,
  scheduleId: string,
  connectionId: string,
  clock: () => number
): DayView {
  return transaction(db, () => {
    const now = clock();
    requireOrder(db, user, scheduleId);
    const { changes } = run(
      db,
      `DELETE FROM notes WHERE connection_id = ? AND author_id = ?
      AND connection_id IN (SELECT id FROM connections WHERE schedule_id = ?)`,
      connectionId,
      user.id,
      scheduleId
    );
    if (changes) raiseOwnRevision(db, scheduleId, user.id);
    return dayView(db, user, scheduleId, now);
  });
}

/** The check-in `p` of the other person in a connection `c`. The parameter is the ID of the member. */
export const PARTNER_SQL = `JOIN check_ins p ON p.schedule_id = c.schedule_id
  AND p.user_id = CASE WHEN c.man_id = ? THEN c.woman_id ELSE c.man_id END`;

/** The part of the day view about answers. It has only what the member did, and no choice. */
export function answerState(
  db: Db,
  user: User,
  day: Day,
  now: number
): Pick<DayView, "answers" | "notes" | "sent"> {
  const notes = all<DayView["notes"][number]>(
    db,
    `SELECT c.id, c.round, p.number, n.text FROM notes n JOIN connections c ON c.id = n.connection_id ${PARTNER_SQL}
    WHERE n.author_id = ? AND c.schedule_id = ? AND n.expires_at > ? ORDER BY c.round, c.rowid`,
    user.id,
    user.id,
    day.id,
    now
  );
  const own = all<{
    answered: number;
    endedAt: number | null;
    id: string;
    number: number;
    round: number;
  }>(
    db,
    `SELECT c.id, c.round, c.ended_at AS endedAt, p.number, EXISTS (
      SELECT 1 FROM answers a WHERE a.connection_id = c.id AND a.author_id = ?
    ) AS answered FROM connections c ${PARTNER_SQL}
    WHERE c.schedule_id = ? AND ? IN (c.man_id, c.woman_id) AND c.wrong_at IS NULL ORDER BY c.round`,
    user.id,
    user.id,
    day.id,
    user.id
  );
  const sent = own
    .filter((c) => c.answered === 1)
    .map(({ id, number, round }) => ({ id, number, round }));
  const { startedAt } = day;
  const until = releaseAt(meetupEnd(day), day.leftAt);
  if (startedAt === null || now >= until || !loadCheckIn(db, day.id, user.id))
    return { answers: null, notes, sent };
  const talks = own
    .filter((c) => now >= connectionEnd(c, startedAt))
    .map(({ answered, id, number, round }) => ({ answered: answered === 1, id, number, round }));
  return {
    answers: { confirmed: day.leftAt !== null, leftMs: until - now, talks, until },
    notes,
    sent,
  };
}

/** Looks first, so that a request without an expired note writes nothing. */
export function deleteExpiredNotes(db: Db, now: number): void {
  if (one(db, "SELECT 1 FROM notes WHERE expires_at <= ? LIMIT 1", now))
    run(db, "DELETE FROM notes WHERE expires_at <= ?", now);
}
