import { randomUUID } from "node:crypto";
import {
  ApiError,
  birthBand,
  CUPID_ANSWER_MS,
  CUPID_CONTACT_MS,
  cupidPayment,
  formatWon,
  hasRounds,
  receivedState,
  sentState,
  type CupidAction,
  type CupidInput,
  type Cupids,
  type SentCupid,
} from "@hanbakwi/domain";
import { PARTNER_SQL } from "./answers.ts";
import type { User } from "./auth.ts";
import { loadDay } from "./check-in.ts";
import { shownFacts } from "./checks.ts";
import { joinTransaction, transaction, type Db } from "./db.ts";
import { loadProfile } from "./profiles.ts";
import { cupidsOpen, resultsOf } from "./results.ts";
import { addCredit, all, creditBalance, notify, one, run, settle } from "./service.ts";

interface CupidRow {
  acceptedAt: number | null;
  birthYear: number;
  id: string;
  jobChecked: number;
  jobGroup: string;
  metAt: number;
  name: string;
  number: number;
  /** The other person. */
  partnerId: string;
  phone: string;
  price: number;
  returnedAt: number | null;
  sentAt: number;
  title: string;
}

/** The Cupids `k` of the member. A function, because `PARTNER_SQL` can be missing during the import. */
const rowsOf = <T extends CupidRow>(
  db: Db,
  user: User,
  role: "receiver_id" | "sender_id",
  more = ""
) =>
  all<T>(
    db,
    `SELECT k.id, k.price, k.sent_at AS sentAt, k.accepted_at AS acceptedAt,
      k.returned_at AS returnedAt${more}, c.at AS metAt, m.title,
      p.number, p.user_id AS partnerId, u.birth_year AS birthYear, u.job_group AS jobGroup,
      u.job_checked_at IS NOT NULL AS jobChecked, u.name, u.phone
    FROM cupids k JOIN connections c ON c.id = k.connection_id ${PARTNER_SQL}
    JOIN users u ON u.id = p.user_id JOIN schedules s ON s.id = c.schedule_id JOIN meetups m ON m.id = s.meetup_id
    WHERE k.${role} = ? ORDER BY k.sent_at DESC, k.rowid DESC`,
    user.id,
    user.id
  );

/** Whether both can see the contact. */
const contactShown = (c: { acceptedAt: number | null }, now: number) =>
  c.acceptedAt !== null && now < c.acceptedAt + CUPID_CONTACT_MS;

/** The part that both people see in the same way. */
function toCupid(r: CupidRow, now: number): Omit<SentCupid, "state"> {
  const until =
    r.acceptedAt === null ? r.sentAt + CUPID_ANSWER_MS : r.acceptedAt + CUPID_CONTACT_MS;
  const shown = contactShown(r, now);
  const running = r.acceptedAt === null ? r.returnedAt === null : shown;
  return {
    contact: shown ? { name: r.name, phone: r.phone } : null,
    id: r.id,
    leftMs: running ? Math.max(0, until - now) : 0,
    person: {
      birthBand: birthBand(r.birthYear),
      jobChecked: r.jobChecked === 1,
      jobGroup: r.jobGroup,
      metAt: r.metAt,
      number: r.number,
      title: r.title,
    },
    price: r.price,
    until,
  };
}

export function listCupids(db: Db, user: User, now: number): Cupids {
  // For both people the list ends a Cupid at the deadline, so the amount must be back by then.
  returnDueCupids(db, now);
  const received = rowsOf<CupidRow & { declinedAt: number | null }>(
    db,
    user,
    "receiver_id",
    ", k.declined_at AS declinedAt"
  ).flatMap((r) => {
    const state = receivedState(r, now);
    if (state === "over") return [];
    if (state === "accepted") return { ...toCupid(r, now), profile: null, state };
    const { education, maritalChecked } = shownFacts(db, r.partnerId);
    const profile = { ...loadProfile(db, r.partnerId), education, maritalChecked };
    return { ...toCupid(r, now), profile, state };
  });
  // Without the decline, so that nothing here can tell the sender about it.
  const sent = rowsOf(db, user, "sender_id").map((r) => ({
    ...toCupid(r, now),
    state: sentState(r, now),
  }));
  return { at: now, received, sent };
}

