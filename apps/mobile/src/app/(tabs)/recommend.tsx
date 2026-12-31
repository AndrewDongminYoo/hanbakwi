import { View } from "react-native";
import { CardRail } from "@/components/MeetupCard";
import { TopBar } from "@/components/TopBar";
import { NavRow, Screen, Status, T } from "@/components/ui";
import { api } from "@/lib/session";
import { useLoad } from "@/lib/useLoad";

export default function Recommend() {
  const { data, error, onRefresh, refreshing, reload } = useLoad(api.recommendations);
  return (
    <Screen onRefresh={onRefresh} refreshing={refreshing} top>
      <TopBar>
        <T tone="h1">추천</T>
      </TopBar>
      <View>
        <NavRow href="/bookmarks" label="찜한 모임" note="관심 있어 저장한 모임" />
        <NavRow href="/waitlist" label="대기 등록" note="자리가 나면 알려드려요" />
      </View>
      <Status
        empty={
          !!data && data.promo.length + data.closing.length === 0 && "지금은 추천할 모임이 없어요."
        }
        error={error}
        loading={!data}
        onRetry={reload}
      />
      {data && (
        <>
          <CardRail bookmarkedIds={data.bookmarkedIds} cards={data.promo} title="할인 중" />
          <CardRail bookmarkedIds={data.bookmarkedIds} cards={data.closing} title="마감 임박" />
        </>
      )}
    </Screen>
  );
}
