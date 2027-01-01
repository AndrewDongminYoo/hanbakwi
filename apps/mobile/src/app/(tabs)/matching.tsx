import {
  cupidLeft,
  DEMO_CHECK_NOTE,
  formatDateTime,
  jobLabel,
  MAX_PICKS,
  openCupids,
  PICK_WINDOW,
  type CupidAnswer,
  type MatchSession,
  type Moment,
} from "@hanbakwi/domain";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { SignInGate } from "@/components/SignInGate";
import { TopBar } from "@/components/TopBar";
import { Box, Button, Chip, colors, Screen, Sheet, Status, styles, T } from "@/components/ui";
import { api, errorMessage, useSession } from "@/lib/session";
import { useCupids } from "@/lib/useCupids";
import { useLoad } from "@/lib/useLoad";
import { useNow } from "@/lib/usePoll";

const TABS = [
  ["upcoming", "예정"],
  ["ongoing", "진행 중"],
  ["past", "지난 모임"],
] as const;
type Tab = (typeof TABS)[number][0];
const RELOAD_MS = 30_000;
const EMPTY: Record<Tab, string> = {
  ongoing: "진행 중인 모임이 없어요.",
  past: "참여한 모임이 없어요.",
  upcoming: "예정된 모임이 없어요.",
};

/** The result can open while the tab is on the screen. */
const awaitsResult = (s: MatchSession) => s.result === "later" && s.checkedIn;

function tabOf(s: MatchSession, now: number): Tab {
  if (now < s.startsAt) return "upcoming";
  return now < s.endsAt ? "ongoing" : "past";
}

export default function Matching() {
  return (
    <SignInGate title="매칭" top>
      <Sessions />
    </SignInGate>
  );
}

/** Until the first deadline. After it, this is about the next one. */
const firstDeadline = (answer: CupidAnswer, now: Moment) =>
  cupidLeft(answer, openCupids(answer, now)[0]?.leftMs ?? 0, now);

/** Without it, a member who does not read the notifications could miss the deadline. */
function OpenCupids() {
  const router = useRouter();
  const { answer } = useCupids();
  const now = useNow(answer, firstDeadline);
  const open = answer ? openCupids(answer, now) : [];
  const [first] = open;
  if (!first) return null;
  return (
    <Box>
      <T tone="h2">답을 기다리는 큐피드가 {open.length}개 있어요.</T>
      <T>{formatDateTime(first.until)}까지 답할 수 있어요.</T>
      <Button label="큐피드 보기" onPress={() => router.push("/cupids")} />
    </Box>
  );
}

function Sessions() {
  const { me } = useSession();
  const [tab, setTab] = useState<Tab>("past");
  const wanted = useLocalSearchParams<{ at?: string; tab?: string }>();
  useEffect(() => {
    if (wanted.tab === "past") setTab("past");
  }, [wanted.at, wanted.tab]);
  const { data, error, onRefresh, refreshing, reload, replace } = useLoad(api.matches);
  useFocusEffect(
    useCallback(() => {
      if (!data?.some(awaitsResult)) return;
      const timer = setInterval(() => {
        // Checked here, because nothing else runs when a meetup starts. The phase is from the
        // server, because a slow clock of the phone must not stop this after the end.
        const now = Date.now();
        const started = (s: MatchSession) => s.phase !== "upcoming" || s.startsAt <= now;
        if (data.some((s) => awaitsResult(s) && started(s))) void reload();
      }, RELOAD_MS);
      return () => clearInterval(timer);
    }, [data, reload])
  );
  const router = useRouter();
  const openDay = (scheduleId: string) =>
    router.push({ params: { scheduleId }, pathname: "/day/[scheduleId]" });
  const now = Date.now();
  const today = data?.filter((s) => s.dayOpen) ?? [];
  const sessions = data?.filter((s) => tabOf(s, now) === tab) ?? [];
  return (
    <Screen onRefresh={onRefresh} refreshing={refreshing} top>
      <TopBar>
        <T tone="h1">매칭</T>
      </TopBar>
      {/* Another member must not see the state of the previous one. */}
      <OpenCupids key={me?.id} />
      {today.map((s) => (
        <Box key={s.scheduleId}>
          <T tone="accent">곧 만나요</T>
          <T tone="h2">{s.title}</T>
          <T tone="muted">{formatDateTime(s.startsAt)}</T>
          <Button label="모임 화면 열기" onPress={() => openDay(s.scheduleId)} />
        </Box>
      ))}
      <View style={styles.wrap}>
        {TABS.map(([id, label]) => (
          <Chip key={id} label={label} on={tab === id} onPress={() => setTab(id)} />
        ))}
      </View>
      <Status
        empty={sessions.length === 0 && EMPTY[tab]}
        error={error}
        loading={!data}
        onRetry={reload}
      />
      {sessions.map((s) => (
        <Box key={s.scheduleId}>
          <T tone="h2">{s.title}</T>
          <T tone="muted">{formatDateTime(s.startsAt)}</T>
          {/* In every tab, because a slow clock of the phone must not hide the open forms. */}
          {(s.result === "open" || (s.result === "later" && s.phase !== "upcoming")) &&
            (!s.checkedIn ? (
              <T tone="muted">참여한 대화가 없어서 결과가 없어요.</T>
            ) : s.result === "open" ? (
              <>
                <T>결과가 공개됐어요.</T>
                <Button label="결과 보기" onPress={() => openDay(s.scheduleId)} />
              </>
            ) : (
              <>
                <T>
                  운영자가 퇴장을 확인하고 10분이 지나면 결과를 볼 수 있어요. 확인이 없으면 마지막
                  라운드가 끝나고 1시간 뒤에 공개돼요. 그때까지 답할 수 있어요.
                </T>
                <Button label="모임 화면 열기" light onPress={() => openDay(s.scheduleId)} />
              </>
            ))}
          {tab === "past" && s.result === "none" && (
            <T tone="muted">모임이 시작되지 않아서 결과가 없어요.</T>
          )}
          {tab === "past" && s.result === "picks" && (
            <Picks
              onDone={(next) =>
                replace((d) => d?.map((x) => (x.scheduleId === next.scheduleId ? next : x)) ?? null)
              }
              session={s}
            />
          )}
        </Box>
      ))}
    </Screen>
  );
}

