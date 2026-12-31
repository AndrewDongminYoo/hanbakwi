import {
  ApiError,
  CUPID_PRICE,
  cupidPayment,
  formatWon,
  type CupidAction,
  type CupidInput,
  type Payment,
} from "@hanbakwi/domain";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { api, errorMessage, useSession } from "@/lib/session";
import { useCupidRequest } from "@/lib/useCupids";
import { isRefusal } from "@/lib/usePoll";
import { Problem } from "./Partner";
import { Bill, Button, Check, Sheet, T } from "./ui";

/** The server looks for an earlier send first, so a refusal says that there is none. A 401 says nothing. */
const provesNotSent = (e: unknown) => isRefusal(e) && !(e instanceof ApiError && e.status === 401);

/** The button and the sheet with the payment. It stays mounted for every value of `cupid`. */
export function SendCupid({
  connectionId,
  cupid,
  name,
  reload,
}: {
  connectionId: string;
  cupid: CupidAction;
  name: string;
  /** Loads the results again. */
  reload: () => void;
}) {
  const router = useRouter();
  const { me, refresh } = useSession();
  const request = useCupidRequest();
  const [open, setOpen] = useState(false);
  const [useCredit, setUseCredit] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Kept until the server says what happened. Until then only the same input can be sent. */
  const [unclear, setUnclear] = useState<{ input: CupidInput; payment: Payment } | null>(null);
  const credit = me?.credit ?? 0;
  const payment = unclear?.payment ?? cupidPayment(credit, useCredit);
  const arrived = cupid === "accepted" || cupid === "returned" || cupid === "waiting";

  /** The time for a new send is over. An unclear one keeps its retry, because it can have arrived. */
  const closed = cupid === null && !unclear;

  const loadMember = useCallback(() => void refresh().catch(() => undefined), [refresh]);
  const finish = useCallback(() => {
    setOpen(false);
    setUnclear(null);
    setError(null);
    loadMember();
    reload();
  }, [loadMember, reload]);

  // The response can be lost. Then the results tell that the Cupid arrived, but the list is still old.
  const settled = arrived && !busy && (open || unclear !== null);
  useEffect(() => {
    if (!settled) return;
    finish();
    void request("load", api.cupids).catch(() => undefined);
  }, [finish, request, settled]);
  // Somebody who sent one first makes an own one impossible.
  const refused = cupid === "received" && !busy && unclear !== null;
  useEffect(() => {
    if (refused) setUnclear(null);
  }, [refused]);

  function show() {
    if (!unclear) setError(null);
    setOpen(true);
    loadMember();
  }

  async function send() {
    if (busy) return;
    const input = unclear?.input ?? { connectionId, expectedCash: payment.cash, useCredit };
    setBusy(true);
    setError(null);
    setUnclear({ input, payment });
    try {
      await request("change", () => api.sendCupid(input));
      finish();
    } catch (e) {
      setError(errorMessage(e));
      if (provesNotSent(e)) {
        setUnclear(null);
        loadMember();
      }
      reload();
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {cupid === "possible" && <Button label="큐피드 보내기" light onPress={show} />}
      <Sheet
        onClose={() => {
          if (!busy) setOpen(false);
        }}
        open={open}
        title="큐피드 보내기"
      >
        <T tone="strong">{name}</T>
        {cupid === "received" ? (
          <>
            <T>이분이 큐피드를 보냈어요.</T>
            <Button
              disabled={busy}
              label="큐피드 보기"
              onPress={() => {
                setOpen(false);
                router.push("/cupids");
              }}
            />
          </>
        ) : closed ? (
          <T>큐피드를 보낼 수 있는 30일이 지났어요.</T>
        ) : (
          <>
            <Bill
              rows={[
                ["큐피드", formatWon(CUPID_PRICE)],
                payment.creditUsed > 0 && ["금액권", `-${formatWon(payment.creditUsed)}`],
                ["결제할 금액", formatWon(payment.cash)],
              ]}
            />
            {credit > 0 && !unclear && (
              <Check
                label={`금액권 ${formatWon(credit)} 쓰기`}
                on={useCredit}
                onPress={() => setUseCredit(!useCredit)}
              />
            )}
            <T>상대가 7일 안에 수락하면 서로의 이름과 전화번호를 7일 동안 볼 수 있어요.</T>
            <T>수락하지 않으면 7일 뒤에 3만 원을 모두 금액권으로 돌려드려요.</T>
            <T>답을 기다리는 동안 상대가 내 자기소개와 이상형을 볼 수 있어요.</T>
            <T>보낸 뒤에는 취소할 수 없고, 이 대화의 상대에게는 한 번만 보낼 수 있어요.</T>
            <T tone="muted">데모라서 실제로 결제되지 않아요.</T>
            <Problem>{error}</Problem>
            <Button
              disabled={busy}
              label={unclear && !busy ? "다시 시도하기" : "3만 원 내고 보내기"}
              onPress={() => void send()}
            />
          </>
        )}
      </Sheet>
    </>
  );
}
