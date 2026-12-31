import {
  formatDateTime,
  formatLeft,
  GENDER_NAMES,
  parseCheckInText,
  roundLeft,
  type DayView,
} from "@hanbakwi/domain";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { TextInput, View } from "react-native";
import { Answers, Notes } from "@/components/Answers";
import { CodeScanner } from "@/components/CodeScanner";
import { Connect, Connected, Ended } from "@/components/Partner";
import { PersonQr } from "@/components/PersonQr";
import { Results } from "@/components/Results";
import { SignInGate } from "@/components/SignInGate";
import { Box, Button, colors, Screen, Sheet, Status, styles, T } from "@/components/ui";
import { api, errorMessage, useSession } from "@/lib/session";
import { useLeft, usePoll, useProfileVisible } from "@/lib/usePoll";

export default function DayScreen() {
  const { scheduleId } = useLocalSearchParams<{ scheduleId: string }>();
  const { me } = useSession();
  return (
    <SignInGate title="모임 화면">
      {/* Another member or meetup must not see the state of the previous one. */}
      <Day key={`${me?.id} ${scheduleId}`} scheduleId={scheduleId} />
    </SignInGate>
  );
}

const nextChange = (day: DayView) => day.round?.remainingMs ?? day.answers?.leftMs ?? null;

function Day({ scheduleId }: { scheduleId: string }) {
  const router = useRouter();
  const load = useCallback(() => api.day(scheduleId), [scheduleId]);
  const { act, active, close, error, reload, state } = usePoll(load, nextChange);
  const profileVisible = useProfileVisible(state, active);
  const day = state.answer?.data;
  const left = useLeft(state.answer, roundLeft);
  /** The round is over or unknown until the server answers again. */
  const unknown = !!day?.round && left === 0;
  if (!state.answer || !day)
    return (
      <Screen>
        <Status error={error} loading onRetry={reload} />
      </Screen>
    );
  return (
    <Screen>
      <View>
        <T tone="h1">{day.title}</T>
        <T tone="muted">{formatDateTime(day.startsAt)}</T>
        {day.venue && <T>장소: {day.venue}</T>}
      </View>
      {error && <T tone="warn">{error} 연결되면 화면이 다시 바뀌어요.</T>}
      {day.number !== null && (
        <Box>
          <T tone="muted">내 번호</T>
          <T tone="h1">
            {GENDER_NAMES[day.gender]} {day.number}번
          </T>
          {/* It stays without a network, so that the other person can scan it. */}
          {day.card && day.phase !== "ended" && day.phase !== "notStarted" && (
            <PersonQr value={day.card} />
          )}
        </Box>
      )}
      {day.late && day.phase !== "ended" && day.phase !== "notStarted" && (
        <T tone="warn">시작하고 5분이 지나 도착해서 지각으로 기록돼요.</T>
      )}
      {day.phase === "early" && <T>{formatDateTime(day.opensAt)}부터 체크인할 수 있어요.</T>}
      {day.phase === "checkIn" && (
        <CheckIn
          onSend={(code) => act(() => api.checkIn(scheduleId, code))}
          scheduleId={scheduleId}
        />
      )}
      {unknown && <T>지금 라운드를 확인하고 있어요.</T>}
      {!unknown && day.phase === "waiting" && <Waiting day={day} left={left} />}
      {!unknown && day.phase === "round" && day.round && (
        <>
          <Round day={day} left={left} />
          {day.connection ? (
            <Connected
              connection={day.connection}
              day={day}
              key={day.connection.id}
              onAction={(id, action) => {
                close(id);
                return act(() =>
                  action === "end"
                    ? api.endConnection(scheduleId, id)
                    : api.markWrong(scheduleId, id)
                );
              }}
              round={day.round}
              visible={profileVisible}
            />
          ) : day.connect ? (
            <Connect
              connect={day.connect}
              day={day}
              onConnect={(input) => act(() => api.connect(scheduleId, input))}
              round={day.round}
            />
          ) : (
            <Ended
              day={day}
              ended={day.ended}
              onWrong={(id) => act(() => api.markWrong(scheduleId, id))}
            />
          )}
        </>
      )}
      {day.phase === "notStarted" && (
        <T>운영자가 라운드를 시작하지 않은 채로 모임 시간이 끝났어요.</T>
      )}
      {day.phase === "ended" && (
        <>
          <T tone="h2">모임이 끝났어요</T>
          {!day.hasRounds ? (
            <Button
              label="매칭에서 고르기"
              onPress={() =>
                // The time makes each press a new request, also after the member changed the tab.
                router.dismissTo({
                  params: { at: String(Date.now()), tab: "past" },
                  pathname: "/matching",
                })
              }
            />
          ) : day.checkedInAt === null ? (
            <T>참여한 대화가 없어서 결과가 없어요.</T>
          ) : day.results ? (
            <>
              <Results answer={state.answer} reload={reload} results={day.results} />
              {day.results.people.length > 0 && (
                <Button
                  label="이번 모임 보고서 보기"
                  light
                  onPress={() => router.push({ params: { scheduleId }, pathname: "/report" })}
                />
              )}
            </>
          ) : (
            day.answers && (
              <T>
                {day.answers.confirmed
                  ? `${formatDateTime(day.answers.until)}에 결과를 볼 수 있어요.`
                  : `운영자가 퇴장을 확인하면 10분 뒤에 결과를 볼 수 있어요. 확인이 없으면 ${formatDateTime(day.answers.until)}에 공개돼요.`}
              </T>
            )
          )}
        </>
      )}
      {/* Always at this place, so that a new round or the end does not remove a draft. */}
      <Answers
        answers={day.answers}
        day={unknown ? { ...day, round: null } : day}
        onSend={(id, input) => act(() => api.sendAnswer(scheduleId, id, input))}
      />
      <Notes day={day} onDelete={(id) => act(() => api.deleteNote(scheduleId, id))} />
    </Screen>
  );
}