function Picks({
  onDone,
  session: s,
}: {
  onDone: (s: MatchSession) => void;
  session: MatchSession;
}) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const matched = s.people.filter((p) => p.contact);
  const canPick = s.phase === "open" && !s.submitted;

  async function submit() {
    setBusy(true);
    try {
      onDone(await api.submitPicks(s.scheduleId, chosen));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  return (
    <View style={{ gap: 10 }}>
      {s.submitted &&
        (matched.length > 0 ? (
          matched.map((p) => (
            <View
              key={p.id}
              style={{ backgroundColor: colors.soft, borderRadius: 12, gap: 2, padding: 14 }}
            >
              <T tone="accent">서로 골랐어요</T>
              <T tone="strong">
                {p.seat}번 · {p.contact?.name}
              </T>
              <T selectable>{p.contact?.phone}</T>
            </View>
          ))
        ) : (
          <T>아직 서로 고른 분이 없어요. 상대가 나중에 고르면 여기에 보여요.</T>
        ))}
      {canPick && (
        <T>
          {formatDateTime(s.endsAt + PICK_WINDOW)}까지 최대 {MAX_PICKS}명을 고를 수 있어요. 서로
          고른 경우에만 이름과 연락처가 공개돼요.
        </T>
      )}
      {!canPick && !s.submitted && <T tone="muted">선택 기간이 끝났어요.</T>}
      {s.people.length > 0 && <T tone="muted">{DEMO_CHECK_NOTE}</T>}
      {s.people.map((p) => {
        const on = canPick ? chosen.includes(p.id) : p.picked;
        return (
          <Pressable
            accessibilityRole="checkbox"
            aria-checked={on}
            aria-disabled={!canPick || (!on && chosen.length >= MAX_PICKS)}
            disabled={!canPick || (!on && chosen.length >= MAX_PICKS)}
            key={p.id}
            onPress={() => setChosen(on ? chosen.filter((id) => id !== p.id) : [...chosen, p.id])}
            style={[
              styles.between,
              {
                borderColor: on ? colors.ink : colors.line,
                borderRadius: 12,
                borderWidth: on ? 2 : 1,
                minHeight: 56,
                paddingHorizontal: 14,
              },
            ]}
          >
            <T tone="strong">{p.seat}번</T>
            <T style={{ flex: 1 }} tone="muted">
              {p.birthBand} · {jobLabel(p)}
            </T>
            {on && <T tone="accent">골랐어요</T>}
          </Pressable>
        );
      })}
      {error && <T tone="warn">{error}</T>}
      {canPick && (
        <Button
          disabled={busy}
          label={chosen.length ? `${chosen.length}명에게 보내기` : "고르지 않고 마치기"}
          onPress={() => setConfirming(true)}
        />
      )}
      <Sheet
        onClose={() => setConfirming(false)}
        open={confirming}
        title={chosen.length ? "선택을 보낼까요?" : "고르지 않고 마칠까요?"}
      >
        <T>보낸 뒤에는 바꿀 수 없어요.</T>
        <Button disabled={busy} label={chosen.length ? "보내기" : "마치기"} onPress={submit} />
      </Sheet>
    </View>
  );
}
