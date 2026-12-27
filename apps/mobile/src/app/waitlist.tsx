import { formatDateTime } from "@hanbakwi/domain";
import { useRouter } from "expo-router";
import { SignInGate } from "@/components/SignInGate";
import { Box, Button, Screen, Status, T } from "@/components/ui";
import { api } from "@/lib/session";
import { useLoad } from "@/lib/useLoad";

export default function Waitlist() {
  return (
    <SignInGate title="대기 등록">
      <List />
    </SignInGate>
  );
}

function List() {
  const router = useRouter();
  const { data, error, onRefresh, refreshing, reload } = useLoad(api.waitlist);
  return (
    <Screen onRefresh={onRefresh} refreshing={refreshing}>
      <T tone="muted">
        자리가 나면 기다리는 분들께 함께 알려드려요. 먼저 결제한 분이 참여할 수 있어요.
      </T>
      <Status
        empty={data?.length === 0 && "대기 등록한 모임이 없어요."}
        error={error}
        loading={!data}
        onRetry={reload}
      />
      {data?.map((w) => (
        <Box key={w.scheduleId}>
          <T tone="strong">{w.title}</T>
          <T tone="muted">{formatDateTime(w.startsAt)}</T>
          <T>{w.seatOpen ? "빈자리가 났어요." : "아직 자리가 없어요."}</T>
          <Button
            label="일정 보기"
            light
            onPress={() => router.push({ params: { id: w.meetupId }, pathname: "/meetup/[id]" })}
          />
        </Box>
      ))}
    </Screen>
  );
}
