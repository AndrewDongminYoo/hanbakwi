import { randomUUID } from "node:crypto";
import {
  acceptsBirthYear,
  ApiError,
  birthBand,
  BLOCK_MESSAGES,
  blockReason,
  blockText,
  cancelPenalty,
  cancelWarning,
  canChange,
  changeCredit,
  CONSENTS,
  DAY,
  EARLY_BIRD_DAYS,
  EMPTY_FILTER,
  fitsJobGroup,
  GENDERS,
  hasRounds,
  HOUR,
  isClosingSoon,
  isPromo,
  kstDayNumber,
  LOW_SEATS,
  MAX_PICKS,
  missingChecks,
  meetupEnd,
  mutualMatches,
  pickPhase,
  priceAt,
  quotePayment,
  quoteRefund,
  refundPercent,
  regionById,
  releaseAt,
  requiredFor,
  restrictionAt,
  rosterSnapshotAt,
  scheduleMatches,
  searchMeetups,
  seatsLeft,
  settledState,
  toCard,
  usableCoupons,
  type Coupon,
  type Filter,
  type Gender,
  type Home,
  type MatchSession,
  type Me,
  type Meetup,
  type MeetupCard,
  type MeetupDetail,
  type MeetupList,
  type OrderStatus,
  type OrderView,
  type Payment,
  type Penalty,
  type Pick,
  type ProgramId,
  type Recommendations,
  type Review,
  type Roster,
  type Schedule,
  type ScheduleState,
  type Viewer,
  type WaitlistItem,
} from "@hanbakwi/domain";
import { deleteExpiredNotes } from "./answers.ts";
import { hash, type User } from "./auth.ts";
import { captureBlockIn, loadCheckIn, loadDay, settleArrivals } from "./check-in.ts";
import { checkedFacts, endSubmissions, shownFacts } from "./checks.ts";
import { toCondition } from "./condition.ts";
import { returnDueCupids } from "./cupids.ts";
import { joinTransaction, transaction, type Db } from "./db.ts";
import { announceResults } from "./results.ts";

type Param = number | string | null;
// node:sqlite rows have no prototype, and React refuses to pass such objects to client components.
export const all = <T>(db: Db, sql: string, ...params: Param[]) =>
  db
    .prepare(sql)
    .all(...params)
    .map((row) => ({ ...row })) as unknown as T[];
export const one = <T>(db: Db, sql: string, ...params: Param[]) => {
  const row = db.prepare(sql).get(...params);
  return (row && { ...row }) as unknown as T | undefined;
};
export const run = (db: Db, sql: string, ...params: Param[]) => db.prepare(sql).run(...params);

const notFound = (what: string) => new ApiError(404, "notFound", `${what} 찾을 수 없어요.`);

// --- Loading -------------------------------------------------------------

interface MeetupRow {
  id: string;
  program_id: ProgramId;
  region_id: string;
  title: string;
  summary: string;
  about: string;
  includes: string;
  duration_minutes: number;
}

function toMeetup(r: MeetupRow): Meetup {
  return {
    about: JSON.parse(r.about) as string[],
    durationMinutes: r.duration_minutes,
    id: r.id,
    includes: r.includes,
    programId: r.program_id,
    regionId: r.region_id,
    summary: r.summary,
    title: r.title,
  };
}

const loadMeetups = (db: Db) => all<MeetupRow>(db, "SELECT * FROM meetups").map(toMeetup);

export function loadMeetup(db: Db, id: string): Meetup {
  const row = one<MeetupRow>(db, "SELECT * FROM meetups WHERE id = ?", id);
  if (!row) throw notFound("모임을");
  return toMeetup(row);
}

export interface ScheduleRow {
  id: string;
  meetup_id: string;
  starts_at: number;
  state: ScheduleState;
  venue: string;
  list_male: number;
  list_female: number;
  sale_male: number | null;
  sale_female: number | null;
  early_male: number | null;
  early_female: number | null;
  cap_male: number;
  cap_female: number;
  born_male_from: number | null;
  born_male_to: number | null;
  born_female_from: number | null;
  born_female_to: number | null;
  jobs_female: string | null;
  jobs_male: string | null;
  required_checks: string;
  taken_male: number;
  taken_female: number;
}

export const SCHEDULE_SQL = `SELECT s.*,
  (SELECT count(*) FROM orders o JOIN users u ON u.id = o.user_id WHERE o.schedule_id = s.id AND o.status = 'paid' AND u.gender = 'male') AS taken_male,
  (SELECT count(*) FROM orders o JOIN users u ON u.id = o.user_id WHERE o.schedule_id = s.id AND o.status = 'paid' AND u.gender = 'female') AS taken_female
  FROM schedules s`;

