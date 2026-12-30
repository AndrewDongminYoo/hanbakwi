import {
  contactsLeft,
  formatDateTime,
  formatTime,
  IMPRESSION_GROUPS,
  IMPRESSIONS,
  type ImpressionGroup,
  type DayAnswer,
  type DayView,
  type Relation,
} from "@hanbakwi/domain";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { useLeft } from "@/lib/usePoll";
import { otherGender } from "./Partner";
import { Box, colors, styles, T } from "./ui";

type Results = NonNullable<DayView["results"]>;
type Person = Results["people"][number];

const GROUPS: ReadonlyArray<{ relation: Relation; title: string }> = [
  { relation: "both", title: "서로 골랐어요" },
  { relation: "them", title: "나를 고른 분" },
  { relation: "me", title: "내가 고른 분" },
  { relation: "none", title: "함께 이야기한 분" },
];

const RECEIVED: Record<ImpressionGroup, string> = {
  charm: "상대가 꼽은 매력",
  look: "상대가 남긴 첫인상",
};

/** Who chose whom, and the contacts while they can be shown. */
export function Results({ answer, results }: { answer: DayAnswer<DayView>; results: Results }) {
  // The phone hides the contacts itself, because the next answer can be missing.
  const contactsShown = useLeft(answer, contactsLeft) > 0;
  const { people } = results;
  if (people.length === 0) return <T>보여 줄 대화가 없어요.</T>;
  return (
    <>
      {!contactsShown && people.some((p) => p.relation === "both") && (
        <T>연락처를 볼 수 있는 24시간이 지났어요. 받은 첫인상과 매력은 계속 볼 수 있어요.</T>
      )}
      {GROUPS.map(({ relation, title }) => {
        const group = people.filter((p) => p.relation === relation);
        return (
          group.length > 0 && (
            <Box key={relation}>
              <T tone="h2">{title}</T>
              {group.map((p) => (
                <PersonRow
                  contact={contactsShown ? p.contact : null}
                  contactsUntil={results.contactsUntil}
                  day={answer.data}
                  key={p.id}
                  person={p}
                />
              ))}
            </Box>
          )
        );
      })}
    </>
  );
}

function PersonRow({
  contact,
  contactsUntil,
  day,
  person: p,
}: {
  contact: Person["contact"];
  contactsUntil: number;
  day: DayView;
  person: Person;
}) {
  const [open, setOpen] = useState(p.relation === "both");
  const note = day.notes.find((n) => n.id === p.id);
  const received = IMPRESSION_GROUPS.map(({ id }) => ({
    id,
    phrases: IMPRESSIONS.filter((i) => i.group === id && p.impressions.includes(i.id)),
  })).filter((g) => g.phrases.length > 0);
  return (
    <View style={{ gap: 8 }}>
      <Pressable
        accessibilityRole="button"
        aria-expanded={open}
        onPress={() => setOpen(!open)}
        style={[styles.between, { minHeight: 56 }]}
      >
        <View style={{ flex: 1 }}>
          <T tone="strong">
            {otherGender(day)} {p.number}번 · {p.birthBand} · {p.jobGroup}
          </T>
          <T tone="muted">{formatTime(p.metAt)}에 만났어요</T>
        </View>
        <T tone="muted">{open ? "접기" : "보기"}</T>
      </Pressable>
      {contact && (
        <View style={{ backgroundColor: colors.soft, borderRadius: 12, gap: 2, padding: 14 }}>
          <T selectable tone="strong">
            {contact.name}
          </T>
          <T selectable>{contact.phone}</T>
          <T tone="muted">연락처는 {formatDateTime(contactsUntil)}까지 볼 수 있어요.</T>
        </View>
      )}
      {/* The response to the answer can be lost, so this tells that it arrived. */}
      {day.sent.some((c) => c.id === p.id) && <T tone="accent">답을 보냈어요</T>}
      {open && (
        <>
          {received.map(({ id, phrases }) => (
            <View key={id} style={{ gap: 8 }}>
              <T tone="strong">{RECEIVED[id]}</T>
              <View style={styles.wrap}>
                {phrases.map((i) => (
                  <View key={i.id} style={styles.chip}>
                    <T>{i.text}</T>
                  </View>
                ))}
              </View>
            </View>
          ))}
          {received.length === 0 && <T tone="muted">남긴 첫인상과 매력이 없어요.</T>}
          {note && (
            <>
              <T tone="strong">내 메모</T>
              <T>{note.text}</T>
            </>
          )}
        </>
      )}
    </View>
  );
}
