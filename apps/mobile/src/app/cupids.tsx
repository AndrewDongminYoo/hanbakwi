import {
  cupidLeft,
  DEMO_CHECK_NOTE,
  formatDateTime,
  GENDER_NAMES,
  jobLabel,
  oppositeGender,
  type CupidAnswer,
  type CupidPerson,
  type Cupids,
  type Moment,
  type ReceivedCupid,
  type SentCupid,
} from "@hanbakwi/domain";
import { useCallback, useState } from "react";
import { View } from "react-native";
import { Problem } from "@/components/Partner";
import { ProfileCard } from "@/components/ProfileCard";
import { SignInGate } from "@/components/SignInGate";
import { Box, Button, colors, Screen, Sheet, Status, T } from "@/components/ui";
import { api, errorMessage, useSession } from "@/lib/session";
import { useCupids } from "@/lib/useCupids";
import { useLeft } from "@/lib/usePoll";

export default function CupidsScreen() {
  const { me } = useSession();
  return (
    <SignInGate title="큐피드">
      {/* Another member must not see the contacts of the previous one. */}
      {me && <List key={me.id} other={GENDER_NAMES[oppositeGender(me.gender)]} />}
    </SignInGate>
  );
}

function List({ other }: { other: string }) {
  const { act, answer, error, reload } = useCupids();
  /** One change locks the buttons of all Cupids. */
  const [busy, setBusy] = useState(false);
  if (!answer)
    return (
      <Screen>
        <Status error={error} loading onRetry={reload} />
      </Screen>
    );

  async function change(request: () => Promise<Cupids>) {
    setBusy(true);
    try {
      await act(request);
    } finally {
      setBusy(false);
    }
  }

  const { received, sent } = answer.data;
  return (
    <Screen>
      {error && <T tone="warn">{error} 연결되면 화면이 다시 바뀌어요.</T>}
      <T tone="h2">받은 큐피드</T>
      {received.length === 0 && <T tone="muted">받은 큐피드가 없어요.</T>}
      {received.map((c) => (
        <Received
          answer={answer}
          busy={busy}
          cupid={c}
          key={c.id}
          onChange={change}
          other={other}
        />
      ))}
      <T tone="h2">보낸 큐피드</T>
      {sent.length === 0 && <T tone="muted">보낸 큐피드가 없어요.</T>}
      {sent.map((c) => (
        <Sent answer={answer} cupid={c} key={c.id} other={other} />
      ))}
      {received.length + sent.length > 0 && <T tone="muted">{DEMO_CHECK_NOTE}</T>}
    </Screen>
  );
}

/** The phone hides everything itself, because the next answer can be missing. */
function useCupidLeft(answer: CupidAnswer, leftMs: number): number {
  return useLeft(
    answer,
    useCallback((a: CupidAnswer, now: Moment) => cupidLeft(a, leftMs, now), [leftMs])
  );
}

function Heading({ other, person: p }: { other: string; person: CupidPerson }) {
  return (
    <View>
      <T tone="muted">{p.title}</T>
      <T tone="strong">
        {other} {p.number}번 · {p.birthBand} · {jobLabel(p)}
      </T>
      <T tone="muted">{formatDateTime(p.metAt)}에 만났어요</T>
    </View>
  );
}

function ContactCard({
  cupid: { contact, until },
  left,
}: {
  cupid: ReceivedCupid | SentCupid;
  left: number;
}) {
  return (
    <>
      <T tone="accent">큐피드가 이어졌어요.</T>
      {contact && left > 0 ? (
        <View style={{ backgroundColor: colors.soft, borderRadius: 12, gap: 2, padding: 14 }}>
          <T selectable tone="strong">
            {contact.name}
          </T>
          <T selectable>{contact.phone}</T>
          <T tone="muted">연락처는 {formatDateTime(until)}까지 볼 수 있어요.</T>
        </View>
      ) : (
        <T tone="muted">연락처를 볼 수 있는 7일이 지났어요.</T>
      )}
    </>
  );
}