export function toSchedule(r: ScheduleRow, now: number): Schedule {
  const price = (g: Gender) =>
    priceAt(
      {
        earlyPrice: r[`early_${g}`],
        listPrice: r[`list_${g}`],
        salePrice: r[`sale_${g}`],
        startsAt: r.starts_at,
      },
      now
    );
  const born = (g: Gender) => {
    const from = r[`born_${g}_from`];
    const to = r[`born_${g}_to`];
    return from !== null && to !== null ? ([from, to] as const) : null;
  };
  const earlyEnd = r.starts_at - EARLY_BIRD_DAYS * DAY;
  return {
    birthYears: { female: born("female"), male: born("male") },
    capacity: { female: r.cap_female, male: r.cap_male },
    earlyUntil: r.early_male !== null && now < earlyEnd ? earlyEnd : null,
    id: r.id,
    listPrice: { female: r.list_female, male: r.list_male },
    meetupId: r.meetup_id,
    price: { female: price("female"), male: price("male") },
    ...toCondition({
      jobsFemale: r.jobs_female,
      jobsMale: r.jobs_male,
      requiredChecks: r.required_checks,
    }),
    startsAt: r.starts_at,
    state: r.state,
    taken: { female: r.taken_female, male: r.taken_male },
    venue: r.venue,
  };
}

const upcomingSchedules = (db: Db, now: number) =>
  all<ScheduleRow>(
    db,
    `${SCHEDULE_SQL} WHERE s.starts_at > ? AND s.state != 'cancelled' ORDER BY s.starts_at`,
    now
  ).map((r) => toSchedule(r, now));

export function loadSchedule(db: Db, id: string, now: number): Schedule {
  const row = one<ScheduleRow>(db, `${SCHEDULE_SQL} WHERE s.id = ?`, id);
  if (!row) throw notFound("일정을");
  return toSchedule(row, now);
}

export const loadPenalties = (db: Db, userId: string) =>
  all<Penalty>(db, "SELECT kind, at FROM penalties WHERE user_id = ?", userId);
const loadCoupons = (db: Db, userId: string, now: number) =>
  all<Coupon>(
    db,
    `SELECT id, label, percent, schedule_id AS scheduleId, expires_at AS expiresAt FROM coupons
    WHERE user_id = ? AND order_id IS NULL AND (expires_at IS NULL OR expires_at > ?)`,
    userId,
    now
  );
export const creditBalance = (db: Db, userId: string) =>
  one<{ total: number }>(
    db,
    "SELECT coalesce(sum(amount), 0) AS total FROM credits WHERE user_id = ?",
    userId
  )?.total ?? 0;

export function addCredit(
  db: Db,
  userId: string,
  amount: number,
  cause: { cupidId: string } | { orderId: string },
  now: number
): void {
  if (amount !== 0)
    run(
      db,
      "INSERT INTO credits (user_id, amount, order_id, cupid_id, created_at) VALUES (?, ?, ?, ?, ?)",
      userId,
      amount,
      "orderId" in cause ? cause.orderId : null,
      "cupidId" in cause ? cause.cupidId : null,
      now
    );
}

export function notify(
  db: Db,
  userId: string,
  text: string,
  meetupId: string | null,
  now: number,
  scheduleId: string | null = null
): void {
  run(
    db,
    "INSERT INTO notifications (user_id, text, meetup_id, schedule_id, created_at) SELECT id, ?, ?, ?, ? FROM users WHERE id = ? AND npc = 0",
    text,
    meetupId,
    scheduleId,
    now,
    userId
  );
}

const bookmarkedIds = (db: Db, user: User | null) =>
  user
    ? all<{ id: string }>(
        db,
        "SELECT meetup_id AS id FROM bookmarks WHERE user_id = ?",
        user.id
      ).map((r) => r.id)
    : [];

// --- Settlement ----------------------------------------------------------

/** Does everything whose time has passed, because there is no background job. Runs before each request. */
export function settle(db: Db, now: number): void {
  settleStates(db, now);
  settleArrivals(db, now);
  announceResults(db, now);
  returnDueCupids(db, now);
  deleteExpiredNotes(db, now);
  endSubmissions(db, now);
}

function settleStates(db: Db, now: number): void {
  const due = () =>
    all<ScheduleRow>(
      db,
      `${SCHEDULE_SQL} WHERE s.state = 'open' AND s.starts_at < ?`,
      now + DAY + 4 * HOUR
    )
      .map((r) => toSchedule(r, now))
      .filter((s) => settledState(s, now) !== "open");
  if (due().length === 0) return;
  joinTransaction(db, () => {
    for (const s of due()) {
      const state = settledState(s, now);
      const title = loadMeetup(db, s.meetupId).title;
      run(db, "UPDATE schedules SET state = ? WHERE id = ?", state, s.id);
      for (const o of all<OrderRow>(
        db,
        `${ORDER_SQL} WHERE o.schedule_id = ? AND o.status = 'paid'`,
        s.id
      )) {
        if (state === "cancelled") {
          refund(db, o.id, "meetupCancelled", 100, now);
          notify(
            db,
            o.user_id,
            `${title} 모임이 인원 부족으로 취소되어 전액 환불했어요.`,
            s.meetupId,
            now
          );
        } else {
          notify(
            db,
            o.user_id,
            `${title} 모임이 확정됐어요. 내 신청에서 장소를 확인해 주세요.`,
            s.meetupId,
            now
          );
        }
      }
    }
  });
}

