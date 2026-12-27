"use client";

import { formatWon, type OrderView } from "@hanbakwi/domain";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, errorMessage } from "./client";
import { Sheet } from "./Sheet";

export function OrderActions({ order }: { order: OrderView }) {
  const router = useRouter();
  const [open, setOpen] = useState<"cancel" | "change" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { cancel, changeCredit } = order;
  if (!cancel) return null;

  async function submit(action: () => Promise<unknown>, next?: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
      setOpen(null);
      if (next) router.push(next);
      router.refresh();
    } catch (e) {
      setError(errorMessage(e));
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="row">
      {changeCredit !== null && (
        <button className="button light" onClick={() => setOpen("change")} type="button">
          다른 모임으로 바꾸기
        </button>
      )}
      <button className="button light" onClick={() => setOpen("cancel")} type="button">
        신청 취소하기
      </button>
      {open === "cancel" && (
        <Sheet onClose={() => setOpen(null)} title="신청을 취소할까요?">
          <p>
            {cancel.percent > 0
              ? `지금 취소하면 ${cancel.percent}%를 돌려받아요.`
              : "지금 취소하면 환불되지 않아요."}
          </p>
          <dl className="bill">
            <dt>결제 취소</dt>
            <dd>{formatWon(cancel.cash)}</dd>
            <dt>금액권</dt>
            <dd>{formatWon(cancel.credit)}</dd>
            {cancel.restoresCoupon && (
              <>
                <dt>쿠폰</dt>
                <dd>다시 쓸 수 있어요</dd>
              </>
            )}
          </dl>
          {order.cancelWarning && <p className="warn">{order.cancelWarning}</p>}
          {error && (
            <p className="warn" role="alert">
              {error}
            </p>
          )}
          <button
            className="button wide"
            disabled={busy}
            onClick={() =>
              submit(() => api.cancelOrder(order.id, { cash: cancel.cash, credit: cancel.credit }))
            }
            type="button"
          >
            취소하기
          </button>
        </Sheet>
      )}
      {open === "change" && changeCredit !== null && (
        <Sheet onClose={() => setOpen(null)} title="다른 모임으로 바꿀까요?">
          <p>
            이 신청을 취소하고 결제 금액의 90%인 <strong>{formatWon(changeCredit)}</strong>을
            금액권으로 드려요. 금액권으로 새 모임을 신청해 주세요.
          </p>
          <p className="muted">
            금액권은 현금으로 돌려받을 수 없고, 사용한 쿠폰은 돌아오지 않아요.
          </p>
          {error && (
            <p className="warn" role="alert">
              {error}
            </p>
          )}
          <button
            className="button wide"
            disabled={busy}
            onClick={() =>
              submit(() => api.changeOrder(order.id, { credit: changeCredit }), "/meetups")
            }
            type="button"
          >
            금액권 받고 바꾸기
          </button>
        </Sheet>
      )}
    </div>
  );
}
