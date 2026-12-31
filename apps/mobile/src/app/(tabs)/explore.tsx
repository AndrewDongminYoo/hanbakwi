import {
  AREA_NAMES,
  EMPTY_FILTER,
  filterToQuery,
  PROGRAMS,
  regionLabel,
  type Filter,
} from "@hanbakwi/domain";
import { useCallback, useState } from "react";
import { ScrollView, View } from "react-native";
import { FilterSheet } from "@/components/FilterSheet";
import { MeetupCard } from "@/components/MeetupCard";
import { TopBar } from "@/components/TopBar";
import { Button, Chip, Screen, Status, T } from "@/components/ui";
import { api } from "@/lib/session";
import { useLoad } from "@/lib/useLoad";

function summary(f: Filter): string {
  const where = f.regionId ? regionLabel(f.regionId) : f.area ? AREA_NAMES[f.area] : "전국";
  return `${where} · ${f.dates.length ? `날짜 ${f.dates.length}개` : "날짜 전체"} · ${f.party === 2 ? "친구와" : "혼자"}`;
}

export default function Explore() {
  const [filter, setFilter] = useState(EMPTY_FILTER);
  const [open, setOpen] = useState(false);
  const query = filterToQuery(filter);
  const { data, error, onRefresh, refreshing, reload } = useLoad(
    useCallback(() => api.meetups(query), [query])
  );
  return (
    <Screen onRefresh={onRefresh} refreshing={refreshing} top>
      <TopBar>
        <Button label={summary(filter)} light onPress={() => setOpen(true)} />
      </TopBar>
      <ScrollView
        contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -16 }}
      >
        <Chip
          label="전체"
          on={!filter.programId}
          onPress={() => setFilter({ ...filter, programId: null })}
        />
        {PROGRAMS.map((p) => (
          <Chip
            key={p.id}
            label={p.name}
            on={filter.programId === p.id}
            onPress={() => setFilter({ ...filter, programId: p.id })}
          />
        ))}
      </ScrollView>
      {data && (
        <T accessibilityLiveRegion="polite" tone="strong">
          모임 {data.items.length}개
        </T>
      )}
      <Status
        empty={data?.items.length === 0 && "조건에 맞는 모임이 없어요. 날짜나 지역을 넓혀 보세요."}
        error={error}
        loading={!data}
        onRetry={reload}
      />
      <View style={{ gap: 28 }}>
        {data?.items.map((card) => (
          <MeetupCard bookmarked={data.bookmarkedIds.includes(card.id)} card={card} key={card.id} />
        ))}
      </View>
      {open && (
        <FilterSheet
          filter={filter}
          onApply={(f) => {
            setFilter(f);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </Screen>
  );
}