// --- Browsing ------------------------------------------------------------

export function listMeetups(db: Db, user: User | null, filter: Filter, now: number): MeetupList {
  return {
    bookmarkedIds: bookmarkedIds(db, user),
    items: searchMeetups(loadMeetups(db), upcomingSchedules(db, now), filter, user, now),
  };
}

export function home(db: Db, user: User | null, now: number): Home {
  const { bookmarkedIds: marked, items } = listMeetups(db, user, EMPTY_FILTER, now);
  const weekEnd = kstDayNumber(now) + 7;
  const seoul = (c: MeetupCard) => regionById(c.regionId)?.group === "서울";
  return {
    bookmarkedIds: marked,
    nearby: items.filter((c) => !seoul(c)),
    themed: items.filter((c) => c.programId !== "classic"),
    thisWeek: items.filter((c) => seoul(c) && kstDayNumber(c.nextStartsAt) <= weekEnd),
  };
}

export function recommendations(db: Db, user: User | null, now: number): Recommendations {
  const schedules = upcomingSchedules(db, now).filter(
    (s) =>
      scheduleMatches(s, EMPTY_FILTER, user, now) &&
      (!user || (acceptsBirthYear(s, user) && fitsJobGroup(s, user)))
  );
  const pick = (test: (s: Schedule) => boolean) =>
    loadMeetups(db)
      .flatMap(
        (m) =>
          toCard(
            m,
            schedules.filter((s) => s.meetupId === m.id && test(s)),
            user
          ) ?? []
      )
      .sort((a, b) => a.nextStartsAt - b.nextStartsAt);
  return {
    bookmarkedIds: bookmarkedIds(db, user),
    closing: pick((s) => isClosingSoon(s, user)),
    promo: pick((s) => isPromo(s, user)),
  };
}

const REVIEW_SQL = `SELECT r.id, r.meetup_id AS meetupId, m.title AS meetupTitle, r.author, r.rating, r.text, r.created_at AS createdAt
  FROM reviews r JOIN meetups m ON m.id = r.meetup_id`;

export const listReviews = (db: Db) => all<Review>(db, `${REVIEW_SQL} ORDER BY r.created_at DESC`);

export function meetupDetail(db: Db, user: User | null, id: string, now: number): MeetupDetail {
  const meetup = loadMeetup(db, id);
  const upcoming = upcomingSchedules(db, now);
  const penalties = user ? loadPenalties(db, user.id) : [];
  const checked = user ? checkedFacts(db, user.id) : null;
  const applied = new Set(
    user
      ? all<{ id: string }>(
          db,
          "SELECT schedule_id AS id FROM orders WHERE user_id = ? AND status = 'paid'",
          user.id
        ).map((r) => r.id)
      : []
  );
  const waiting = new Set(
    user
      ? all<{ id: string }>(
          db,
          "SELECT schedule_id AS id FROM waitlist WHERE user_id = ?",
          user.id
        ).map((r) => r.id)
      : []
  );
  const low = (s: Schedule, g: Gender) => (seatsLeft(s, g) <= LOW_SEATS ? seatsLeft(s, g) : null);
  const marked = bookmarkedIds(db, user);
  return {
    bookmarked: marked.includes(id),
    bookmarkedIds: marked,
    meetup,
    reviews: all<Review>(db, `${REVIEW_SQL} WHERE r.meetup_id = ? ORDER BY r.created_at DESC`, id),
    schedules: upcoming
      .filter((s) => s.meetupId === id)
      .map((s) => ({
        birthYears: s.birthYears,
        block: user
          ? blockReason(s, user, {
              alreadyApplied: applied.has(s.id),
              checked: checked ?? new Set(),
              now,
              penalties,
            })
          : null,
        earlyUntil: s.earlyUntil,
        id: s.id,
        listPrice: s.listPrice,
        lowSeats: { female: low(s, "female"), male: low(s, "male") },
        jobGroups: s.jobGroups,
        // Nobody is asked for a document that would not help.
        missingChecks:
          user && checked && fitsJobGroup(s, user)
            ? missingChecks(requiredFor(s, user.gender), checked)
            : [],
        price: s.price,
        requiredChecks: s.requiredChecks,
        startsAt: s.startsAt,
        state: s.state,
        waitlisted: waiting.has(s.id),
      })),
    similar: searchMeetups(
      loadMeetups(db).filter(
        (m) => m.id !== id && regionById(m.regionId)?.group === regionById(meetup.regionId)?.group
      ),
      upcoming,
      EMPTY_FILTER,
      user,
      now
    ).slice(0, 4),
  };
}

