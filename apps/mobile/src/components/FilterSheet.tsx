import {
  AREA_NAMES,
  DAY,
  dayKey,
  EMPTY_FILTER,
  kstDayNumber,
  kstParts,
  kstTime,
  MAX_DATE_PICKS,
  REGIONS,
  tapDate,
  type Filter,
  type Sort,
} from "@hanbakwi/domain";
import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { useSession } from "@/lib/session";
import { Button, Chip, colors, Sheet, styles, T } from "./ui";

const SORTS: Array<[Sort, string]> = [
  ["soon", "날짜 빠른 순"],
  ["price", "가격 낮은 순"],
  ["priceDesc", "가격 높은 순"],
];
const YEAR = /^\d{4}$/;

export function FilterSheet({
  filter,
  onApply,
  onClose,
}: {
  filter: Filter;
  onApply: (f: Filter) => void;
  onClose: () => void;
}) {
  const { me } = useSession();
  const [draft, setDraft] = useState(filter);
  const [years, setYears] = useState({
    from: String(filter.bornFrom ?? ""),
    to: String(filter.bornTo ?? ""),
  });
  const set = (change: Partial<Filter>) => setDraft((d) => ({ ...d, ...change }));
  return (
    <Sheet onClose={onClose} open title="조건 고르기">
      <TextInput
        accessibilityLabel="검색어"
        onChangeText={(query) => set({ query })}
        placeholder="모임 이름, 지역, 테마로 검색"
        placeholderTextColor={colors.muted}
        style={styles.input}
        value={draft.query}
      />
      <T tone="strong">지역</T>
      <View style={styles.wrap}>
        <Chip
          label="전국"
          on={!draft.area && !draft.regionId}
          onPress={() => set({ area: null, regionId: null })}
        />
        {(["metro", "other"] as const).map((a) => (
          <Chip
            key={a}
            label={`${AREA_NAMES[a]} 전체`}
            on={draft.area === a}
            onPress={() => set({ area: a, regionId: null })}
          />
        ))}
        {REGIONS.map((r) => (
          <Chip
            key={r.id}
            label={r.name}
            on={draft.regionId === r.id}
            onPress={() => set({ area: null, regionId: r.id })}
          />
        ))}
      </View>
      <T tone="strong">날짜</T>
      <DatePicker filter={draft} onChange={(dates) => set({ dates })} />
      <T tone="strong">신청 인원</T>
      <View style={styles.wrap}>
        <Chip label="혼자" on={draft.party === 1} onPress={() => set({ party: 1 })} />
        <Chip
          label="친구와 · 같은 성별 2자리 이상"
          on={draft.party === 2}
          onPress={() => set({ party: 2 })}
        />
      </View>
      <T tone="strong">남성 참여자 출생연도</T>
      <View style={[styles.wrap, { alignItems: "center" }]}>
        {(["from", "to"] as const).map((key) => (
          <TextInput
            accessibilityLabel={key === "from" ? "출생연도 시작" : "출생연도 끝"}
            key={key}
            keyboardType="number-pad"
            maxLength={4}
            onChangeText={(v) => setYears({ ...years, [key]: v })}
            placeholder={key === "from" ? "1990" : "1996"}
            placeholderTextColor={colors.muted}
            style={[styles.input, { width: 110 }]}
            value={years[key]}
          />
        ))}
      </View>
      <T tone="strong">추천 조건</T>
      <View style={styles.wrap}>
        <Chip label="할인 중" on={draft.promo} onPress={() => set({ promo: !draft.promo })} />
        <Chip
          label="마감 임박"
          on={draft.closing}
          onPress={() => set({ closing: !draft.closing })}
        />
        {me && (
          <Chip
            label="내 나이 신청 가능"
            on={draft.myAge}
            onPress={() => set({ myAge: !draft.myAge })}
          />
        )}
      </View>
      <T tone="strong">정렬</T>
      <View style={styles.wrap}>
        {SORTS.map(([id, label]) => (
          <Chip key={id} label={label} on={draft.sort === id} onPress={() => set({ sort: id })} />
        ))}
      </View>
      <Button
        label="모임 보기"
        onPress={() =>
          onApply({
            ...draft,
            bornFrom: YEAR.test(years.from) ? Number(years.from) : null,
            bornTo: YEAR.test(years.to) ? Number(years.to) : null,
            query: draft.query.trim(),
          })
        }
      />
      <Button
        label="조건 지우기"
        light
        onPress={() => onApply({ ...EMPTY_FILTER, programId: draft.programId })}
      />
    </Sheet>
  );
}

