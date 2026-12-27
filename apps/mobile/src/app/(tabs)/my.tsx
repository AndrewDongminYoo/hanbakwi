import { formatDate, formatDateTime, formatWon, GENDER_NAMES } from "@hanbakwi/domain";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { TextInput, View } from "react-native";
import { SignInGate } from "@/components/SignInGate";
import { Bill, Box, Button, colors, NavRow, Screen, styles, T } from "@/components/ui";
import { api, errorMessage, useSession } from "@/lib/session";

export default function My() {
  return (
    <SignInGate title="마이" top>
      <Profile />
    </SignInGate>
  );
}

function Profile() {
  const { me, refresh, signOut } = useSession();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      refresh().catch((e) => setError(errorMessage(e)));
    }, [refresh])
  );
  if (!me) return null;

  async function register() {
    setError(null);
    try {
      await api.registerInvite(code);
      await refresh();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <Screen top>
      <View>
        <T tone="h1">{me.name}님</T>
        <T tone="muted">
          {me.birthYear}년생 · {GENDER_NAMES[me.gender]} · {me.jobGroup}
        </T>
      </View>
      {me.restriction.active && (
        <T tone="warn">
          {me.restriction.until
            ? `${formatDateTime(me.restriction.until)}까지 새로 신청할 수 없어요.`
            : "더 이상 모임을 신청할 수 없어요."}
        </T>
      )}
      <View>
        <NavRow href="/orders" label="내 신청" note="신청, 취소, 환불" />
        <NavRow href="/bookmarks" label="찜한 모임" />
        <NavRow href="/waitlist" label="대기 등록" />
        <NavRow href="/reviews" label="모임 후기" />
        <NavRow href="/faq" label="자주 묻는 질문" />
      </View>
      <T tone="h2">쿠폰과 금액권</T>
      <Box>
        <Bill rows={[["금액권", formatWon(me.credit)]]} />
        {me.coupons.length === 0 && <T tone="muted">쓸 수 있는 쿠폰이 없어요.</T>}
        {me.coupons.map((c) => (
          <Bill key={c.id} rows={[[c.label, `${c.percent}%`]]} />
        ))}
      </Box>
      <T tone="h2">친구 초대</T>
      <Box>
        <T>
          내 초대 코드{" "}
          <T selectable tone="strong">
            {me.inviteCode}
          </T>
        </T>
        <T tone="muted">
          친구가 코드를 등록하면 바로 20% 쿠폰을 받고, 친구가 처음 결제하면 나도 20% 쿠폰을 받아요.
        </T>
        {me.inviteUsed ? (
          <T tone="muted">초대 코드를 등록했어요.</T>
        ) : (
          <>
            <TextInput
              accessibilityLabel="친구의 초대 코드"
              autoCapitalize="characters"
              onChangeText={setCode}
              placeholder="친구의 초대 코드"
              placeholderTextColor={colors.muted}
              style={styles.input}
              value={code}
            />
            <Button disabled={!code.trim()} label="등록하기" light onPress={register} />
          </>
        )}
        {error && <T tone="warn">{error}</T>}
      </Box>
      <T tone="h2">알림</T>
      {me.notifications.length === 0 && <T tone="muted">새로운 알림이 없어요.</T>}
      {me.notifications.map((n) => (
        <Box key={n.id}>
          <T>{n.text}</T>
          <T tone="muted">{formatDate(n.createdAt)}</T>
        </Box>
      ))}
      <Button label="로그아웃" light onPress={signOut} />
    </Screen>
  );
}