/**
 * What the member can do about each person in the results, by the ID of the connection.
 * It never reads a decline: an open and a declined Cupid of the other person are both `received`.
 */
export function cupidActions(
  db: Db,
  user: User,
  people: ReadonlyArray<{ contactOpen: boolean; id: string }>,
  sendOpen: boolean,
  now: number
): Map<string, CupidAction> {
  const cupids = all<{
    acceptedAt: number | null;
    connectionId: string;
    returnedAt: number | null;
    senderId: string;
    sentAt: number;
  }>(
    db,
    `SELECT connection_id AS connectionId, sender_id AS senderId, sent_at AS sentAt, accepted_at AS acceptedAt,
      returned_at AS returnedAt FROM cupids WHERE ? IN (sender_id, receiver_id)`,
    user.id
  );
  const actionFor = (contactOpen: boolean, id: string): CupidAction => {
    const both = cupids.filter((c) => c.connectionId === id);
    const mine = both.find((c) => c.senderId === user.id);
    const theirs = both.find((c) => c.senderId !== user.id);
    if (theirs && sentState(theirs, now) === "waiting") return "received";
    if (both.some((c) => contactShown(c, now))) return "accepted";
    if (mine) return sentState(mine, now);
    return !contactOpen && sendOpen ? "possible" : null;
  };
  return new Map(people.map((p) => [p.id, actionFor(p.contactOpen, p.id)]));
}

const refuse = (code: string, message: string) => new ApiError(409, code, message);