export function roster(db: Db, scheduleId: string, now: number): Roster {
  loadSchedule(db, scheduleId, now);
  const updatedAt = rosterSnapshotAt(now);
  const rows = all<{ birthYear: number; gender: Gender; jobChecked: number; jobGroup: string }>(
    db,
    `SELECT u.gender, u.birth_year AS birthYear, u.job_group AS jobGroup, u.job_checked_at IS NOT NULL AS jobChecked
    FROM orders o JOIN users u ON u.id = o.user_id WHERE o.schedule_id = ? AND o.status = 'paid' AND o.created_at <= ?
    ORDER BY u.job_group, u.birth_year`,
    scheduleId,
    updatedAt
  );
  return {
    people: rows.map((r) => ({
      birthBand: birthBand(r.birthYear),
      gender: r.gender,
      jobChecked: r.jobChecked === 1,
      jobGroup: r.jobGroup,
    })),
    updatedAt,
  };
}

// --- Member --------------------------------------------------------------

export function me(db: Db, user: User, now: number): Me {
  const consent = one<{ at: number | null }>(
    db,
    "SELECT ad_consent_at AS at FROM users WHERE id = ?",
    user.id
  );
  return {
    ...shownFacts(db, user.id),
    adConsentAt: consent?.at ?? null,
    birthYear: user.birthYear,
    captureBlockInMs: captureBlockIn(db, user, now),
    coupons: loadCoupons(db, user.id, now),
    credit: creditBalance(db, user.id),
    gender: user.gender,
    id: user.id,
    inviteCode: user.inviteCode,
    inviteUsed: user.invitedBy !== null,
    name: user.name,
    notifications: all(
      db,
      "SELECT id, text, meetup_id AS meetupId, schedule_id AS scheduleId, created_at AS createdAt FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30",
      user.id
    ),
    restriction: restrictionAt(loadPenalties(db, user.id), now),
    unread:
      one<{ n: number }>(
        db,
        `SELECT count(*) AS n FROM notifications n JOIN users u ON u.id = n.user_id
        WHERE u.id = ? AND n.id > u.seen_notification`,
        user.id
      )?.n ?? 0,
  };
}

/**
 * The marker is an ID, because a notification can have a time before the last visit. It only
 * grows, and only to a notification that exists, so that a wrong ID hides no later one.
 */
export function seeNotifications(db: Db, user: User, lastId: number): void {
  run(
    db,
    `UPDATE users SET seen_notification = max(seen_notification, coalesce(
      (SELECT max(id) FROM notifications WHERE user_id = users.id AND id <= ?), 0)) WHERE id = ?`,
    lastId,
    user.id
  );
}

export function setAdConsent(db: Db, user: User, on: boolean, now: number): void {
  run(db, "UPDATE users SET ad_consent_at = ? WHERE id = ?", on ? now : null, user.id);
}

/** A push token belongs to an installation, so it moves to the last member who signed in there. */
export function registerDevice(db: Db, user: User, sessionToken: string, token: string): void {
  if (!/^(Expo|Exponent)PushToken\[[\w-]+\]$/.test(token))
    throw new ApiError(400, "pushToken", "알림을 등록하지 못했어요.");
  const session = hash(sessionToken);
  run(db, "DELETE FROM push_tokens WHERE session_hash = ? AND token != ?", session, token);
  run(
    db,
    `INSERT INTO push_tokens (token, user_id, session_hash) VALUES (?, ?, ?)
    ON CONFLICT (token) DO UPDATE SET user_id = excluded.user_id, session_hash = excluded.session_hash`,
    token,
    user.id,
    session
  );
}

const INVITE_PERCENT = 20;

function giveCoupon(
  db: Db,
  userId: string,
  label: string,
  percent: number,
  earnedByOrder: string | null = null
): void {
  run(
    db,
    "INSERT INTO coupons (id, user_id, label, percent, earned_by_order) VALUES (?, ?, ?, ?, ?)",
    randomUUID(),
    userId,
    label,
    percent,
    earnedByOrder
  );
}

/** The friend gets a coupon now. The inviter gets one after the friend first pays. */
export function registerInvite(db: Db, user: User, code: string): void {
  transaction(db, () => {
    const inviter = one<{ id: string }>(
      db,
      "SELECT id FROM users WHERE invite_code = ? AND npc = 0",
      code.trim().toUpperCase()
    );
    if (!inviter || inviter.id === user.id)
      throw new ApiError(400, "inviteCode", "초대 코드를 확인해 주세요.");
    const changed = run(
      db,
      "UPDATE users SET invited_by = ? WHERE id = ? AND invited_by IS NULL",
      inviter.id,
      user.id
    );
    if (changed.changes === 0)
      throw new ApiError(409, "inviteUsed", "초대 코드는 한 번만 등록할 수 있어요.");
    giveCoupon(db, user.id, "친구 초대 할인", INVITE_PERCENT);
  });
}