function DatePicker({
  filter,
  onChange,
}: {
  filter: Filter;
  onChange: (dates: Filter["dates"]) => void;
}) {
  const [offset, setOffset] = useState(0);
  const [mode, setMode] = useState<"day" | "range">("day");
  const [pending, setPending] = useState<string | null>(null);
  const today = kstDayNumber(Date.now());
  const now = kstParts(kstTime(today));
  const first = new Date(Date.UTC(now.year, now.month - 1 + offset, 1));
  const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const cells: Array<number | null> = [
    ...Array.from({ length: first.getUTCDay() }, () => null),
    ...Array.from({ length: count }, (_, i) => first.getTime() / DAY + i),
  ];
  return (
    <View style={{ gap: 8 }}>
      <View style={styles.wrap}>
        <Chip
          label="하루씩"
          on={mode === "day"}
          onPress={() => {
            setMode("day");
            setPending(null);
          }}
        />
        <Chip
          label="기간으로"
          on={mode === "range"}
          onPress={() => {
            setMode("range");
            setPending(null);
          }}
        />
      </View>
      <View style={styles.between}>
        <Pressable
          accessibilityLabel="이전 달"
          accessibilityRole="button"
          disabled={offset === 0}
          onPress={() => setOffset(offset - 1)}
          style={styles.close}
        >
          <T style={{ opacity: offset === 0 ? 0.3 : 1 }}>‹</T>
        </Pressable>
        <T tone="strong">
          {first.getUTCFullYear()}년 {first.getUTCMonth() + 1}월
        </T>
        <Pressable
          accessibilityLabel="다음 달"
          accessibilityRole="button"
          disabled={offset === 2}
          onPress={() => setOffset(offset + 1)}
          style={styles.close}
        >
          <T style={{ opacity: offset === 2 ? 0.3 : 1 }}>›</T>
        </Pressable>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        {["일", "월", "화", "수", "목", "금", "토"].map((w) => (
          <T key={w} style={{ textAlign: "center", width: `${100 / 7}%` }} tone="muted">
            {w}
          </T>
        ))}
        {cells.map((n, i) => {
          if (n === null)
            return <View key={`lead-${i}`} style={{ height: 44, width: `${100 / 7}%` }} />;
          const key = dayKey(kstTime(n));
          const on = pending === key || filter.dates.some((d) => d.from <= key && key <= d.to);
          return (
            <Pressable
              accessibilityLabel={key}
              accessibilityRole="button"
              aria-disabled={n < today}
              aria-selected={on}
              disabled={n < today}
              key={key}
              onPress={() => {
                const next = tapDate(filter.dates, key, mode, pending);
                setPending(next.pendingFrom);
                onChange(next.dates);
              }}
              style={{
                alignItems: "center",
                backgroundColor: on ? colors.accent : undefined,
                borderRadius: 22,
                height: 44,
                justifyContent: "center",
                width: `${100 / 7}%`,
              }}
            >
              <Text
                style={{ color: on ? "#FFF" : n < today ? "#B4B4AE" : colors.ink, fontSize: 16 }}
              >
                {kstParts(kstTime(n)).day}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <T tone="muted">
        {pending
          ? "끝나는 날을 골라 주세요."
          : `하루 또는 기간을 최대 ${MAX_DATE_PICKS}개까지 고를 수 있어요.`}
      </T>
    </View>
  );
}
