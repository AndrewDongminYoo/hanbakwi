"use client";

import {
  ApiError,
  bestCoupon,
  birthYearsLabel,
  blockText,
  checkMark,
  CONSENTS,
  couponLabel,
  DEMO_CHECK_NOTE,
  factNames,
  formatDateTime,
  formatWon,
  GENDER_NAMES,
  GENDERS,
  jobConditionText,
  requiredChecksText,
  seatsLabel,
  usableCoupons,
  type Me,
  type MeetupDetail,
  type Payment,
  type Roster,
  type ScheduleView,
} from "@hanbakwi/domain";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, errorMessage } from "./client";
import { Sheet } from "./Sheet";

type Open = "apply" | "login" | "roster" | null;

export function SchedulePanel({
  detail,
  initialId,
  me,
}: {
  detail: MeetupDetail;
  /** The date that a notification was about. */
  initialId?: string;
  me: Me | null;
}) {
  const router = useRouter();
  const { meetup, schedules } = detail;
  const [selectedId, setSelectedId] = useState(
    () =>
      (
        schedules.find((s) => s.id === initialId) ??
        schedules.find((s) => s.block === null) ??
        schedules[0]
      )?.id
  );
  const [open, setOpen] = useState<Open>(null);
  const [error, setError] = useState<string | null>(null);
  const selected = schedules.find((s) => s.id === selectedId);
  if (!selected)
    return (
      <aside className="panel">
        <p>지금 신청할 수 있는 일정이 없어요.</p>
      </aside>
    );

  async function toggleWaitlist(s: ScheduleView) {
    setError(null);
    try {
      await api.waitlistToggle(s.id, !s.waitlisted);
      router.refresh();
    } catch (e) {
      setError(errorMessage(e));
      router.refresh();
    }
  }

  return (
    <aside className="panel" id="schedules">
      <h2>일정 고르기</h2>
      <fieldset className="schedules">
        <legend className="sr-only">일정</legend>
        {schedules.map((s) => {
          const seats = seatsLabel(s.lowSeats);
          return (
            <label className="schedule" key={s.id}>
              <input
                checked={s.id === selected.id}
                name="schedule"
                onChange={() => {
                  setSelectedId(s.id);
                  setError(null);
                }}
                type="radio"
              />
              <strong>{formatDateTime(s.startsAt)}</strong>
              <SchedulePrice me={me} schedule={s} />
              <small>
                남 {birthYearsLabel(s.birthYears.male)} · 여 {birthYearsLabel(s.birthYears.female)}
              </small>
              {jobConditionText(s) && <small className="seats">{jobConditionText(s)}</small>}
              <small>{requiredChecksText(s, me?.gender ?? null)}</small>
              {s.earlyUntil && (
                <small className="accent">얼리버드 · {formatDateTime(s.earlyUntil)}까지</small>
              )}
              {seats && <small className="seats">{seats}</small>}
              {me && s.block && s.block !== "soldOut" && (
                <small className="warn">{blockText(s.block, s, me.gender)}</small>
              )}
            </label>
          );
        })}
      </fieldset>
      <button
        className="button light wide"
        onClick={() => setOpen(me ? "roster" : "login")}
        type="button"
      >
        참여자 구성 보기
      </button>
      {error && (
        <p className="warn" role="alert">
          {error}
        </p>
      )}
      {selected.block === "soldOut" ? (
        <button className="button wide" onClick={() => toggleWaitlist(selected)} type="button">
          {selected.waitlisted ? "대기 취소하기" : "대기 등록하기"}
        </button>
      ) : (
        <button
          className="button wide"
          disabled={selected.block !== null}
          onClick={() => setOpen(me ? "apply" : "login")}
          type="button"
        >
          신청하기
        </button>
      )}
      {selected.block === "checkRequired" && (
        <p className="demo">
          {factNames(selected.missingChecks)} 인증이 필요해요. 앱의 마이 → 인증에서 서류를 제출하고
          승인을 받으면 여기에서도 신청할 수 있어요.
        </p>
      )}
      {!me && <p className="muted">로그인하면 내 성별의 가격만 보여드려요.</p>}
      {open === "login" && (
        <Sheet onClose={() => setOpen(null)} title="로그인이 필요해요">
          <p>로그인하면 참여자 구성을 보고 모임을 신청할 수 있어요.</p>
          <Link className="button wide" href={`/login?next=/meetups/${meetup.id}`}>
            로그인하기
          </Link>
        </Sheet>
      )}
      {open === "roster" && <RosterSheet onClose={() => setOpen(null)} schedule={selected} />}
      {open === "apply" && me && (
        <ApplySheet
          me={me}
          onClose={() => {
            setOpen(null);
            router.refresh();
          }}
          schedule={selected}
          title={meetup.title}
        />
      )}
    </aside>
  );
}