export function setBookmark(db: Db, user: User, meetupId: string, on: boolean): void {
  loadMeetup(db, meetupId);
  if (on) run(db, "INSERT OR IGNORE INTO bookmarks VALUES (?, ?)", user.id, meetupId);
  else run(db, "DELETE FROM bookmarks WHERE user_id = ? AND meetup_id = ?", user.id, meetupId);
}

export function listBookmarks(db: Db, user: User, now: number): MeetupList {
  const marked = bookmarkedIds(db, user);
  const upcoming = upcomingSchedules(db, now);
  // Not a search: a saved meetup stays visible when it is sold out for this member.
  const items = loadMeetups(db)
    .filter((m) => marked.includes(m.id))
    .flatMap(
      (m) =>
        toCard(
          m,
          upcoming.filter((s) => s.meetupId === m.id),
          user
        ) ?? []
    )
    .sort((a, b) => a.nextStartsAt - b.nextStartsAt);
  return { bookmarkedIds: marked, items };
}

/** The member can change the job group between the sign-in of a request and its transaction. */
const currentViewer = (db: Db, user: User): Viewer => ({
  ...user,
  jobGroup: shownFacts(db, user.id).jobGroup,
});

export function setWaitlist(
  db: Db,
  user: User,
  scheduleId: string,
  on: boolean,
  now: number
): void {
  if (!on) {
    run(db, "DELETE FROM waitlist WHERE user_id = ? AND schedule_id = ?", user.id, scheduleId);
    return;
  }
  transaction(db, () => {
    const s = loadSchedule(db, scheduleId, now);
    const reason = blockReason(s, currentViewer(db, user), {
      alreadyApplied: hasActiveOrder(db, user, scheduleId),
      checked: checkedFacts(db, user.id),
      now,
      penalties: loadPenalties(db, user.id),
    });
    if (reason === null) throw new ApiError(409, "seatOpen", "지금 신청할 수 있는 일정이에요.");
    if (reason !== "soldOut") throw new ApiError(409, reason, blockText(reason, s, user.gender));
    run(db, "INSERT OR IGNORE INTO waitlist VALUES (?, ?)", user.id, scheduleId);
  });
}

export function listWaitlist(db: Db, user: User, now: number): WaitlistItem[] {
  return all<{ id: string }>(
    db,
    "SELECT schedule_id AS id FROM waitlist WHERE user_id = ?",
    user.id
  )
    .map((r) => loadSchedule(db, r.id, now))
    .filter((s) => s.startsAt > now && s.state !== "cancelled")
    .map((s) => ({
      meetupId: s.meetupId,
      scheduleId: s.id,
      seatOpen: seatsLeft(s, user.gender) > 0,
      startsAt: s.startsAt,
      title: loadMeetup(db, s.meetupId).title,
    }));
}

// --- Orders --------------------------------------------------------------

interface OrderRow {
  id: string;
  user_id: string;
  schedule_id: string;
  status: OrderStatus;
  price: number;
  coupon_discount: number;
  credit_used: number;
  cash: number;
  refund_cash: number | null;
  refund_credit: number | null;
  meetup_id: string;
  title: string;
  region_id: string;
  starts_at: number;
  schedule_state: ScheduleState;
  venue: string;
  coupon_revoked: number;
  checked_in: number;
  started_at: number | null;
}

const ORDER_SQL = `SELECT o.*, EXISTS (SELECT 1 FROM coupons c WHERE c.order_id = o.id AND c.revoked = 1) AS coupon_revoked,
  EXISTS (SELECT 1 FROM check_ins k WHERE k.schedule_id = o.schedule_id AND k.user_id = o.user_id) AS checked_in, s.started_at, s.meetup_id, s.starts_at, s.state AS schedule_state, s.venue, m.title, m.region_id
  FROM orders o JOIN schedules s ON s.id = o.schedule_id JOIN meetups m ON m.id = s.meetup_id`;

const paymentOf = (o: OrderRow): Payment => ({
  cash: o.cash,
  couponDiscount: o.coupon_discount,
  creditUsed: o.credit_used,
  price: o.price,
});
/** The refund for an order. A revoked coupon is worth nothing in any refund window. */
const refundOf = (o: OrderRow, percent: number) =>
  quoteRefund(
    { ...paymentOf(o), couponDiscount: o.coupon_revoked ? 0 : o.coupon_discount },
    percent
  );
const hasActiveOrder = (db: Db, user: User, scheduleId: string) =>
  one(
    db,
    "SELECT 1 FROM orders WHERE user_id = ? AND schedule_id = ? AND status = 'paid'",
    user.id,
    scheduleId
  ) !== undefined;