const Unknown = () => <T>상태를 확인하고 있어요.</T>;

function Received({
  answer,
  busy,
  cupid: c,
  onChange,
  other,
}: {
  answer: CupidAnswer;
  busy: boolean;
  cupid: ReceivedCupid;
  onChange: (request: () => Promise<Cupids>) => Promise<void>;
  other: string;
}) {
  const left = useCupidLeft(answer, c.leftMs);
  const [asked, setAsked] = useState<"accept" | "decline" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  /** The sheets disappear with the buttons, also when another phone answered. */
  const live = c.state !== "accepted" && left > 0;
  const until = formatDateTime(c.until);

  function ask(action: "accept" | "decline") {
    setProblem(null);
    setAsked(action);
  }
  async function send(request: () => Promise<Cupids>) {
    setProblem(null);
    try {
      await onChange(request);
      setAsked(null);
    } catch (e) {
      setProblem(errorMessage(e));
    }
  }
  const close = () => {
    if (!busy) setAsked(null);
  };

  return (
    <Box>
      <Heading other={other} person={c.person} />
      {c.state === "accepted" ? (
        <ContactCard cupid={c} left={left} />
      ) : !live ? (
        <Unknown />
      ) : (
        <>
          <T>
            {c.state === "declined"
              ? "거절했어요."
              : `${other} ${c.person.number}번 분이 ${c.price / 10_000}만 원을 내고 큐피드를 보냈어요. 연락처를 꼭 알고 싶어 해요.`}
          </T>
          {c.profile && (
            <ProfileCard
              card={{
                ...c.profile,
                birthBand: c.person.birthBand,
                jobChecked: c.person.jobChecked,
                jobGroup: c.person.jobGroup,
              }}
            />
          )}
          <T tone="muted">{until}까지 답할 수 있어요.</T>
          <Button
            disabled={busy}
            label={c.state === "declined" ? "다시 생각해서 수락하기" : "수락하기"}
            onPress={() => ask("accept")}
          />
          {c.state === "open" && (
            <Button disabled={busy} label="거절하기" light onPress={() => ask("decline")} />
          )}
        </>
      )}
      <Sheet onClose={close} open={live && asked === "accept"} title="큐피드를 수락할까요?">
        <T>서로의 이름과 전화번호를 7일 동안 볼 수 있어요. 수락한 뒤에는 취소할 수 없어요.</T>
        <Problem>{problem}</Problem>
        <Button
          disabled={busy}
          label="수락하기"
          onPress={() => void send(() => api.acceptCupid(c.id))}
        />
      </Sheet>
      <Sheet
        onClose={close}
        open={live && c.state === "open" && asked === "decline"}
        title="큐피드를 거절할까요?"
      >
        <T>
          거절해도 상대에게 알리지 않아요. 상대가 낸 금액은 금액권으로 돌아가요. {until}까지는 다시
          수락할 수 있어요.
        </T>
        <Problem>{problem}</Problem>
        <Button
          disabled={busy}
          label="거절하기"
          onPress={() => void send(() => api.declineCupid(c.id))}
        />
      </Sheet>
    </Box>
  );
}

function Sent({
  answer,
  cupid: c,
  other,
}: {
  answer: CupidAnswer;
  cupid: SentCupid;
  other: string;
}) {
  const left = useCupidLeft(answer, c.leftMs);
  return (
    <Box>
      <Heading other={other} person={c.person} />
      {c.state === "accepted" ? (
        <ContactCard cupid={c} left={left} />
      ) : c.state === "returned" ? (
        <T>이번에는 이어지지 않았어요. 3만 원을 금액권으로 돌려드렸어요.</T>
      ) : left > 0 ? (
        <T>{formatDateTime(c.until)}까지 답을 기다리고 있어요.</T>
      ) : (
        <Unknown />
      )}
    </Box>
  );
}
