import {
  formatDateTime,
  IMPRESSIONS,
  ringParts,
  type ImpressionGroup,
  type ImpressionId,
  type ImpressionReport,
  type ReportGroup,
  type ReportItem,
} from "@hanbakwi/domain";
import { useLocalSearchParams } from "expo-router";
import { useCallback } from "react";
import { View } from "react-native";
import { Donut } from "@/components/Donut";
import { SignInGate } from "@/components/SignInGate";
import { Box, colors, Screen, Status, styles, T } from "@/components/ui";
import { api, useSession } from "@/lib/session";
import { useLoad } from "@/lib/useLoad";

/** One for each of the first rows. All others share the gray, because more cannot be told apart. */
const COLORS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac"];
const GRAY = "#A9ABA8";
const colorOf = (rank: number) => COLORS[rank] ?? GRAY;

const CARDS: Record<ImpressionGroup, { empty: string; title: string }> = {
  charm: { empty: "아직 받은 매력이 없어요.", title: "상대가 꼽은 나의 매력" },
  look: { empty: "아직 받은 첫인상이 없어요.", title: "상대가 본 나의 첫인상" },
};

const textOf = (id: ImpressionId) => IMPRESSIONS.find((i) => i.id === id)?.text ?? "";

export default function ReportScreen() {
  const { scheduleId } = useLocalSearchParams<{ scheduleId?: string }>();
  const { me } = useSession();
  return (
    <SignInGate title="나의 매력 보고서">
      {/* `useLoad` keeps the old data after a failure. The numbers of another member or meetup must not stay. */}
      <Report
        key={`${me?.id} ${scheduleId ? `day ${scheduleId}` : "all"}`}
        name={me?.name ?? ""}
        scheduleId={scheduleId || null}
      />
    </SignInGate>
  );
}

function Report({ name, scheduleId }: { name: string; scheduleId: string | null }) {
  const load = useCallback(() => api.report(scheduleId), [scheduleId]);
  const { data, error, onRefresh, refreshing, reload } = useLoad(load);
  return (
    <Screen onRefresh={onRefresh} refreshing={refreshing}>
      <Status
        empty={data?.conversations === 0 && "아직 결과가 공개된 대화가 없어요."}
        error={error}
        loading={!data}
        onRetry={reload}
      />
      {data && data.conversations > 0 && <Content name={name} report={data} />}
    </Screen>
  );
}

function Content({ name, report }: { name: string; report: ImpressionReport }) {
  const { conversations, givers, groups, meetup, meetups } = report;
  const items = groups.flatMap((g) => g.items);
  const headline = groups
    .flatMap(({ items: [first, ...others] }) =>
      first ? [`“${textOf(first.id)}”${tieOf(others)}`] : []
    )
    .join(" · ");
  const facts = [
    ...(meetup ? [] : [`모임 ${meetups}회`]),
    `대화 ${conversations}번`,
    meetup ? `인상을 남긴 분 ${givers}명` : `인상을 받은 대화 ${givers}번`,
  ];
  return (
    <>
      <View style={{ gap: 8 }}>
        <T tone="muted">
          {meetup ? `${meetup.title} · ${formatDateTime(meetup.startsAt)}` : "모든 모임"}
        </T>
        <T tone="h2">
          {headline
            ? `${name}님은 ${headline}로 기억되고 있어요`
            : "아직 받은 첫인상과 매력이 없어요."}
        </T>
        <T tone="muted">{facts.join(" · ")}</T>
      </View>
      {items.length > 0 && (
        <>
          <T tone="muted">
            나눈 대화 중 이 표현을 받은 비율이에요. 한 대화에서 여러 개를 받을 수 있어서 합이 100%를
            넘을 수 있어요.
          </T>
          {groups.map((group) => (
            <Card group={group} key={group.id} />
          ))}
          <Box>
            <T tone="h2">나를 표현한 말</T>
            <View style={styles.wrap}>
              {items.map((i) => (
                <View key={i.id} style={[styles.chip, i.top && { borderColor: colors.ink }]}>
                  <T tone={i.top ? "strong" : "body"}>{textOf(i.id)}</T>
                </View>
              ))}
            </View>
          </Box>
        </>
      )}
    </>
  );
}

/** Says how many other phrases have the highest count too, so that the first one is not the only winner. */
function tieOf(others: readonly ReportItem[]): string {
  const count = others.filter((i) => i.top).length;
  return count > 0 ? ` 외 ${count}개` : "";
}

function Card({ group }: { group: ReportGroup }) {
  const { empty, title } = CARDS[group.id];
  const [first, ...others] = group.items;
  if (!first)
    return (
      <Box>
        <T tone="h2">{title}</T>
        <T tone="muted">{empty}</T>
      </Box>
    );
  const counts = group.items.slice(0, COLORS.length).map((i) => i.count);
  const rest = group.items.slice(COLORS.length).reduce((sum, i) => sum + i.count, 0);
  if (rest > 0) counts.push(rest);
  const parts = ringParts(counts).map((part, rank) => ({ ...part, color: colorOf(rank) }));
  const [phrase, tie] = [textOf(first.id), tieOf(others)];
  return (
    <Box>
      <T tone="h2">{title}</T>
      <View style={{ paddingVertical: 8 }}>
        <Donut label={`${title}: ${phrase}${tie}, ${first.percent}%`} parts={parts}>
          {/* The hole has a fixed size, and the rows repeat both texts at the full size. */}
          <T maxFontSizeMultiplier={1.2} style={{ textAlign: "center" }} tone="h2">
            {first.percent}%
          </T>
          <T
            maxFontSizeMultiplier={1.2}
            style={{ color: colors.ink, textAlign: "center" }}
            tone="muted"
          >
            {phrase}
            {tie && `\n${tie.trim()}`}
          </T>
        </Donut>
      </View>
      {group.items.map((item, rank) => (
        <Row color={colorOf(rank)} item={item} key={item.id} />
      ))}
    </Box>
  );
}

function Row({ color, item }: { color: string; item: ReportItem }) {
  return (
    <View accessible style={{ gap: 6, paddingVertical: 6 }}>
      <View style={styles.between}>
        <View style={{ backgroundColor: color, borderRadius: 6, height: 12, width: 12 }} />
        <View style={{ flex: 1 }}>
          <T tone={item.top ? "strong" : "body"}>{textOf(item.id)}</T>
          {item.top && <T tone="accent">가장 많이 받았어요</T>}
        </View>
        <T style={{ fontVariant: ["tabular-nums"] }} tone="strong">
          {item.percent}%
        </T>
      </View>
      <View style={{ backgroundColor: colors.soft, borderRadius: 4, height: 8 }}>
        <View
          style={{
            backgroundColor: color,
            borderRadius: 4,
            height: 8,
            minWidth: 4,
            width: `${item.percent}%`,
          }}
        />
      </View>
    </View>
  );
}