function toOrderView(o: OrderRow, penalties: readonly Penalty[], now: number): OrderView {
  const active = o.status === "paid" && o.starts_at > now && !o.checked_in;
  return {
    cancel: active ? refundOf(o, refundPercent(o.starts_at, now)) : null,
    cancelWarning: active ? cancelWarning(cancelPenalty(o.starts_at, now), penalties) : null,
    changeCredit: active && canChange(o.starts_at, now) ? changeCredit(paymentOf(o)) : null,
    id: o.id,
    meetupId: o.meetup_id,
    payment: paymentOf(o),
    refunded: o.refund_cash === null ? null : { cash: o.refund_cash, credit: o.refund_credit ?? 0 },
    regionId: o.region_id,
    scheduleId: o.schedule_id,
    scheduleState: o.schedule_state,
    startsAt: o.starts_at,
    status: o.status,
    title: o.title,
    venue: o.status === "paid" && o.schedule_state === "confirmed" ? o.venue : null,
  };
}

function loadOrder(db: Db, user: User, id: string): OrderRow {
  const row = one<OrderRow>(db, `${ORDER_SQL} WHERE o.id = ? AND o.user_id = ?`, id, user.id);
  if (!row) throw notFound("신청 내역을");
  return row;
}

export function listOrders(db: Db, user: User, now: number): OrderView[] {
  const penalties = loadPenalties(db, user.id);
  return all<OrderRow>(
    db,
    `${ORDER_SQL} WHERE o.user_id = ? ORDER BY o.created_at DESC, o.rowid DESC`,
    user.id
  ).map((o) => toOrderView(o, penalties, now));
}

export interface QuoteInput {
  couponId: string | null;
  scheduleId: string;
  useCredit: boolean;
}

export function quote(db: Db, user: User, input: QuoteInput, now: number): Payment {
  const s = loadSchedule(db, input.scheduleId, now);
  const coupon = input.couponId
    ? usableCoupons(loadCoupons(db, user.id, now), s.id, now).find((c) => c.id === input.couponId)
    : null;
  if (coupon === undefined) throw new ApiError(409, "coupon", "사용할 수 없는 쿠폰이에요.");
  return quotePayment(
    s.price[user.gender],
    coupon,
    input.useCredit ? creditBalance(db, user.id) : 0,
    s.listPrice[user.gender]
  );
}

export function createOrder(
  db: Db,
  user: User,
  input: QuoteInput & { consents: string[]; expectedCash: number },
  clock: () => number
): OrderView {
  if (!CONSENTS.every((c) => input.consents.includes(c.id)))
    throw new ApiError(400, "consent", "필수 동의사항을 확인해 주세요.");
  return transaction(db, () => {
    const now = clock();
    // A time limit can lie between the settlement of the request and this transaction.
    settle(db, now);
    const s = loadSchedule(db, input.scheduleId, now);
    const reason = blockReason(s, currentViewer(db, user), {
      alreadyApplied: hasActiveOrder(db, user, s.id),
      checked: checkedFacts(db, user.id),
      now,
      penalties: loadPenalties(db, user.id),
    });
    if (reason) throw new ApiError(409, reason, blockText(reason, s, user.gender));
    // The number of rounds is fixed at the start, so a request that waited must not add a person.
    if (loadDay(db, s.id).startedAt !== null)
      throw new ApiError(409, "started", BLOCK_MESSAGES.started);
    const payment = quote(db, user, input, now);
    // The price may change while the sheet is open, for example when the early bird ends.
    if (payment.cash !== input.expectedCash)
      throw new ApiError(409, "priceChanged", "결제 금액이 바뀌었어요. 다시 확인해 주세요.");
    const id = randomUUID();
    run(
      db,
      "INSERT INTO orders (id, user_id, schedule_id, price, coupon_discount, credit_used, cash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      id,
      user.id,
      s.id,
      payment.price,
      payment.couponDiscount,
      payment.creditUsed,
      payment.cash,
      now
    );
    // An offer that saved nothing stays with the member.
    if (input.couponId)
      run(
        db,
        "UPDATE coupons SET order_id = ? WHERE id = ? AND (schedule_id IS NULL OR ? > 0)",
        id,
        input.couponId,
        payment.couponDiscount
      );
    addCredit(db, user.id, -payment.creditUsed, { orderId: id }, now);
    run(db, "DELETE FROM waitlist WHERE user_id = ? AND schedule_id = ?", user.id, s.id);
    if (s.state === "confirmed") {
      notify(
        db,
        user.id,
        `${loadMeetup(db, s.meetupId).title} 모임이 확정됐어요. 내 신청에서 장소를 확인해 주세요.`,
        s.meetupId,
        now
      );
    }
    rewardInviter(db, user, id, now);
    return toOrderView(loadOrder(db, user, id), [], now);
  });
}

