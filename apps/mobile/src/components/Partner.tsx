import {
  GENDER_NAMES,
  parsePersonText,
  topicsFor,
  type ConnectInput,
  type DayRound,
  type DayView,
} from "@hanbakwi/domain";
import { useState } from "react";
import { TextInput, View } from "react-native";
import { errorMessage } from "@/lib/session";
import { isRefusal } from "@/lib/usePoll";
import { CodeScanner } from "./CodeScanner";
import { ProfileCard } from "./ProfileCard";
import { Box, Button, colors, Sheet, styles, T } from "./ui";

export const otherGender = (day: DayView) =>
  GENDER_NAMES[day.gender === "male" ? "female" : "male"];

export function Problem({ children }: { children: string | null }) {
  return (
    children && (
      <T accessibilityLiveRegion="polite" tone="warn">
        {children}
      </T>
    )
  );
}

/** Connects to the person at the table. The parent mounts it only while that is possible. */
export function Connect({
  connect,
  day,
  onConnect,
  round,
}: {
  connect: NonNullable<DayView["connect"]>;
  day: DayView;
  onConnect: (input: ConnectInput) => Promise<void>;
  round: DayRound;
}) {
  // The reason stays when the form starts again, for example because the round changed.
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <Box>
      <T tone="h2">상대와 연결하기</T>
      {/* An open form can have disappeared with the connection. */}
      {connect.last !== null && <T>방금 연결은 취소됐어요. 앞에 앉은 분과 다시 연결해 주세요.</T>}
      <T>한 분만 상대의 QR 코드를 찍거나 번호를 입력하면, 두 분이 함께 연결돼요.</T>
      <Problem>{problem}</Problem>
      {/* What was typed belongs to one round and one last connection, so a change clears it. */}
      <ConnectForm
        canType={connect.canType}
        key={`${round.current} ${connect.last}`}
        onProblem={setProblem}
        onSend={(target) => onConnect({ last: connect.last, round: round.current, target })}
        other={otherGender(day)}
        planned={round.partner}
      />
    </Box>
  );
}

