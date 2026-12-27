import { CONSENTS, formatDateTime, formatWon, type Payment } from "@hanbakwi/domain";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { SignInGate } from "@/components/SignInGate";
import { Bill, Box, Button, Check, Chip, Screen, Status, styles, T } from "@/components/ui";
import { api, errorMessage, useSession } from "@/lib/session";
import { useLoad } from "@/lib/useLoad";

export default function Apply() {
  return (
    <SignInGate title="신청하기">
      <Form />
    </SignInGate>
  );
}

function Form() {
  const { meetupId, scheduleId } = useLocalSearchParams<{ meetupId: string; scheduleId: string }>();
  const router = useRouter();
  const { me, refresh } = useSession();
  const {
    data,
    error: loadError,
    reload,
  } = useLoad(useCallback(() => api.meetup(meetupId), [meetupId]));
  const [couponId, setCouponId] = useState(
    () =>
      me?.coupons.reduce<{ id: string; percent: number } | null>(
        (best, c) => (!best || c.percent > best.percent ? c : best),
        null
      )?.id ?? null
  );
  const [useCredit, setUseCredit] = useState((me?.credit ?? 0) > 0);
  const [consents, setConsents] = useState<string[]>([]);
  const [quote, setQuote] = useState<Payment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setQuote(null);
    api.quote({ couponId, scheduleId, useCredit }).then(
      (q) => {
        if (current) setQuote(q);
      },
      (e) => {
        if (current) setError(errorMessage(e));
      }
    );
    return () => {
      current = false;
    };
  }, [attempt, couponId, scheduleId, useCredit]);

  const schedule = data?.schedules.find((s) => s.id === scheduleId);
  if (!data || !me)
    return (
      <Screen>
        <Status error={loadError} loading onRetry={reload} />
      </Screen>
    );
  if (!schedule)
    return (
      <Screen>
        <Status
          empty="지금 신청할 수 없는 일정이에요."
          error={null}
          loading={false}
          onRetry={reload}
        />
      </Screen>
    );

  async function pay() {
    if (!quote) return;
    setBusy(true);
    setError(null);
    try {
      await api.createOrder({
        consents,
        couponId,
        expectedCash: quote.cash,
        scheduleId,
        useCredit,
      });
      await refresh();
      router.dismissTo("/orders");
    } catch (e) {
      setError(errorMessage(e));
      setAttempt(attempt + 1);
      void reload();
    } finally {
      setBusy(false);
    }
  }

  const list = schedule.listPrice[me.gender];
  const ready = consents.length === CONSENTS.length;
  const label = ready
    ? `${quote ? formatWon(quote.cash) : ""} 결제하기`
    : "필수 동의사항을 확인해 주세요";
  return (
    <Screen
      footer={
        <>
          {error && <T tone="warn">{error}</T>}
          <Button disabled={!ready || !quote || busy} label={label} onPress={pay} />
        </>
      }
    >
      <Box>
        <T tone="h2">{data.meetup.title}</T>
        <T tone="muted">{formatDateTime(schedule.startsAt)}</T>
        <Bill
          rows={[
            ["상품 금액", formatWon(list)],
            !!quote &&
              quote.price < list && [
                schedule.earlyUntil ? "얼리버드" : "할인",
                `-${formatWon(list - quote.price)}`,
              ],
            !!quote && quote.couponDiscount > 0 && ["쿠폰", `-${formatWon(quote.couponDiscount)}`],
            !!quote && quote.creditUsed > 0 && ["금액권", `-${formatWon(quote.creditUsed)}`],
            ["결제할 금액", quote ? formatWon(quote.cash) : "…"],
          ]}
        />
      </Box>
      <Box>
        <T tone="strong">쿠폰과 금액권</T>
        {me.coupons.length === 0 && <T tone="muted">쓸 수 있는 쿠폰이 없어요.</T>}
        <View style={styles.wrap}>
          {me.coupons.map((c) => (
            <Chip
              key={c.id}
              label={`${c.label} ${c.percent}%`}
              on={couponId === c.id}
              onPress={() => setCouponId(couponId === c.id ? null : c.id)}
            />
          ))}
        </View>
        {me.credit > 0 && (
          <Check
            label={`금액권 ${formatWon(me.credit)} 쓰기`}
            on={useCredit}
            onPress={() => setUseCredit(!useCredit)}
          />
        )}
      </Box>
      {CONSENTS.map((c) => (
        <Box key={c.id}>
          <Check
            label={`[필수] ${c.title}`}
            on={consents.includes(c.id)}
            onPress={() =>
              setConsents(
                consents.includes(c.id) ? consents.filter((x) => x !== c.id) : [...consents, c.id]
              )
            }
          />
          {c.body.map((line) => (
            <T key={line} tone="muted">
              {line}
            </T>
          ))}
        </Box>
      ))}
      <T tone="muted">데모라서 실제로 결제되지 않아요.</T>
    </Screen>
  );
}