function rewardInviter(db: Db, user: User, orderId: string, now: number): void {
  const row = one<{ inviter: string }>(
    db,
    "UPDATE users SET invite_rewarded = 1 WHERE id = ? AND invited_by IS NOT NULL AND invite_rewarded = 0 RETURNING invited_by AS inviter",
    user.id
  );
  if (!row) return;
  giveCoupon(db, row.inviter, "친구 초대 감사 할인", INVITE_PERCENT, orderId);
  notify(
    db,
    row.inviter,
    `초대한 친구가 모임을 신청해서 ${INVITE_PERCENT}% 쿠폰을 드렸어요.`,
    null,
    now
  );
}

function refund(db: Db, orderId: string, status: OrderStatus, percent: number, now: number): void {
  // Read the order here: an earlier refund in the same settlement may have revoked its coupon.
  const o = one<OrderRow>(db, `${ORDER_SQL} WHERE o.id = ?`, orderId);
  if (!o) throw notFound("신청 내역을");
  const amount = refundOf(o, percent);
  run(
    db,
    "UPDATE orders SET status = ?, refund_cash = ?, refund_credit = ? WHERE id = ?",
    status,
    amount.cash,
    amount.credit,
    o.id
  );
  addCredit(db, o.user_id, amount.credit, { orderId: o.id }, now);
  if (amount.restoresCoupon) run(db, "UPDATE coupons SET order_id = NULL WHERE order_id = ?", o.id);
  if (percent === 100) {
    // The friend paid nothing in the end, so an unused reward goes back and can be earned again.
    const revoked = run(
      db,
      "DELETE FROM coupons WHERE earned_by_order = ? AND order_id IS NULL",
      o.id
    );
    // A reward already in use keeps its discount, but a later refund must not bring it back.
    run(db, "UPDATE coupons SET revoked = 1 WHERE earned_by_order = ?", o.id);
    if (revoked.changes > 0)
      run(db, "UPDATE users SET invite_rewarded = 0 WHERE id = ?", o.user_id);
  }
}

function requireActive(o: OrderRow, now: number): void {
  if (o.status !== "paid") throw new ApiError(409, "notActive", "이미 처리된 신청이에요.");
  // A request that waited for the database can be older than the start of the rounds.
  if (o.starts_at <= now || o.started_at !== null)
    throw new ApiError(409, "started", BLOCK_MESSAGES.started);
  if (o.checked_in) throw new ApiError(409, "checkedIn", "체크인한 뒤에는 취소할 수 없어요.");
}

/** Waiting members are told together. The first one to pay gets the seat. */
function announceSeat(db: Db, before: Schedule, gender: Gender, now: number): void {
  if (seatsLeft(before, gender) > 0) return;
  const title = loadMeetup(db, before.meetupId).title;
  for (const w of all<{ id: string }>(
    db,
    "SELECT w.user_id AS id FROM waitlist w JOIN users u ON u.id = w.user_id WHERE w.schedule_id = ? AND u.gender = ?",
    before.id,
    gender
  )) {
    notify(
      db,
      w.id,
      `${title}에 빈자리가 났어요. 먼저 결제한 분이 참여할 수 있어요.`,
      before.meetupId,
      now
    );
  }
}

export function cancelOrder(
  db: Db,
  user: User,
  id: string,
  expected: { cash: number; credit: number },
  now: number
): OrderView {
  return transaction(db, () => {
    const o = loadOrder(db, user, id);
    requireActive(o, now);
    const percent = refundPercent(o.starts_at, now);
    const amount = refundOf(o, percent);
    if (amount.cash !== expected.cash || amount.credit !== expected.credit) {
      throw new ApiError(409, "refundChanged", "환불 금액이 바뀌었어요. 다시 확인해 주세요.");
    }
    const before = loadSchedule(db, o.schedule_id, now);
    refund(db, o.id, "cancelled", percent, now);
    const penalty = cancelPenalty(o.starts_at, now);
    if (penalty)
      run(db, "INSERT INTO penalties (user_id, kind, at) VALUES (?, ?, ?)", user.id, penalty, now);
    announceSeat(db, before, user.gender, now);
    return toOrderView(loadOrder(db, user, id), [], now);
  });
}

export function changeOrder(
  db: Db,
  user: User,
  id: string,
  expected: { credit: number },
  now: number
): OrderView {
  return transaction(db, () => {
    const o = loadOrder(db, user, id);
    requireActive(o, now);
    if (!canChange(o.starts_at, now))
      throw new ApiError(409, "changeClosed", "모임 4일 전까지만 바꿀 수 있어요.");
    const credit = changeCredit(paymentOf(o));
    if (credit !== expected.credit)
      throw new ApiError(409, "refundChanged", "금액권이 바뀌었어요. 다시 확인해 주세요.");
    const before = loadSchedule(db, o.schedule_id, now);
    run(
      db,
      "UPDATE orders SET status = 'changed', refund_cash = 0, refund_credit = ? WHERE id = ?",
      credit,
      id
    );
    addCredit(db, user.id, credit, { orderId: id }, now);
    announceSeat(db, before, user.gender, now);
    return toOrderView(loadOrder(db, user, id), [], now);
  });
}

