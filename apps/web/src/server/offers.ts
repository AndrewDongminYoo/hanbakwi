import { randomUUID } from "node:crypto";
import {
  ApiError,
  birthBand,
  blockReason,
  BRAND,
  canSendAds,
  confirmationDeadline,
  daysUntil,
  isAtRisk,
  isOfferPercent,
  OFFER_TEXT_MAX,
  offerPrice,
  pushExpiresAt,
  seatsLeft,
  shortGenders,
  type AdminSchedule,
  type Gender,
  type OfferCounts,
  type OfferDraft,
  type OfferInput,
  type OfferRecipient,
  type OfferResult,
  type Schedule,
} from "@hanbakwi/domain";
import { checkedFacts } from "./checks.ts";
import { transaction, type Db } from "./db.ts";
import type { PushMessage, SendPush } from "./push.ts";
import {
  all,
  loadMeetup,
  loadPenalties,
  loadSchedule,
  notify,
  one,
  run,
  SCHEDULE_SQL,
  toSchedule,
  type ScheduleRow,
} from "./service.ts";

const AD = "(광고)";
const OPT_OUT = "수신 거부: 마이 > 혜택 알림 받기";

function countOffers(db: Db, scheduleId: string): OfferCounts {
  const row = one<OfferCounts>(
    db,
    `SELECT count(*) AS offered, coalesce(sum(push = 'accepted'), 0) AS accepted,
    coalesce(sum(push = 'failed'), 0) AS failed, coalesce(sum(push = 'none'), 0) AS noDevice,
    coalesce(sum(EXISTS (SELECT 1 FROM orders o WHERE o.user_id = f.user_id AND o.schedule_id = f.schedule_id
      AND o.status = 'paid' AND o.created_at >= f.created_at)), 0) AS applied
    FROM offers f WHERE f.schedule_id = ?`,
    scheduleId
  );
  return row ?? { accepted: 0, applied: 0, failed: 0, noDevice: 0, offered: 0 };
}

function toAdminSchedule(db: Db, s: Schedule, now: number): AdminSchedule {
  return {
    capacity: s.capacity,
    daysLeft: daysUntil(s.startsAt, now),
    deadline: confirmationDeadline(s.startsAt),
    id: s.id,
    meetupId: s.meetupId,
    offers: countOffers(db, s.id),
    short: shortGenders(s),
    startsAt: s.startsAt,
    taken: s.taken,
    title: loadMeetup(db, s.meetupId).title,
  };
}

/** At risk now, or already helped by an offer and not settled yet. */
function isListed(db: Db, s: Schedule, now: number): boolean {
  if (isAtRisk(s, now)) return true;
  return (
    s.state === "open" &&
    now < confirmationDeadline(s.startsAt) &&
    countOffers(db, s.id).offered > 0
  );
}

export function listAtRisk(db: Db, now: number): AdminSchedule[] {
  return all<ScheduleRow>(
    db,
    `${SCHEDULE_SQL} WHERE s.state = 'open' AND s.starts_at > ? ORDER BY s.starts_at`,
    now
  )
    .map((row) => toSchedule(row, now))
    .filter((s) => isListed(db, s, now))
    .map((s) => toAdminSchedule(db, s, now));
}

/** People who attended before and could apply now, whether or not they agreed to advertising. */
function candidates(db: Db, s: Schedule, gender: Gender, now: number) {
  return all<{
    birthYear: number;
    consent: number;
    hasDevice: number;
    id: string;
    jobGroup: string;
    lastAttendedAt: number;
    name: string;
  }>(
    db,
    `SELECT u.id, u.name, u.birth_year AS birthYear, u.job_group AS jobGroup, u.ad_consent_at IS NOT NULL AS consent,
      max(s.starts_at) AS lastAttendedAt,
      EXISTS (SELECT 1 FROM push_tokens t JOIN sessions n ON n.token_hash = t.session_hash
        WHERE t.user_id = u.id AND n.expires_at > ?) AS hasDevice
    FROM users u
    JOIN orders o ON o.user_id = u.id AND o.status = 'paid'
    JOIN schedules s ON s.id = o.schedule_id AND s.state = 'confirmed'
    JOIN meetups m ON m.id = s.meetup_id
    WHERE u.gender = ? AND s.starts_at + m.duration_minutes * 60000 <= ?
      AND NOT EXISTS (SELECT 1 FROM offers f WHERE f.user_id = u.id AND f.schedule_id = ?)
    GROUP BY u.id ORDER BY lastAttendedAt DESC, u.id`,
    now,
    gender,
    now,
    s.id
  ).filter((u) => {
    const applied = one(
      db,
      "SELECT 1 FROM orders WHERE user_id = ? AND schedule_id = ? AND status = 'paid'",
      u.id,
      s.id
    );
    return (
      blockReason(
        s,
        { birthYear: u.birthYear, gender, jobGroup: u.jobGroup },
        {
          alreadyApplied: applied !== undefined,
          checked: checkedFacts(db, u.id),
          now,
          penalties: loadPenalties(db, u.id),
        }
      ) === null
    );
  });
}

