import { randomUUID } from "node:crypto";
import {
  ApiError,
  connectionEnd,
  MAX_WRONG_NUMBERS,
  toProfileCard,
  type ConnectInput,
  type DayView,
} from "@hanbakwi/domain";
import { addSampleAnswer } from "./answers.ts";
import type { User } from "./auth.ts";
import { shownFacts } from "./checks.ts";
import {
  currentRound,
  dayView,
  loadDay,
  raiseRevision,
  requireOrder,
  type Day,
} from "./check-in.ts";
import { transaction, type Db } from "./db.ts";
import { loadProfile } from "./profiles.ts";
import { all, one, run } from "./service.ts";

export interface Connection {
  endedAt: number | null;
  id: string;
  madeBy: string;
  manEnded: number;
  manId: string;
  method: "number" | "scan";
  round: number;
  womanEnded: number;
  womanId: string;
  wrongAt: number | null;
}

const CONNECTION_SQL = `SELECT id, round, man_id AS manId, woman_id AS womanId, made_by AS madeBy, method,
  ended_at AS endedAt, man_ended AS manEnded, woman_ended AS womanEnded, wrong_at AS wrongAt FROM connections`;

/** Newest first. The row ID decides, because two connections can have the same time. */
const connectionsOf = (db: Db, scheduleId: string, userId: string, round: number) =>
  all<Connection>(
    db,
    `${CONNECTION_SQL} WHERE schedule_id = ? AND round = ? AND ? IN (man_id, woman_id) ORDER BY rowid DESC`,
    scheduleId,
    round,
    userId
  );

/** The connection with this ID, only for one of its two people. */
export function memberConnection(db: Db, user: User, scheduleId: string, id: string): Connection {
  const c = one<Connection>(
    db,
    `${CONNECTION_SQL} WHERE id = ? AND schedule_id = ? AND ? IN (man_id, woman_id)`,
    id,
    scheduleId,
    user.id
  );
  if (!c) throw new ApiError(404, "notFound", "연결을 찾을 수 없어요.");
  return c;
}

const validOf = (list: readonly Connection[]) => list.find((c) => c.wrongAt === null);

function canType(db: Db, scheduleId: string, userId: string): boolean {
  const wrong = one<{ n: number }>(
    db,
    `SELECT count(*) AS n FROM connections
    WHERE schedule_id = ? AND made_by = ? AND method = 'number' AND wrong_at IS NOT NULL`,
    scheduleId,
    userId
  );
  return (wrong?.n ?? 0) < MAX_WRONG_NUMBERS;
}

/** What the member can do and see in a round in which they take part. */
export function connectionState(
  db: Db,
  user: User,
  scheduleId: string,
  round: number
): Pick<DayView, "connect" | "connection" | "ended"> {
  const mine = connectionsOf(db, scheduleId, user.id, round);
  const valid = validOf(mine);
  if (!valid)
    return {
      connect: { canType: canType(db, scheduleId, user.id), last: mine[0]?.id ?? null },
      connection: null,
      ended: null,
    };
  const partnerId = valid.manId === user.id ? valid.womanId : valid.manId;
  const partner = one<{ birthYear: number; number: number }>(
    db,
    `SELECT u.birth_year AS birthYear, c.number FROM users u
    JOIN check_ins c ON c.user_id = u.id WHERE u.id = ? AND c.schedule_id = ?`,
    partnerId,
    scheduleId
  );
  if (!partner) throw new Error("A connection needs two people who are checked in.");
  if (valid.endedAt !== null)
    return { connect: null, connection: null, ended: { id: valid.id, number: partner.number } };
  return {
    connect: null,
    connection: {
      byMe: valid.madeBy === user.id,
      id: valid.id,
      method: valid.method,
      number: partner.number,
      profile: toProfileCard(
        { ...shownFacts(db, partnerId), birthYear: partner.birthYear },
        loadProfile(db, partnerId)
      ),
    },
    ended: null,
  };
}

function findTarget(db: Db, user: User, day: Day, target: ConnectInput["target"]): string {
  const [column, value] = "card" in target ? ["card", target.card] : ["number", target.number];
  const found = one<{ id: string }>(
    db,
    `SELECT c.user_id AS id FROM check_ins c
    JOIN orders o ON o.schedule_id = c.schedule_id AND o.user_id = c.user_id AND o.status = 'paid'
    WHERE c.schedule_id = ? AND c.gender != ? AND c.${column} = ?`,
    day.id,
    user.gender,
    value
  );
  if (!found)
    throw new ApiError(
      404,
      "personNotFound",
      "그 번호나 코드를 찾을 수 없어요. 상대의 화면을 다시 확인해 주세요."
    );
  return found.id;
}

