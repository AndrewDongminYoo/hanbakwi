import { formatDateTime, formatWon, regionLabel, type OrderView } from "@hanbakwi/domain";
import type { Metadata } from "next";
import Link from "next/link";
import { Empty } from "@/components/Empty";
import { OrderActions } from "@/components/OrderActions";
import { listOrders } from "@/server/service";
import { memberContext } from "@/server/session";

export const metadata: Metadata = { title: "내 신청" };

function statusLabel(o: OrderView, now: number): string {
  if (o.status === "cancelled") return "취소했어요";
  if (o.status === "changed") return "금액권으로 바꿨어요";
  if (o.status === "meetupCancelled") return "모임이 취소됐어요";
  if (o.startsAt <= now) return "참여했어요";
  return o.scheduleState === "confirmed" ? "진행이 확정됐어요" : "신청했어요";
}

export default async function Page() {
  const { db, now, user } = await memberContext("/mypage/orders");
  const orders = listOrders(db, user, now);
  return (
    <div className="narrow">
      <h1>내 신청</h1>
      {orders.length === 0 && <Empty text="신청한 모임이 없어요." />}
      {orders.map((o) => (
        <article className="box" key={o.id}>
          <p className="accent">{statusLabel(o, now)}</p>
          <h2>
            <Link href={`/meetups/${o.meetupId}`}>{o.title}</Link>
          </h2>
          <p className="muted">
            {formatDateTime(o.startsAt)} · {regionLabel(o.regionId)}
          </p>
          {o.venue && <p>장소: {o.venue}</p>}
          <dl className="bill">
            <dt>결제 금액</dt>
            <dd>{formatWon(o.payment.cash)}</dd>
            {o.payment.couponDiscount > 0 && (
              <>
                <dt>쿠폰</dt>
                <dd>{formatWon(o.payment.couponDiscount)}</dd>
              </>
            )}
            {o.payment.creditUsed > 0 && (
              <>
                <dt>사용한 금액권</dt>
                <dd>{formatWon(o.payment.creditUsed)}</dd>
              </>
            )}
            {o.refunded && (
              <>
                <dt>환불</dt>
                <dd>{formatWon(o.refunded.cash)}</dd>
                <dt>돌려받은 금액권</dt>
                <dd>{formatWon(o.refunded.credit)}</dd>
              </>
            )}
          </dl>
          <OrderActions order={o} />
        </article>
      ))}
    </div>
  );
}
