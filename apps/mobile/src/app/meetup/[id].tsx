import {
  birthYearsLabel,
  blockText,
  checkMark,
  CONSENTS,
  DEMO_CHECK_NOTE,
  formatDateTime,
  formatWon,
  GENDER_NAMES,
  GENDERS,
  jobConditionText,
  programName,
  regionLabel,
  requiredChecksText,
  seatsLabel,
  type Roster,
} from "@hanbakwi/domain";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, View } from "react-native";
import { BookmarkButton } from "@/components/BookmarkButton";
import { CardRail } from "@/components/MeetupCard";
import { MissingChecks } from "@/components/MissingChecks";
import { TableArt } from "@/components/TableArt";
import { Box, Button, colors, Screen, Sheet, Status, T } from "@/components/ui";
import { api, errorMessage, useSession } from "@/lib/session";
import { useLoad } from "@/lib/useLoad";

export default function Meetup() {
  const { id, scheduleId } = useLocalSearchParams<{ id: string; scheduleId?: string }>();
  const router = useRouter();
  const { me } = useSession();
  const { data, error, onRefresh, refreshing, reload } = useLoad(
    useCallback(() => api.meetup(id), [id])
  );
  const [picked, setPicked] = useState<string | null>(scheduleId ?? null);
  const [roster, setRoster] = useState<Roster | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  if (!data)
    return (
      <Screen>
        <Status error={error} loading onRetry={reload} />
      </Screen>
    );

  const { meetup, reviews, schedules } = data;
  const selected =
    schedules.find((s) => s.id === picked) ??
    schedules.find((s) => s.block === null) ??
    schedules[0];
  const act = async (run: () => Promise<unknown>) => {
    setActionError(null);
    try {
      await run();
    } catch (e) {
      setActionError(errorMessage(e));
    }
  };

  let action = null;
  if (selected && !me)
    action = <Button label="로그인하고 신청하기" onPress={() => router.push("/login")} />;
  else if (selected?.block === "soldOut") {
    action = (
      <Button
        label={selected.waitlisted ? "대기 취소하기" : "대기 등록하기"}
        onPress={() =>
          act(async () => {
            await api.waitlistToggle(selected.id, !selected.waitlisted);
            await reload();
          })
        }
      />
    );
  } else if (selected?.block === "checkRequired") {
    action = <MissingChecks missing={selected.missingChecks} />;
  } else if (selected) {
    action = (
      <Button
        disabled={selected.block !== null}
        label="신청하기"
        onPress={() =>
          router.push({
            params: { meetupId: id, scheduleId: selected.id },
            pathname: "/apply/[scheduleId]",
          })
        }
      />
    );
  }

  return (
    <Screen
      footer={
        action && (
          <>
            {actionError && <T tone="warn">{actionError}</T>}
            {action}
          </>
        )
      }
      onRefresh={onRefresh}
      refreshing={refreshing}
    >
      <Stack.Screen
        options={{
          headerRight: () => (
            <BookmarkButton
              initial={data.bookmarked}
              key={String(data.bookmarked)}
              meetupId={id}
              title={meetup.title}
            />
          ),
        }}
      />
      <TableArt aspectRatio={1.4} id={meetup.id} radius={24} />
      <View style={{ gap: 4 }}>
        <T tone="muted">
          {programName(meetup.programId)} · {regionLabel(meetup.regionId)}
        </T>
        <T tone="h1">{meetup.title}</T>
        <T>{meetup.summary}</T>
        <T tone="muted">
          약 {meetup.durationMinutes}분 · {meetup.includes}
        </T>
      </View>
      <T tone="h2">일정 고르기</T>
      {schedules.length === 0 && <T tone="muted">지금 신청할 수 있는 일정이 없어요.</T>}
      <View accessibilityRole="radiogroup" style={{ gap: 10 }}>
        {schedules.map((s) => {
          const on = s.id === selected?.id;
          const seats = seatsLabel(s.lowSeats);
          return (
            <Pressable
              accessibilityRole="radio"
              aria-checked={on}
              key={s.id}
              onPress={() => {
                setPicked(s.id);
                setActionError(null);
              }}
              style={{
                borderColor: on ? colors.ink : colors.line,
                borderRadius: 14,
                borderWidth: on ? 2 : 1,
                gap: 2,
                padding: on ? 13 : 14,
              }}
            >
              <T tone="strong">{formatDateTime(s.startsAt)}</T>
              {me ? (
                <T>
                  {formatWon(s.price[me.gender])}{" "}
                  {s.price[me.gender] < s.listPrice[me.gender] && (
                    <T style={{ textDecorationLine: "line-through" }} tone="muted">
                      {formatWon(s.listPrice[me.gender])}
                    </T>
                  )}
                </T>
              ) : (
                <T>
                  남 {formatWon(s.price.male)} · 여 {formatWon(s.price.female)}
                </T>
              )}
              <T tone="muted">
                남 {birthYearsLabel(s.birthYears.male)} · 여 {birthYearsLabel(s.birthYears.female)}
              </T>
              {jobConditionText(s) && <T tone="strong">{jobConditionText(s)}</T>}
              <T tone="muted">{requiredChecksText(s, me?.gender ?? null)}</T>
              {s.earlyUntil && <T tone="accent">얼리버드 · {formatDateTime(s.earlyUntil)}까지</T>}
              {seats && (
                <T style={{ fontSize: 14 }} tone="strong">
                  {seats}
                </T>
              )}
              {me && s.block && s.block !== "soldOut" && (
                <T style={{ fontSize: 14 }} tone="warn">
                  {blockText(s.block, s, me.gender)}
                </T>
              )}
            </Pressable>
          );
        })}
      </View>
      {selected && (
        <Button
          label="참여자 구성 보기"
          light
          onPress={() =>
            me ? act(async () => setRoster(await api.roster(selected.id))) : router.push("/login")
          }
        />
      )}
      <T tone="h2">모임 소개</T>
      {meetup.about.map((line) => (
        <T key={line}>{line}</T>
      ))}
      <T tone="h2">후기</T>
      {reviews.length === 0 && <T tone="muted">아직 후기가 없어요.</T>}
      {reviews.map((r) => (
        <Box key={r.id}>
          <T tone="accent">{"★".repeat(r.rating)}</T>
          <T>{r.text}</T>
          <T tone="muted">{r.author}</T>
        </Box>
      ))}
      <T tone="h2">필수 동의사항</T>
      {CONSENTS.map((c) => (
        <Box key={c.id}>
          <T tone="strong">{c.title}</T>
          {c.body.map((line) => (
            <T key={line} tone="muted">
              {line}
            </T>
          ))}
        </Box>
      ))}
      <CardRail bookmarkedIds={data.bookmarkedIds} cards={data.similar} title="비슷한 모임" />
      <Sheet onClose={() => setRoster(null)} open={roster !== null} title="참여자 구성">
        {roster && (
          <>
            <View style={{ flexDirection: "row", gap: 16 }}>
              {GENDERS.map((g) => {
                const people = roster.people.filter((p) => p.gender === g);
                return (
                  <View key={g} style={{ flex: 1, gap: 6 }}>
                    <T tone="strong">
                      {GENDER_NAMES[g]} {people.length}명
                    </T>
                    {people.map((p, i) => (
                      <View key={i}>
                        <T tone="muted">{p.birthBand}</T>
                        <T style={{ fontSize: 15 }}>{p.jobGroup}</T>
                        <T tone={p.jobChecked ? "accent" : "muted"}>{checkMark(p.jobChecked)}</T>
                      </View>
                    ))}
                  </View>
                );
              })}
            </View>
            <T tone="muted">
              연령대와 직군만 공개해요. 명단은 {formatDateTime(roster.updatedAt)}에 갱신해서 지금
              신청 현황과 다를 수 있어요. 직군과 인증 여부는 지금 상태예요. {DEMO_CHECK_NOTE}
            </T>
          </>
        )}
      </Sheet>
    </Screen>
  );
}