export function sendCupid(db: Db, user: User, input: CupidInput, clock: () => number): Cupids {
  return transaction(db, () => {
    const now = clock();
    // A refund can become due between the settlement of the request and this transaction.
    settle(db, now);
    const { connectionId } = input;
    const missing = () =>
      new ApiError(404, "notFound", "큐피드를 보낼 수 있는 대화를 찾을 수 없어요.");
    const partner = one<{ id: string; npc: number; number: number; scheduleId: string }>(
      db,
      `SELECT p.user_id AS id, p.number, u.npc, c.schedule_id AS scheduleId
      FROM connections c ${PARTNER_SQL} JOIN users u ON u.id = p.user_id
      WHERE c.id = ? AND ? IN (c.man_id, c.woman_id)`,
      user.id,
      connectionId,
      user.id
    );
    if (!partner) throw missing();
    // Before every other check, because the first send can have changed what they say.
    if (
      one(
        db,
        "SELECT 1 FROM cupids WHERE connection_id = ? AND sender_id = ?",
        connectionId,
        user.id
      )
    )
      return listCupids(db, user, now);
    const day = loadDay(db, partner.scheduleId);
    if (!hasRounds(day.programId)) throw missing();
    const results = resultsOf(db, user, day, now);
    if (!results) throw refuse("notReleased", "결과가 공개된 뒤에 보낼 수 있어요.");
    const person = results.people.find((p) => p.id === connectionId);
    if (!person) throw missing();
    if (!cupidsOpen(day, now))
      throw refuse("cupidClosed", "큐피드를 보낼 수 있는 30일이 지났어요.");
    if (person.cupid === "received")
      throw refuse("answerFirst", "이분이 보낸 큐피드가 있어요. 받은 큐피드에서 답해 주세요.");
    if (person.cupid !== "possible")
      throw refuse("contactOpen", "지금 연락처를 볼 수 있는 분이에요.");
    const payment = cupidPayment(creditBalance(db, user.id), input.useCredit);
    if (payment.cash !== input.expectedCash)
      throw refuse("priceChanged", "결제 금액이 바뀌었어요. 다시 확인해 주세요.");
    const id = randomUUID();
    run(
      db,
      `INSERT INTO cupids (id, connection_id, sender_id, receiver_id, price, credit_used, cash, sent_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      connectionId,
      user.id,
      partner.id,
      payment.price,
      payment.creditUsed,
      payment.cash,
      now
    );
    addCredit(db, user.id, -payment.creditUsed, { cupidId: id }, now);
    notify(
      db,
      partner.id,
      `${day.title}에서 만난 분이 3만 원을 내고 큐피드를 보냈어요. 7일 안에 답해 주세요.`,
      null,
      now
    );
    // A sample person cannot answer later, because nobody uses that account.
    if (partner.npc === 1 && partner.number % 2 === 1) accept(db, id, user.id, now);
    return listCupids(db, user, now);
  });
}

function accept(db: Db, id: string, senderId: string, now: number): void {
  run(db, "UPDATE cupids SET accepted_at = ? WHERE id = ?", now, id);
  notify(db, senderId, "큐피드가 이어졌어요. 앱의 큐피드에서 연락처를 확인해 주세요.", null, now);
}

interface Received {
  acceptedAt: number | null;
  declinedAt: number | null;
  returnedAt: number | null;
  senderId: string;
  sentAt: number;
}

/** Only for the other person. The sender gets the same answer as a stranger. */
function receivedCupid(db: Db, user: User, id: string): Received {
  const cupid = one<Received>(
    db,
    `SELECT sender_id AS senderId, sent_at AS sentAt, declined_at AS declinedAt, accepted_at AS acceptedAt,
      returned_at AS returnedAt FROM cupids WHERE id = ? AND receiver_id = ?`,
    id,
    user.id
  );
  if (!cupid) throw new ApiError(404, "notFound", "큐피드를 찾을 수 없어요.");
  return cupid;
}

/** Call it after the check for a repeated request. */
function requireOpen(c: Received, now: number): void {
  if (receivedState(c, now) === "over") throw refuse("cupidOver", "답할 수 있는 기한이 지났어요.");
}

export function acceptCupid(db: Db, user: User, id: string, clock: () => number): Cupids {
  return transaction(db, () => {
    const now = clock();
    const cupid = receivedCupid(db, user, id);
    if (cupid.acceptedAt === null) {
      requireOpen(cupid, now);
      accept(db, id, cupid.senderId, now);
    }
    return listCupids(db, user, now);
  });
}

/** Nothing tells the sender about it: no notification, no revision and no earlier refund. */
export function declineCupid(db: Db, user: User, id: string, clock: () => number): Cupids {
  return transaction(db, () => {
    const now = clock();
    const cupid = receivedCupid(db, user, id);
    if (cupid.acceptedAt !== null) throw refuse("alreadyAccepted", "이미 수락한 큐피드예요.");
    if (cupid.declinedAt === null) {
      requireOpen(cupid, now);
      run(db, "UPDATE cupids SET declined_at = ? WHERE id = ?", now, id);
    }
    return listCupids(db, user, now);
  });
}

const DUE = "accepted_at IS NULL AND returned_at IS NULL AND sent_at <= ?";

interface Due {
  id: string;
  price: number;
  senderId: string;
  sentAt: number;
}

/** Gives the full price back once. Everything has the time of the deadline, not of this request. */
function returnCupid(db: Db, { id, price, senderId, sentAt }: Due): void {
  const deadline = sentAt + CUPID_ANSWER_MS;
  const { changes } = run(
    db,
    "UPDATE cupids SET returned_at = ? WHERE id = ? AND accepted_at IS NULL AND returned_at IS NULL",
    deadline,
    id
  );
  if (changes === 0) return;
  addCredit(db, senderId, price, { cupidId: id }, deadline);
  notify(
    db,
    senderId,
    `큐피드가 이어지지 않아서 ${formatWon(price)}을 금액권으로 돌려드렸어요.`,
    null,
    deadline
  );
}

/**
 * Call it before every answer that shows the state of a Cupid, because the answer can have a later
 * time than the settlement. The amount is then back when the answer says that the Cupid is over.
 */
export function returnDueCupids(db: Db, now: number): void {
  const due = () =>
    all<Due>(
      db,
      `SELECT id, price, sender_id AS senderId, sent_at AS sentAt FROM cupids WHERE ${DUE} ORDER BY sent_at, rowid`,
      now - CUPID_ANSWER_MS
    );
  if (due().length === 0) return;
  joinTransaction(db, () => {
    for (const cupid of due()) returnCupid(db, cupid);
  });
}
