import {
  answerError,
  ApiError,
  cleanText,
  formatDateTime,
  IMPRESSION_GROUPS,
  impressionsAbout,
  MAX_IMPRESSIONS,
  NOTE_LIMIT,
  oppositeGender,
  profileLength,
  provesNotSaved,
  type AnswerInput,
  type Choice,
  type DayView,
  type ImpressionId,
} from "@hanbakwi/domain";
import { useEffect, useState } from "react";
import { TextInput, View } from "react-native";
import { errorMessage } from "@/lib/session";
import { otherGender, Problem } from "./Partner";
import { Box, Button, Chip, colors, Sheet, styles, T } from "./ui";

type Talk = NonNullable<DayView["answers"]>["talks"][number];
type Failure = { label: string; notSaved: boolean; text: string };

const CHOICES: ReadonlyArray<{ id: Choice; text: string }> = [
  { id: "yes", text: "다시 만나고 싶어요" },
  { id: "no", text: "여기까지 할게요" },
  { id: "neverMet", text: "만난 적 없는 분이에요" },
];

const nameOf = (day: DayView, c: { number: number; round: number }) =>
  `${c.round}라운드 · ${otherGender(day)} ${c.number}번`;

/** The deadline can change while a form is open, so the form shows it too. */
const deadlineOf = ({ confirmed, until }: NonNullable<DayView["answers"]>) =>
  confirmed
    ? `${formatDateTime(until)}에 마감돼요.`
    : `운영자가 퇴장을 확인하면 10분 뒤에 마감돼요. 확인이 없으면 ${formatDateTime(until)}에 마감돼요.`;

const isNotSaved = (e: unknown) => e instanceof ApiError && provesNotSaved(e.code);

/**
 * The conversations that are over. The next partner can see this screen, so
 * what the member chose or wrote is only in a sheet that the member opens.
 */
export function Answers({
  answers,
  day,
  onSend,
}: {
  answers: DayView["answers"];
  day: DayView;
  onSend: (id: string, input: AnswerInput) => Promise<void>;
}) {
  // Here and not in the form, because the form can disappear with the answer of the server.
  const [failures, setFailures] = useState<Record<string, Failure>>({});
  const talks = [...(answers?.talks ?? [])].reverse();
  const shown = Object.entries(failures).map(([id, f]) => (
    <Problem key={id}>{`${f.label}: ${f.text}`}</Problem>
  ));
  // The answer arrived, but its response was lost. Then nothing failed. It is
  // removed and not only hidden, because the conversation leaves the list after a wrong mark.
  useEffect(() => {
    const arrived = new Set(day.sent.map((c) => c.id));
    const left = Object.entries(failures).filter(([id, f]) => f.notSaved || !arrived.has(id));
    if (left.length < Object.keys(failures).length) setFailures(Object.fromEntries(left));
  }, [day.sent, failures]);
  // The results have the same conversations with the same mark. Only the ones
  // that the member answered with "만난 적 없는 분이에요" are not there.
  const inResults = new Set(
    shown.length === 0 ? day.results?.people.map((person) => person.id) : undefined
  );
  const sent = day.sent.filter((c) => !inResults.has(c.id)).reverse();
  if (!answers || talks.length === 0)
    return (
      <>
        {shown}
        {/* Without the forms, it still tells which answers arrived before the release. */}
        {sent.length > 0 && (
          <Box>
            <T tone="h2">보낸 답</T>
            {sent.map((c) => (
              <View key={c.id} style={{ gap: 8 }}>
                <T tone="strong">{nameOf(day, c)}</T>
                <Sent />
              </View>
            ))}
          </Box>
        )}
      </>
    );

  async function send(talk: Talk, input: AnswerInput) {
    setFailures(({ [talk.id]: _, ...others }) => others);
    try {
      await onSend(talk.id, input);
    } catch (e) {
      const failure = { label: nameOf(day, talk), notSaved: isNotSaved(e), text: errorMessage(e) };
      setFailures((all) => ({ ...all, [talk.id]: failure }));
      throw e;
    }
  }

  return (
    <Box>
      <T tone="h2">대화는 어땠어요?</T>
      <T tone="muted">{deadlineOf(answers)} 답하지 않으면 선택하지 않은 것으로 처리돼요.</T>
      {shown}
      {talks.map((talk) => (
        <View key={talk.id} style={{ gap: 8 }}>
          <T tone="strong">{nameOf(day, talk)}</T>
          {talk.answered ? (
            <Sent />
          ) : (
            <OpenTalk
              day={day}
              deadline={deadlineOf(answers)}
              name={nameOf(day, talk)}
              onSend={(input) => send(talk, input)}
              problem={failures[talk.id]?.text ?? null}
            />
          )}
        </View>
      ))}
    </Box>
  );
}