function ConnectForm({
  canType,
  onProblem,
  onSend,
  other,
  planned,
}: {
  canType: boolean;
  onProblem: (text: string | null) => void;
  onSend: (target: ConnectInput["target"]) => Promise<void>;
  other: string;
  planned: number | null;
}) {
  const [typed, setTyped] = useState("");
  const [open, setOpen] = useState<"confirm" | "scan" | null>(null);
  const [busy, setBusy] = useState(false);
  /** Kept after a network failure, so that the same request can be sent again. */
  const [unsent, setUnsent] = useState<ConnectInput["target"] | null>(null);
  const number = Number(typed);

  async function send(target: ConnectInput["target"]) {
    if (busy) return;
    setBusy(true);
    setOpen(null);
    setUnsent(null);
    onProblem(null);
    try {
      await onSend(target);
    } catch (e) {
      onProblem(errorMessage(e));
      if (!isRefusal(e)) setUnsent(target);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {unsent && <Button disabled={busy} label="다시 시도하기" onPress={() => void send(unsent)} />}
      <Button
        disabled={busy}
        label="상대 QR 코드 찍기"
        light={!!unsent}
        onPress={() => setOpen("scan")}
      />
      {canType ? (
        <>
          <TextInput
            accessibilityLabel="상대의 번호"
            // The number on the screen and the one to send again must stay the same.
            editable={!busy}
            keyboardType="number-pad"
            maxLength={2}
            onChangeText={(text) => {
              setTyped(text.replace(/\D/g, ""));
              setUnsent(null);
            }}
            placeholder={`${other} 번호`}
            placeholderTextColor={colors.muted}
            style={styles.input}
            value={typed}
          />
          <Button
            disabled={busy || number === 0}
            label="번호로 연결하기"
            light
            onPress={() => (number === planned ? void send({ number }) : setOpen("confirm"))}
          />
        </>
      ) : (
        <T tone="muted">
          번호를 여러 번 잘못 입력해서, 이제 QR 코드로만 연결할 수 있어요. 상대가 내 번호를 입력하는
          것은 괜찮아요.
        </T>
      )}
      <Sheet onClose={() => setOpen(null)} open={open === "confirm"} title="번호를 확인해 주세요">
        <T>
          {planned === null
            ? `이번 라운드는 쉬는 차례예요. ${other} ${number}번과 연결할까요?`
            : `표에 있는 번호는 ${other} ${planned}번이에요. 그래도 ${number}번과 연결할까요?`}
        </T>
        <Button disabled={busy} label="연결하기" onPress={() => void send({ number })} />
      </Sheet>
      <Sheet onClose={() => setOpen(null)} open={open === "scan"} title="상대 QR 코드 찍기">
        {open === "scan" && (
          <CodeScanner
            fallback={
              canType
                ? "창을 닫고 상대의 번호를 입력해도 연결할 수 있어요."
                : "상대에게 내 QR 코드를 찍거나 내 번호를 입력해 달라고 해 주세요."
            }
            hint="상대의 화면에 있는 QR 코드를 비춰 주세요."
            read={(text) => {
              const card = parsePersonText(text);
              if (!card) return "참여자의 QR 코드가 아니에요.";
              void send({ card });
              return null;
            }}
          />
        )}
      </Sheet>
    </>
  );
}

type Action = "end" | "wrong";

/** The profile of the partner, only while `visible`. */
export function Connected({
  connection,
  day,
  onAction,
  round,
  visible,
}: {
  connection: NonNullable<DayView["connection"]>;
  day: DayView;
  onAction: (id: string, action: Action) => Promise<void>;
  round: DayRound;
  visible: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  /** Set from the first press. From then on the profile stays hidden. */
  const [action, setAction] = useState<Action | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function send(next: Action) {
    if (busy) return;
    setBusy(true);
    setConfirming(false);
    setAction(next);
    setProblem(null);
    try {
      await onAction(connection.id, next);
    } catch (e) {
      setProblem(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (action)
    return (
      <Box>
        <T>{action === "end" ? "대화를 마치고 있어요." : "연결을 취소하고 있어요."}</T>
        <Problem>{problem}</Problem>
        {problem && (
          <Button disabled={busy} label="다시 시도하기" onPress={() => void send(action)} />
        )}
      </Box>
    );
  const person = `${otherGender(day)} ${connection.number}번`;
  const how = connection.method === "scan" ? "QR 코드로" : "번호로";
  return (
    <>
      <View>
        <T tone="h2">{person}과 연결됐어요</T>
        <T tone="muted">
          {connection.byMe ? `내가 ${how} 연결했어요.` : `상대가 ${how} 연결했어요.`} 프로필은 이번
          라운드가 끝나면 사라져요.
        </T>
      </View>
      {visible ? <ProfileCard card={connection.profile} /> : <T>연결을 확인하고 있어요.</T>}
      <Box>
        <T tone="strong">이런 이야기는 어때요?</T>
        {topicsFor(round.current).map((topic) => (
          <T key={topic}>{topic}</T>
        ))}
      </Box>
      <Button label="다른 분이에요" light onPress={() => void send("wrong")} />
      <Button label="대화 마치기" light onPress={() => setConfirming(true)} />
      <Sheet onClose={() => setConfirming(false)} open={confirming} title="대화를 마칠까요?">
        <T>두 분 모두 프로필을 볼 수 없게 되고, 이번 라운드에는 다시 연결할 수 없어요.</T>
        <Button label="마치기" onPress={() => void send("end")} />
      </Sheet>
    </>
  );
}

/** After an early end. A wrong connection can still be corrected in this round. */
export function Ended({
  day,
  ended,
  onWrong,
}: {
  day: DayView;
  ended: DayView["ended"];
  onWrong: (id: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <Box>
      <T tone="strong">이번 라운드의 대화는 끝났어요.</T>
      {ended && (
        <>
          <T tone="muted">
            {otherGender(day)} {ended.number}번과 연결했어요. 앞에 앉은 분이 아니었다면 취소하고
            다른 분과 연결할 수 있어요. 이미 보낸 답도 함께 취소돼요.
          </T>
          <Problem>{problem}</Problem>
          <Button
            disabled={busy}
            label="방금 연결은 다른 분이었어요"
            light
            onPress={async () => {
              setBusy(true);
              setProblem(null);
              try {
                await onWrong(ended.id);
              } catch (e) {
                setProblem(errorMessage(e));
              } finally {
                setBusy(false);
              }
            }}
          />
        </>
      )}
    </Box>
  );
}