function CheckIn({
  onSend,
  scheduleId,
}: {
  onSend: (code: string) => Promise<unknown>;
  scheduleId: string;
}) {
  const [code, setCode] = useState("");
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(value: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSend(value);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setScanning(false);
      setBusy(false);
    }
  }

  return (
    <>
      <T tone="h2">도착하셨나요?</T>
      <T>현장 화면의 QR 코드를 찍거나, 아래에 숫자 6자리를 입력해 주세요.</T>
      <TextInput
        accessibilityLabel="체크인 코드 6자리"
        keyboardType="number-pad"
        maxLength={6}
        onChangeText={(text) => setCode(text.replace(/\D/g, ""))}
        placeholder="숫자 6자리"
        placeholderTextColor={colors.muted}
        style={styles.input}
        value={code}
      />
      {error && (
        <T accessibilityLiveRegion="polite" tone="warn">
          {error}
        </T>
      )}
      <T tone="muted">체크인한 뒤에는 신청을 취소할 수 없어요.</T>
      <Button
        disabled={busy || code.length !== 6}
        label="체크인하기"
        onPress={() => void send(code)}
      />
      <Button label="QR 코드 찍기" light onPress={() => setScanning(true)} />
      <Sheet onClose={() => setScanning(false)} open={scanning} title="QR 코드 찍기">
        {scanning && (
          <CodeScanner
            fallback="창을 닫고 숫자를 입력해도 체크인할 수 있어요."
            hint="현장 화면의 QR 코드를 비춰 주세요."
            read={(text) => {
              const found = parseCheckInText(text);
              if (!found) return "모임 체크인 코드가 아니에요.";
              if (found.scheduleId !== scheduleId) return "다른 모임의 코드예요.";
              void send(found.code);
              return null;
            }}
          />
        )}
      </Sheet>
    </>
  );
}

function Waiting({ day, left }: { day: DayView; left: number }) {
  if (!day.hasRounds)
    return (
      <>
        <T tone="h2">체크인했어요</T>
        <T>자리 안내를 따라 주세요. 즐거운 저녁 보내세요.</T>
      </>
    );
  if (!day.round || day.firstRound === null)
    return (
      <>
        <T tone="h2">체크인했어요</T>
        <T>운영자가 곧 첫 라운드를 시작해요. 이 화면을 열어 두고 기다려 주세요.</T>
      </>
    );
  if (day.firstRound > day.round.total)
    return <T>마지막 라운드가 진행 중이라 참여할 수 있는 대화가 없어요.</T>;
  return (
    <>
      <T tone="h2">{day.firstRound}라운드부터 참여해요</T>
      <T>
        {formatLeft(left)} 뒤에 {day.round.nextTable}번 테이블에 앉아 주세요.
      </T>
    </>
  );
}

function Round({ day, left }: { day: DayView; left: number }) {
  const { round } = day;
  if (!round) return null;
  const other = GENDER_NAMES[day.gender === "male" ? "female" : "male"];
  return (
    <Box>
      <View style={styles.between}>
        <T tone="h2">
          {round.current} / {round.total} 라운드
        </T>
        <T style={{ fontVariant: ["tabular-nums"] }} tone="h2">
          {formatLeft(left)}
        </T>
      </View>
      {day.connection ? (
        <T>
          <T tone="strong">
            {other} {day.connection.number}번
          </T>
          과 이야기하고 있어요.
        </T>
      ) : !day.connect ? null : round.partner === null ? (
        <T>
          이번 라운드는 상대가 없어서 쉬어요. <T tone="strong">{round.table}번 테이블</T>에서 기다려
          주세요.
        </T>
      ) : (
        <T>
          <T tone="strong">{round.table}번 테이블</T>에서{" "}
          <T tone="strong">
            {other} {round.partner}번
          </T>
          과 이야기해 주세요.
        </T>
      )}
      <T tone="muted">
        {round.nextTable === null
          ? "마지막 라운드예요."
          : round.nextTable === round.table
            ? "다음 라운드에도 이 테이블에 그대로 앉아 주세요."
            : `다음 라운드는 ${round.nextTable}번 테이블이에요.`}
      </T>
    </Box>
  );
}