const Sent = () => (
  <T accessibilityLiveRegion="polite" tone="accent">
    답을 보냈어요
  </T>
);

/** Holds the draft, because a closed sheet forgets its content. */
function OpenTalk({
  day,
  deadline,
  name,
  onSend,
  problem,
}: {
  day: DayView;
  deadline: string;
  name: string;
  onSend: (input: AnswerInput) => Promise<void>;
  problem: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [impressions, setImpressions] = useState<ImpressionId[]>([]);
  const [note, setNote] = useState("");
  /** Kept until the server says that nothing was saved. Until then only the same input can be sent. */
  const [sent, setSent] = useState<AnswerInput | null>(null);
  const locked = sent !== null;
  const about = oppositeGender(day.gender);
  const input: AnswerInput | null =
    choice &&
    (choice === "neverMet"
      ? { choice, impressions: [], note: "" }
      : { choice, impressions, note: cleanText(note) });
  const invalid = input && answerError(input, about);
  const { round } = day;
  const visibility =
    choice === "neverMet"
      ? "이렇게 답한 것은 상대에게 알리지 않아요."
      : "결과가 공개되면 상대가 선택, 첫인상과 매력을 볼 수 있어요.";

  async function send(next: AnswerInput) {
    if (busy) return;
    setBusy(true);
    setConfirming(false);
    setSent(next);
    try {
      await onSend(next);
    } catch (e) {
      if (isNotSaved(e)) setSent(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button label="답하기" light onPress={() => setOpen(true)} />
      <Sheet
        onClose={() => {
          setOpen(false);
          setConfirming(false);
        }}
        open={open}
        title={`${name}에 대한 답`}
      >
        {round && round.table !== null && (
          <T accessibilityLiveRegion="polite" tone="accent">
            지금은 {round.current}라운드예요. {round.table}번 테이블에서 만나요.
          </T>
        )}
        <T accessibilityLiveRegion="polite" tone="muted">
          {deadline}
        </T>
        {confirming && input ? (
          <>
            <T tone="strong">답을 보낼까요?</T>
            <T>
              보낸 뒤에는 바꿀 수 없어요.{" "}
              {input.choice === "neverMet"
                ? visibility
                : "결과가 공개되면 상대가 내 선택, 첫인상과 매력을 볼 수 있어요. 메모는 나만 볼 수 있어요."}
            </T>
            <Button disabled={busy} label="보내기" onPress={() => void send(input)} />
            <Button label="돌아가기" light onPress={() => setConfirming(false)} />
          </>
        ) : (
          <>
            <View style={styles.wrap}>
              {CHOICES.map((c) => (
                <Chip
                  disabled={locked}
                  key={c.id}
                  label={c.text}
                  on={choice === c.id}
                  onPress={() => setChoice(c.id)}
                />
              ))}
            </View>
            <T tone="muted">{visibility}</T>
            {choice !== "neverMet" && (
              <>
                {IMPRESSION_GROUPS.map((group) => {
                  const phrases = impressionsAbout(about, group.id);
                  const full =
                    phrases.filter((p) => impressions.includes(p.id)).length >= MAX_IMPRESSIONS;
                  return (
                    <View key={group.id} style={{ gap: 8 }}>
                      <T tone="strong">
                        {group.name} (최대 {MAX_IMPRESSIONS}개)
                      </T>
                      <View style={styles.wrap}>
                        {phrases.map(({ id, now }) => {
                          const on = impressions.includes(id);
                          return (
                            <Chip
                              disabled={locked || (!on && full)}
                              key={id}
                              label={now}
                              on={on}
                              onPress={() =>
                                setImpressions(
                                  on ? impressions.filter((i) => i !== id) : [...impressions, id]
                                )
                              }
                            />
                          );
                        })}
                      </View>
                    </View>
                  );
                })}
                <T tone="muted">마음에 드는 표현이 없으면 고르지 않아도 돼요.</T>
                <NoteField locked={locked} onChange={setNote} value={note} />
              </>
            )}
            <Problem>{busy ? null : (problem ?? invalid)}</Problem>
            {sent ? (
              <Button
                disabled={busy}
                label={busy ? "보내고 있어요" : "다시 시도하기"}
                onPress={() => void send(sent)}
              />
            ) : (
              <Button
                disabled={!input || !!invalid}
                label="답 보내기"
                onPress={() => setConfirming(true)}
              />
            )}
          </>
        )}
      </Sheet>
    </>
  );
}

function NoteField({
  locked,
  onChange,
  value,
}: {
  locked: boolean;
  onChange: (text: string) => void;
  value: string;
}) {
  const length = profileLength(value);
  return (
    <View style={{ gap: 8 }}>
      <View style={styles.between}>
        <T tone="strong">나만 보는 메모</T>
        <T style={length > NOTE_LIMIT && { color: colors.warn }} tone="muted">
          {length}/{NOTE_LIMIT}
        </T>
      </View>
      <TextInput
        accessibilityLabel="나만 보는 메모"
        editable={!locked}
        multiline
        onChangeText={onChange}
        style={[styles.input, { minHeight: 96, paddingVertical: 12, textAlignVertical: "top" }]}
        value={value}
      />
      <T tone="muted">나만 볼 수 있고, 모임이 끝나고 30일 뒤에 지워져요.</T>
    </View>
  );
}

/** The own notes. Without one there is nothing, so that a later note does not open the sheet. */
export function Notes({
  day,
  onDelete,
}: {
  day: DayView;
  onDelete: (id: string) => Promise<void>;
}) {
  return day.notes.length > 0 && <NoteList day={day} onDelete={onDelete} />;
}

function NoteList({ day, onDelete }: { day: DayView; onDelete: (id: string) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const asked = day.notes.find((n) => n.id === confirming);

  async function remove(id: string) {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      await onDelete(id);
    } catch (e) {
      setProblem(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const ask = (id: string | null) => {
    setConfirming(id);
    setProblem(null);
  };

  return (
    <>
      <Button label="내 메모 보기" light onPress={() => setOpen(true)} />
      <Sheet
        onClose={() => {
          setOpen(false);
          ask(null);
        }}
        open={open}
        title="내 메모"
      >
        {asked ? (
          <>
            <T tone="strong">메모를 지울까요?</T>
            <T tone="muted">{nameOf(day, asked)}</T>
            <T>지운 메모는 되돌릴 수 없어요.</T>
            <Problem>{problem}</Problem>
            <Button disabled={busy} label="지우기" onPress={() => void remove(asked.id)} />
            <Button disabled={busy} label="돌아가기" light onPress={() => ask(null)} />
          </>
        ) : (
          day.notes.map((n) => (
            <Box key={n.id}>
              <T tone="muted">{nameOf(day, n)}</T>
              <T>{n.text}</T>
              <Button label="지우기" light onPress={() => ask(n.id)} />
            </Box>
          ))
        )}
      </Sheet>
    </>
  );
}
