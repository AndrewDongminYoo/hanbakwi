import { couponLabel, formatDate, formatDateTime, formatWon, GENDER_NAMES } from "@hanbakwi/domain";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { AppState, Linking, Platform, Pressable, TextInput, View } from "react-native";
import { SignInGate } from "@/components/SignInGate";
import { Bill, Box, Button, Check, colors, NavRow, Screen, styles, T } from "@/components/ui";
import { hasPushPermission, meetupHref, requestPushPermission } from "@/lib/push";
import { api, errorMessage, registerPush, useSession } from "@/lib/session";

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
  const [consentError, setConsentError] = useState<string | null>(null);
  const [consentBusy, setConsentBusy] = useState(false);
  const [pushAllowed, setPushAllowed] = useState(true);
  const router = useRouter();
  useFocusEffect(
    useCallback(() => {
      refresh().catch((e) => setError(errorMessage(e)));
      const check = () =>
        void hasPushPermission().then(setPushAllowed, () => setPushAllowed(false));
      check();
      const subscription = AppState.addEventListener("change", check);
      return () => subscription.remove();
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

  const consented = me.adConsentAt !== null;
  async function askPermission(): Promise<"blocked" | "granted" | "refused"> {
    const answer = await requestPushPermission().catch(() => "refused" as const);
    setPushAllowed(answer === "granted");
    if (answer === "granted") await registerPush();
    return answer;
  }
  async function toggleConsent() {
    if (consentBusy) return;
    setConsentBusy(true);
    setConsentError(null);
    try {
      await api.setAdConsent(!consented);
      await refresh();
      if (!consented) await askPermission();
    } catch (e) {
      setConsentError(errorMessage(e));
    } finally {
      setConsentBusy(false);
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
        <NavRow href="/profile" label="내 프로필" note="자기소개, 이상형" />
        <NavRow href="/report" label="나의 매력 보고서" note="받은 첫인상과 매력" />
        <NavRow href="/cupids" label="큐피드" note="받은 큐피드와 보낸 큐피드" />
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
          <T key={c.id}>{couponLabel(c)}</T>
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
      <Box>
        <Check label="혜택 알림 받기" on={consented} onPress={toggleConsent} />
        <T tone="muted">
          예전에 참여한 분께 드리는 할인 소식을 보내요. 언제든 여기에서 끌 수 있어요.
        </T>
        {consented && !pushAllowed && (
          <>
            <T tone="muted">휴대폰 알림이 꺼져 있어서, 할인 소식은 이 화면에서만 볼 수 있어요.</T>
            {Platform.OS !== "web" && (
              <Button
                label="휴대폰 알림 켜기"
                light
                onPress={async () => {
                  if ((await askPermission()) === "blocked") await Linking.openSettings();
                }}
              />
            )}
          </>
        )}
        {consentError && <T tone="warn">{consentError}</T>}
      </Box>
      {me.notifications.length === 0 && <T tone="muted">새로운 알림이 없어요.</T>}
      {me.notifications.map(({ createdAt, id, meetupId, scheduleId, text }) => {
        const body = (
          <Box>
            <T>{text}</T>
            <T tone="muted">{formatDate(createdAt)}</T>
          </Box>
        );
        if (!meetupId) return <View key={id}>{body}</View>;
        return (
          <Pressable
            accessibilityRole="link"
            key={id}
            onPress={() => router.push(meetupHref({ meetupId, scheduleId }))}
          >
            {body}
          </Pressable>
        );
      })}
      <Button label="로그아웃" light onPress={signOut} />
    </Screen>
  );
}