function SchedulePrice({ me, schedule: s }: { me: Me | null; schedule: ScheduleView }) {
  if (!me)
    return (
      <span>
        남 {formatWon(s.price.male)} · 여 {formatWon(s.price.female)}
      </span>
    );
  const price = s.price[me.gender];
  const list = s.listPrice[me.gender];
  return (
    <span>
      {formatWon(price)} {price < list && <s>{formatWon(list)}</s>}
    </span>
  );
}

function RosterSheet({ onClose, schedule }: { onClose: () => void; schedule: ScheduleView }) {
  const [roster, setRoster] = useState<Roster | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.roster(schedule.id).then(setRoster, (e) => setError(errorMessage(e)));
  }, [schedule.id]);
  return (
    <Sheet onClose={onClose} title="참여자 구성">
      <p className="muted">{formatDateTime(schedule.startsAt)}</p>
      {error && <p className="warn">{error}</p>}
      {!roster && !error && <p>불러오고 있어요.</p>}
      {roster && (
        <>
          <div className="roster">
            {GENDERS.map((g) => {
              const people = roster.people.filter((p) => p.gender === g);
              return (
                <div key={g}>
                  <h3>
                    {GENDER_NAMES[g]} {people.length}명
                  </h3>
                  <ul>
                    {people.map((p, i) => (
                      <li key={i}>
                        <span className="muted">{p.birthBand}</span> {p.jobGroup}{" "}
                        <span className={p.jobChecked ? "accent" : "muted"}>
                          {checkMark(p.jobChecked)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
          <p className="hint">
            연령대와 직군만 공개해요. 명단은 {formatDateTime(roster.updatedAt)}에 갱신해서 지금 신청
            현황과 다를 수 있어요. 직군과 인증 여부는 지금 상태예요. {DEMO_CHECK_NOTE}
          </p>
        </>
      )}
    </Sheet>
  );
}

function ApplySheet({
  me,
  onClose,
  schedule,
  title,
}: {
  me: Me;
  onClose: () => void;
  schedule: ScheduleView;
  title: string;
}) {
  const router = useRouter();
  /** Undefined until the member chooses. */
  const [choice, setChoice] = useState<string | null>();
  const list = schedule.listPrice[me.gender];
  const coupons = usableCoupons(me.coupons, schedule.id, Date.now());
  const chosen = choice === null || coupons.some((c) => c.id === choice);
  const couponId =
    (chosen ? choice : bestCoupon(coupons, schedule.price[me.gender], list)?.id) ?? null;
  const [useCredit, setUseCredit] = useState(me.credit > 0);
  const [consents, setConsents] = useState<string[]>([]);
  const [quote, setQuote] = useState<Payment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    setQuote(null);
    api.quote({ couponId, scheduleId: schedule.id, useCredit }).then(
      (q) => {
        if (current) setQuote(q);
      },
      (e) => {
        if (!current) return;
        setError(errorMessage(e));
        if (e instanceof ApiError && e.code === "coupon") router.refresh();
      }
    );
    return () => {
      current = false;
    };
  }, [attempt, couponId, router, schedule.id, useCredit]);

  async function pay() {
    if (!quote) return;
    setBusy(true);
    setError(null);
    try {
      await api.createOrder({
        consents,
        couponId,
        expectedCash: quote.cash,
        scheduleId: schedule.id,
        useCredit,
      });
      setDone(true);
    } catch (e) {
      setError(errorMessage(e));
      setAttempt(attempt + 1);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <Sheet onClose={onClose} title="신청했어요">
        <p>{title}</p>
        <p>{formatDateTime(schedule.startsAt)}</p>
        <p className="muted">전날 저녁 8시에 진행이 확정되면 장소를 알려드려요.</p>
        <Link className="button wide" href="/mypage/orders">
          내 신청 보기
        </Link>
      </Sheet>
    );
  }
  const ready = consents.length === CONSENTS.length;
  return (
    <Sheet onClose={onClose} title="신청하기">
      <section className="box">
        <strong>{title}</strong>
        <p className="muted">{formatDateTime(schedule.startsAt)}</p>
        <dl className="bill">
          <dt>상품 금액</dt>
          <dd>{formatWon(list)}</dd>
          {quote && quote.price < list && (
            <>
              <dt>{schedule.earlyUntil ? "얼리버드" : "할인"}</dt>
              <dd className="accent">-{formatWon(list - quote.price)}</dd>
            </>
          )}
          {quote && quote.couponDiscount > 0 && (
            <>
              <dt>쿠폰</dt>
              <dd className="accent">-{formatWon(quote.couponDiscount)}</dd>
            </>
          )}
          {quote && quote.creditUsed > 0 && (
            <>
              <dt>금액권</dt>
              <dd className="accent">-{formatWon(quote.creditUsed)}</dd>
            </>
          )}
          <dt>결제할 금액</dt>
          <dd className="total">{quote ? formatWon(quote.cash) : "…"}</dd>
        </dl>
      </section>
      <section className="box">
        <h3>쿠폰과 금액권</h3>
        {coupons.length === 0 && <p className="muted">쓸 수 있는 쿠폰이 없어요.</p>}
        {coupons.length > 0 && (
          <select
            aria-label="쿠폰"
            className="input"
            onChange={(e) => setChoice(e.target.value || null)}
            value={couponId ?? ""}
          >
            <option value="">쿠폰 쓰지 않기</option>
            {coupons.map((c) => (
              <option key={c.id} value={c.id}>
                {couponLabel(c)}
              </option>
            ))}
          </select>
        )}
        {me.credit > 0 && (
          <label className="check">
            <input
              checked={useCredit}
              onChange={(e) => setUseCredit(e.target.checked)}
              type="checkbox"
            />{" "}
            금액권 {formatWon(me.credit)} 쓰기
          </label>
        )}
      </section>
      {CONSENTS.map((c) => (
        <section className="box" key={c.id}>
          <label className="check">
            <input
              checked={consents.includes(c.id)}
              onChange={(e) =>
                setConsents(
                  e.target.checked ? [...consents, c.id] : consents.filter((x) => x !== c.id)
                )
              }
              type="checkbox"
            />
            <strong>[필수] {c.title}</strong>
          </label>
          <details>
            <summary>내용 보기</summary>
            <ul>
              {c.body.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </details>
        </section>
      ))}
      <p className="hint">데모라서 실제로 결제되지 않아요.</p>
      {error && (
        <p className="warn" role="alert">
          {error}
        </p>
      )}
      <button
        className="button wide"
        disabled={!ready || !quote || busy}
        onClick={pay}
        type="button"
      >
        {ready ? `${quote ? formatWon(quote.cash) : ""} 결제하기` : "필수 동의사항을 확인해 주세요"}
      </button>
    </Sheet>
  );
}
