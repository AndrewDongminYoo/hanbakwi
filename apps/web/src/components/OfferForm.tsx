"use client";

import {
  defaultOfferText,
  formatDate,
  formatWon,
  isOfferPercent,
  OFFER_MAX_PEOPLE,
  OFFER_PERCENT,
  OFFER_TEXT_MAX,
  offerPrice,
  type OfferDraft,
  type OfferResult,
} from "@hanbakwi/domain";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, errorMessage } from "./client";
import { Sheet } from "./Sheet";

export function OfferForm({ draft, inAdHours }: { draft: OfferDraft; inAdHours: boolean }) {
  const router = useRouter();
  const [percentInput, setPercentInput] = useState(String(OFFER_PERCENT.initial));
  /** Null while the text follows the percentage. */
  const [edited, setEdited] = useState<string | null>(null);
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(
    () => new Set(draft.recipients.slice(OFFER_MAX_PEOPLE).map((r) => r.id))
  );
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<OfferResult | null>(null);

  const { recipients, schedule } = draft;
  const percent = Number(percentInput);
  const valid = percentInput.trim() !== "" && isOfferPercent(percent);
  const maxPrice = offerPrice(draft.listPrice, valid ? percent : 0);
  const useless = valid && maxPrice >= draft.regularPrice;
  const onlyAfterEarlyBird = valid && !useless && maxPrice >= draft.currentPrice;
  const text =
    edited ?? defaultOfferText({ maxPrice, startsAt: schedule.startsAt, title: schedule.title });
  const chosen = recipients.filter((r) => !excluded.has(r.id));
  const tooMany = chosen.length > OFFER_MAX_PEOPLE;
  const ready =
    valid && !useless && text.trim() !== "" && chosen.length > 0 && !tooMany && inAdHours;

  function toggle(id: string) {
    const next = new Set(excluded);
    if (!next.delete(id)) next.add(id);
    setExcluded(next);
  }

  async function send() {
    setBusy(true);
    setError(null);
    try {
      setResult(
        await api.sendOffers({
          gender: draft.gender,
          percent,
          scheduleId: schedule.id,
          text,
          userIds: chosen.map((r) => r.id),
        })
      );
      router.refresh();
    } catch (x) {
      setError(errorMessage(x));
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  return (
    <form
      className="offer"
      onSubmit={(e) => {
        e.preventDefault();
        setConfirming(true);
      }}
    >
      <section>
        <h2>받을 사람 {chosen.length}명</h2>
        {draft.withoutConsent > 0 && (
          <p className="muted">혜택 알림에 동의하지 않은 {draft.withoutConsent}명은 제외했어요.</p>
        )}
        {recipients.length > OFFER_MAX_PEOPLE && (
          <p className={tooMany ? "warn" : "muted"}>
            한 번에 {OFFER_MAX_PEOPLE}명까지 보낼 수 있어서, 최근에 참여한 {OFFER_MAX_PEOPLE}명을
            먼저 골랐어요.
          </p>
        )}
        {recipients.length === 0 ? (
          <p className="box muted">지금 보낼 수 있는 예전 참여자가 없어요.</p>
        ) : (
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>
                    <span className="sr-only">선택</span>
                  </th>
                  <th>이름</th>
                  <th>연령대</th>
                  <th>최근 참여</th>
                  <th>기기</th>
                </tr>
              </thead>
              <tbody>
                {recipients.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <input
                        aria-label={`${r.name} 선택`}
                        checked={!excluded.has(r.id)}
                        onChange={() => toggle(r.id)}
                        type="checkbox"
                      />
                    </td>
                    <td>{r.name}</td>
                    <td>{r.birthBand}</td>
                    <td>{formatDate(r.lastAttendedAt)}</td>
                    <td>{r.hasDevice ? "있음" : "없음"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="offer-side">
        <h2>할인과 문구</h2>
        <label>
          할인율 (%)
          <input
            className="input"
            inputMode="numeric"
            max={OFFER_PERCENT.max}
            min={OFFER_PERCENT.min}
            onChange={(e) => setPercentInput(e.target.value)}
            step={1}
            type="number"
            value={percentInput}
          />
        </label>
        <dl className="bill">
          <dt>정가</dt>
          <dd>{formatWon(draft.listPrice)}</dd>
          <dt>지금 가격</dt>
          <dd>{formatWon(draft.currentPrice)}</dd>
          <dt>받는 사람이 낼 금액</dt>
          <dd className="total">{valid ? `${formatWon(maxPrice)} 이하` : "…"}</dd>
        </dl>
        {!valid && (
          <p className="warn">
            {OFFER_PERCENT.min}%부터 {OFFER_PERCENT.max}%까지 정수로 입력해 주세요.
          </p>
        )}
        {useless && (
          <p className="warn">
            지금도 {formatWon(draft.regularPrice)}이라 혜택이 없어요. 할인율을 높여 주세요.
          </p>
        )}
        {onlyAfterEarlyBird && (
          <p className="muted">
            얼리버드가 끝난 뒤부터 할인돼요. 지금은 얼리버드 가격이 더 저렴해요.
          </p>
        )}
        <label>
          문구
          <textarea
            className="input"
            maxLength={OFFER_TEXT_MAX}
            onChange={(e) => setEdited(e.target.value)}
            rows={5}
            value={text}
          />
        </label>
        <p className="muted">
          {text.length}/{OFFER_TEXT_MAX}자 · (광고) 표시와 수신 거부 방법은 자동으로 붙어요.
        </p>
        {edited !== null && (
          <button className="link" onClick={() => setEdited(null)} type="button">
            기본 문구로 되돌리기
          </button>
        )}
        {!inAdHours && (
          <p className="warn">광고 알림은 오전 8시부터 저녁 9시 전까지 보낼 수 있어요.</p>
        )}
        {error && (
          <p className="warn" role="alert">
            {error}
          </p>
        )}
        <button className="button wide" disabled={!ready} type="submit">
          보내기 전에 확인하기
        </button>
      </section>
      {confirming && (
        <Sheet onClose={() => setConfirming(false)} title={`${chosen.length}명에게 보낼까요?`}>
          <dl className="bill">
            <dt>받을 사람</dt>
            <dd>{chosen.length}명</dd>
            <dt>알림을 받을 기기가 있는 사람</dt>
            <dd>{chosen.filter((r) => r.hasDevice).length}명</dd>
            <dt>남은 자리 (선착순)</dt>
            <dd>{draft.freeSeats}자리</dd>
            <dt>낼 금액</dt>
            <dd className="total">{formatWon(maxPrice)} 이하</dd>
          </dl>
          <p className="demo offer-text">{text}</p>
          {!text.includes(formatWon(maxPrice)) && (
            <p className="warn">
              문구에 할인된 금액({formatWon(maxPrice)})이 없어요. 예전 금액이 남아 있지 않은지
              확인해 주세요.
            </p>
          )}
          <button className="button wide" disabled={busy} onClick={send} type="button">
            {busy ? "보내는 중이에요" : "보내기"}
          </button>
        </Sheet>
      )}
      {result && (
        <Sheet onClose={() => setResult(null)} title="할인을 보냈어요">
          <dl className="bill">
            <dt>제안</dt>
            <dd>{result.offered}명</dd>
            <dt>푸시 접수</dt>
            <dd>{result.accepted}명</dd>
            <dt>푸시 실패</dt>
            <dd>{result.failed}명</dd>
            <dt>기기 없음</dt>
            <dd>{result.noDevice}명</dd>
            {result.skipped > 0 && (
              <>
                <dt>그사이 조건이 바뀌어 제외</dt>
                <dd>{result.skipped}명</dd>
              </>
            )}
          </dl>
          <p className="muted">
            푸시 접수는 발송 서비스가 받았다는 뜻이에요. 휴대폰에 도착했는지는 알 수 없어요.
          </p>
        </Sheet>
      )}
    </form>
  );
}