// --- Matching ------------------------------------------------------------

export function listMatches(db: Db, user: User, now: number): MatchSession[] {
  return all<{ id: string }>(
    db,
    `SELECT s.id FROM orders o JOIN schedules s ON s.id = o.schedule_id
    WHERE o.user_id = ? AND o.status = 'paid' ORDER BY s.starts_at DESC`,
    user.id
  ).map((r) => matchSession(db, user, r.id, now));
}

function matchSession(db: Db, user: User, scheduleId: string, now: number): MatchSession {
  if (!hasActiveOrder(db, user, scheduleId)) throw notFound("모임을");
  const s = loadSchedule(db, scheduleId, now);
  const meetup = loadMeetup(db, s.meetupId);
  const day = loadDay(db, scheduleId);
  const endsAt = meetupEnd(day);
  const picksOn = !hasRounds(day.programId);
  const phase = pickPhase(endsAt, now);
  const submitted =
    picksOn &&
    one(
      db,
      "SELECT 1 FROM pick_submissions WHERE schedule_id = ? AND user_id = ?",
      scheduleId,
      user.id
    ) !== undefined;
  // Everyone is hidden until the meetup ends.
  const people =
    phase === "upcoming" || !picksOn
      ? []
      : all<{
          birthYear: number;
          id: string;
          jobChecked: number;
          jobGroup: string;
          name: string;
          phone: string;
        }>(
          db,
          `SELECT u.id, u.name, u.phone, u.birth_year AS birthYear, u.job_group AS jobGroup, u.job_checked_at IS NOT NULL AS jobChecked
     FROM orders o JOIN users u ON u.id = o.user_id WHERE o.schedule_id = ? AND o.status = 'paid' AND u.gender != ? ORDER BY o.rowid`,
          scheduleId,
          user.gender
        );
  const picks = all<Pick>(
    db,
    'SELECT from_user AS "from", to_user AS "to" FROM picks WHERE schedule_id = ?',
    scheduleId
  );
  const matched = submitted ? mutualMatches(picks, user.id) : [];
  const result = (): MatchSession["result"] => {
    if (picksOn) return "picks";
    if (day.startedAt === null) return now >= endsAt ? "none" : "later";
    return now >= releaseAt(endsAt, day.leftAt) ? "open" : "later";
  };
  return {
    checkedIn: loadCheckIn(db, scheduleId, user.id) !== undefined,
    dayOpen: s.state === "confirmed" && now >= s.startsAt - DAY && now < endsAt,
    endsAt,
    people: people.map((p, i) => ({
      birthBand: birthBand(p.birthYear),
      contact: matched.includes(p.id) ? { name: p.name, phone: p.phone } : null,
      id: p.id,
      jobChecked: p.jobChecked === 1,
      jobGroup: p.jobGroup,
      picked: picks.some((k) => k.from === user.id && k.to === p.id),
      seat: i + 1,
    })),
    phase,
    result: result(),
    scheduleId,
    startsAt: s.startsAt,
    submitted,
    title: meetup.title,
  };
}

export function submitPicks(
  db: Db,
  user: User,
  scheduleId: string,
  ids: string[],
  now: number
): MatchSession {
  return transaction(db, () => {
    const session = matchSession(db, user, scheduleId, now);
    if (session.result !== "picks")
      throw new ApiError(409, "noPicks", "이 모임은 대화가 끝날 때 상대를 골라요.");
    if (session.phase !== "open")
      throw new ApiError(
        409,
        "pickClosed",
        "지금은 고를 수 없어요. 모임이 끝나고 24시간 동안 고를 수 있어요."
      );
    if (session.submitted) throw new ApiError(409, "alreadyPicked", "이미 선택을 보냈어요.");
    const unique = [...new Set(ids)];
    if (unique.length > MAX_PICKS)
      throw new ApiError(400, "tooMany", `최대 ${MAX_PICKS}명까지 고를 수 있어요.`);
    if (!unique.every((id) => session.people.some((p) => p.id === id)))
      throw new ApiError(400, "unknownPerson", "참여자를 다시 확인해 주세요.");
    run(db, "INSERT INTO pick_submissions VALUES (?, ?)", scheduleId, user.id);
    for (const id of unique) {
      run(db, "INSERT INTO picks VALUES (?, ?, ?)", scheduleId, user.id, id);
      if (
        one(
          db,
          "SELECT 1 FROM picks WHERE schedule_id = ? AND from_user = ? AND to_user = ?",
          scheduleId,
          id,
          user.id
        )
      ) {
        notify(db, id, `${session.title}에서 서로 고른 분이 있어요.`, null, now);
      }
    }
    return matchSession(db, user, scheduleId, now);
  });
}