/** At the start time the early bird is over, so this is the price without it. */
const regularPrice = (db: Db, s: Schedule, gender: Gender) =>
  loadSchedule(db, s.id, s.startsAt).price[gender];

export function offerDraft(db: Db, scheduleId: string, gender: Gender, now: number): OfferDraft {
  const s = loadSchedule(db, scheduleId, now);
  if (!isListed(db, s, now))
    throw new ApiError(409, "notAtRisk", "지금은 할인을 보낼 수 없는 일정이에요.");
  if (!shortGenders(s).includes(gender))
    throw new ApiError(409, "notShort", "인원이 부족하지 않은 성별이에요.");
  const people = candidates(db, s, gender, now);
  const recipients = people
    .filter((u) => u.consent)
    .map((u): OfferRecipient => ({
      birthBand: birthBand(u.birthYear),
      hasDevice: u.hasDevice === 1,
      id: u.id,
      lastAttendedAt: u.lastAttendedAt,
      name: u.name,
    }));
  return {
    currentPrice: s.price[gender],
    freeSeats: seatsLeft(s, gender),
    gender,
    listPrice: s.listPrice[gender],
    recipients,
    regularPrice: regularPrice(db, s, gender),
    schedule: toAdminSchedule(db, s, now),
    withoutConsent: people.length - recipients.length,
  };
}

interface Created {
  id: string;
  tokens: string[];
}

function createOffers(db: Db, input: OfferInput, text: string, now: number) {
  const wanted = new Set(input.userIds);
  return transaction(db, () => {
    const draft = offerDraft(db, input.scheduleId, input.gender, now);
    if (offerPrice(draft.listPrice, input.percent) >= draft.regularPrice)
      throw new ApiError(
        409,
        "noDiscount",
        "지금 할인가보다 저렴하지 않아요. 할인율을 높여 주세요."
      );
    const { deadline, id: scheduleId, meetupId, title } = draft.schedule;
    const created = draft.recipients
      .filter((r) => wanted.has(r.id))
      .map((r): Created => {
        const [id, couponId] = [randomUUID(), randomUUID()];
        const tokens = all<{ token: string }>(
          db,
          `SELECT t.token FROM push_tokens t JOIN sessions n ON n.token_hash = t.session_hash
          WHERE t.user_id = ? AND n.expires_at > ?`,
          r.id,
          now
        ).map((t) => t.token);
        run(
          db,
          "INSERT INTO coupons (id, user_id, label, percent, schedule_id, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
          couponId,
          r.id,
          `${title} 혜택`,
          input.percent,
          scheduleId,
          deadline
        );
        // Starts as failed: a crash before the answer must not look like a success.
        run(
          db,
          "INSERT INTO offers (id, schedule_id, user_id, coupon_id, created_at, push) VALUES (?, ?, ?, ?, ?, ?)",
          id,
          scheduleId,
          r.id,
          couponId,
          now,
          tokens.length > 0 ? "failed" : "none"
        );
        notify(db, r.id, `${AD} ${text}\n${OPT_OUT}`, meetupId, now, scheduleId);
        return { id, tokens };
      });
    return { created, deadline, meetupId, skipped: wanted.size - created.length };
  });
}

/** Creates the offers first and sends the push after the commit, so a push failure undoes nothing. */
export async function sendOffers(
  db: Db,
  input: OfferInput,
  now: number,
  send: SendPush
): Promise<OfferResult> {
  const text = input.text.trim();
  if (!isOfferPercent(input.percent))
    throw new ApiError(400, "percent", "할인율은 5%부터 50%까지 정수로 입력해 주세요.");
  if (!text || text.length > OFFER_TEXT_MAX)
    throw new ApiError(400, "offerText", `문구를 ${OFFER_TEXT_MAX}자 이내로 입력해 주세요.`);
  if (!canSendAds(now))
    throw new ApiError(409, "adHours", "광고 알림은 오전 8시부터 저녁 9시 전까지 보낼 수 있어요.");
  const { created, deadline, meetupId, skipped } = createOffers(db, input, text, now);
  const messages = created.flatMap((offer) =>
    offer.tokens.map((to) => ({
      message: {
        body: `${text}\n${OPT_OUT}`,
        channelId: "offers",
        data: { meetupId, scheduleId: input.scheduleId },
        expiration: Math.floor(pushExpiresAt(now, deadline) / 1000),
        priority: "high",
        title: `${AD} ${BRAND}`,
        to,
      } satisfies PushMessage,
      offerId: offer.id,
    }))
  );
  const results = await send(messages.map((m) => m.message));
  const accepted = new Set<string>();
  for (const [i, { message, offerId }] of messages.entries()) {
    if (results[i] === "accepted") accepted.add(offerId);
    if (results[i] === "unregistered")
      run(db, "DELETE FROM push_tokens WHERE token = ?", message.to);
  }
  for (const id of accepted) run(db, "UPDATE offers SET push = 'accepted' WHERE id = ?", id);
  const noDevice = created.filter((offer) => offer.tokens.length === 0).length;
  return {
    accepted: accepted.size,
    failed: created.length - noDevice - accepted.size,
    noDevice,
    offered: created.length,
    skipped,
  };
}