export function connect(
  db: Db,
  user: User,
  scheduleId: string,
  input: ConnectInput,
  clock: () => number
): DayView {
  return transaction(db, () => {
    const now = clock();
    requireOrder(db, user, scheduleId);
    const day = loadDay(db, scheduleId);
    const refuse = (code: string, message: string) => new ApiError(409, code, message);
    const round = currentRound(db, day, user.id, now);
    if (round === null) throw refuse("notInRound", "지금은 연결할 수 있는 라운드가 아니에요.");
    if (input.round !== round)
      throw refuse("roundChanged", "라운드가 바뀌었어요. 새 라운드의 상대와 연결해 주세요.");
    const targetId = findTarget(db, user, day, input.target);
    const mine = connectionsOf(db, scheduleId, user.id, round);
    const valid = validOf(mine);
    // Both people can act at the same time, so this comes before the check of the last connection.
    if (valid?.endedAt === null && [valid.manId, valid.womanId].includes(targetId))
      return dayView(db, user, scheduleId, now);
    // A repeated or late request names an older connection. It must not open a profile again.
    if (input.last !== (mine[0]?.id ?? null))
      throw refuse("outdated", "연결 상태가 바뀌었어요. 화면을 확인하고 다시 시도해 주세요.");
    if (currentRound(db, day, targetId, now) === null)
      throw refuse("personNotInRound", "상대가 아직 이번 라운드에 참여하지 않아요.");
    const method = "number" in input.target ? "number" : "scan";
    if (method === "number" && !canType(db, scheduleId, user.id))
      throw refuse(
        "typingBlocked",
        "번호를 여러 번 잘못 입력해서, 이제 QR 코드로만 연결할 수 있어요."
      );
    // Somebody ended this conversation, so a wrong mark frees both only for other people.
    if (mine.some((c) => c.endedAt !== null && [c.manId, c.womanId].includes(targetId)))
      throw refuse("connectionOver", "이번 라운드에 이미 대화를 마친 분이에요.");
    if (valid) throw refuse("alreadyConnected", "이번 라운드에는 이미 연결했어요.");
    if (validOf(connectionsOf(db, scheduleId, targetId, round)))
      throw refuse("personBusy", "상대가 이번 라운드에 이미 다른 분과 연결됐어요.");
    const [manId, womanId] = user.gender === "male" ? [user.id, targetId] : [targetId, user.id];
    const met = one(
      db,
      "SELECT 1 FROM connections WHERE schedule_id = ? AND man_id = ? AND woman_id = ? AND wrong_at IS NULL",
      scheduleId,
      manId,
      womanId
    );
    if (met) throw refuse("alreadyMet", "이미 이야기한 분이에요.");
    // Without this, a wrong mark by one person would cancel the decision of the other one.
    const ends = one<{ man: number | null; woman: number | null }>(
      db,
      `SELECT max(man_ended) AS man, max(woman_ended) AS woman FROM connections
      WHERE schedule_id = ? AND man_id = ? AND woman_id = ?`,
      scheduleId,
      manId,
      womanId
    );
    if (ends?.man && ends.woman)
      throw refuse("bothEnded", "두 분이 모두 마친 대화라서, 이 모임에서는 다시 연결할 수 없어요.");
    if (targetId === manId ? ends?.man : ends?.woman)
      throw refuse(
        "partnerFirst",
        "상대가 마친 대화예요. 상대가 내 QR 코드를 찍거나 번호를 입력하면 다시 연결돼요."
      );
    const id = randomUUID();
    run(
      db,
      `INSERT INTO connections (id, schedule_id, round, man_id, woman_id, made_by, method, at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      scheduleId,
      round,
      manId,
      womanId,
      user.id,
      method,
      now
    );
    addSampleAnswer(db, scheduleId, id, targetId);
    raiseRevision(db, scheduleId);
    return dayView(db, user, scheduleId, now);
  });
}

/** The same action again changes nothing, because its first answer can be lost. */
function change(
  db: Db,
  user: User,
  scheduleId: string,
  connectionId: string,
  clock: () => number,
  action: "end" | "wrong"
): DayView {
  return transaction(db, () => {
    const now = clock();
    requireOrder(db, user, scheduleId);
    const c = memberConnection(db, user, scheduleId, connectionId);
    const isMan = user.id === c.manId;
    const repeated = action === "end" ? (isMan ? c.manEnded : c.womanEnded) : c.wrongAt !== null;
    if (repeated) return dayView(db, user, scheduleId, now);
    const { startedAt } = loadDay(db, scheduleId);
    const roundOver =
      startedAt === null || now >= connectionEnd({ endedAt: null, round: c.round }, startedAt);
    // Somebody marked it as wrong before anybody ended it, so there is no conversation to end.
    if (roundOver || (c.wrongAt !== null && c.endedAt === null))
      throw new ApiError(409, "connectionOver", "이미 끝난 연결이에요.");
    if (action === "wrong") {
      // This can correct an early end, because the other person cannot connect without it.
      run(db, "UPDATE connections SET wrong_at = ? WHERE id = ?", now, c.id);
    } else {
      // Both can end it at the same time, and the decision of each person counts.
      run(
        db,
        `UPDATE connections SET ended_at = coalesce(ended_at, ?), ${isMan ? "man_ended" : "woman_ended"} = 1 WHERE id = ?`,
        now,
        c.id
      );
    }
    raiseRevision(db, scheduleId);
    return dayView(db, user, scheduleId, now);
  });
}

export const endConnection = (
  db: Db,
  user: User,
  scheduleId: string,
  id: string,
  clock: () => number
) => change(db, user, scheduleId, id, clock, "end");

/** Frees both people, as if the connection was never made. */
export const markWrong = (
  db: Db,
  user: User,
  scheduleId: string,
  id: string,
  clock: () => number
) => change(db, user, scheduleId, id, clock, "wrong");
