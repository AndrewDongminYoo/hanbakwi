import { formatDateTime, formatWon, regionLabel, type OrderView } from "@hanbakwi/domain";
import { useRouter } from "expo-router";
import { useState } from "react";
import { SignInGate } from "@/components/SignInGate";
import { Bill, Box, Button, Screen, Sheet, Status, T } from "@/components/ui";
import { api, errorMessage } from "@/lib/session";
import { useLoad } from "@/lib/useLoad";

export default function Orders() {
  return (
    <SignInGate title="내 신청">
      <List />
    </SignInGate>
  );
}

function statusLabel(o: OrderView): string {
  if (o.status === "cancelled") return "취소했어요";
  if (o.status === "changed") return "금액권으로 바꿨어요";
  if (o.status === "meetupCancelled") return "모임이 취소됐어요";
  if (o.startsAt <= Date.now()) return "참여했어요";
  return o.scheduleState === "confirmed" ? "진행이 확정됐어요" : "신청했어요";
}

function List() {
  const router = useRouter();
  const { data, error, onRefresh, refreshing, reload } = useLoad(api.orders);
  const [open, setOpen] = useState<{ id: string; kind: "cancel" | "change" } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const order = data?.find((o) => o.id === open?.id);

  async function submit(action: () => Promise<unknown>, after?: () => void) {
    setBusy(true);
    setActionError(null);
    try {
      await action();
      setOpen(null);
      after?.();
    } catch (e) {
      setActionError(errorMessage(e));
    } finally {
      await reload();
      setBusy(false);
    }
  }
  const show = (id: string, kind: "cancel" | "change") => {
    setActionError(null);
    setOpen({ id, kind });
  };

  return (
    <Screen onRefresh={onRefresh} refreshing={refreshing}>
      <Status
        empty={data?.length === 0 && "신청한 모임이 없어요."}
        error={error}
        loading={!data}
        onRetry={reload}
      />
      {data?.map((o) => (
        <Box key={o.id}>
          <T tone="accent">{statusLabel(o)}</T>
          <T tone="h2">{o.title}</T>
          <T tone="muted">
            {formatDateTime(o.startsAt)} · {regionLabel(o.regionId)}
          </T>
          {o.venue && <T>장소: {o.venue}</T>}
          <Bill
            rows={[
              ["결제 금액", formatWon(o.payment.cash)],
              o.payment.couponDiscount > 0 && ["쿠폰", formatWon(o.payment.couponDiscount)],
              o.payment.creditUsed > 0 && ["사용한 금액권", formatWon(o.payment.creditUsed)],
              !!o.refunded && ["환불", formatWon(o.refunded.cash)],
              !!o.refunded && ["돌려받은 금액권", formatWon(o.refunded.credit)],
            ]}
          />
          {o.changeCredit !== null && (
            <Button label="다른 모임으로 바꾸기" light onPress={() => show(o.id, "change")} />
          )}
          {o.cancel && <Button label="신청 취소하기" light onPress={() => show(o.id, "cancel")} />}
        </Box>
      ))}
      <Sheet
        onClose={() => setOpen(null)}
        open={open?.kind === "cancel" && !!order?.cancel}
        title="신청을 취소할까요?"
      >
        {order?.cancel && (
          <>
            <T>
              {order.cancel.percent > 0
                ? `지금 취소하면 ${order.cancel.percent}%를 돌려받아요.`
                : "지금 취소하면 환불되지 않아요."}
            </T>
            <Bill
              rows={[
                ["결제 취소", formatWon(order.cancel.cash)],
                ["금액권", formatWon(order.cancel.credit)],
                order.cancel.restoresCoupon && ["쿠폰", "다시 쓸 수 있어요"],
              ]}
            />
            {order.cancelWarning && <T tone="warn">{order.cancelWarning}</T>}
            {actionError && <T tone="warn">{actionError}</T>}
            <Button
              disabled={busy}
              label="취소하기"
              onPress={() => {
                const c = order.cancel;
                if (c)
                  void submit(() => api.cancelOrder(order.id, { cash: c.cash, credit: c.credit }));
              }}
            />
          </>
        )}
      </Sheet>
      <Sheet
        onClose={() => setOpen(null)}
        open={open?.kind === "change" && order?.changeCredit != null}
        title="다른 모임으로 바꿀까요?"
      >
        {order && order.changeCredit !== null && (
          <>
            <T>
              이 신청을 취소하고 결제 금액의 90%인 {formatWon(order.changeCredit)}을 금액권으로
              드려요. 금액권으로 새 모임을 신청해 주세요.
            </T>
            <T tone="muted">금액권은 현금으로 돌려받을 수 없고, 사용한 쿠폰은 돌아오지 않아요.</T>
            {actionError && <T tone="warn">{actionError}</T>}
            <Button
              disabled={busy}
              label="금액권 받고 바꾸기"
              onPress={() => {
                const credit = order.changeCredit ?? 0;
                void submit(
                  () => api.changeOrder(order.id, { credit }),
                  () => router.dismissTo("/explore")
                );
              }}
            />
          </>
        )}
      </Sheet>
    </Screen>
  );
}
