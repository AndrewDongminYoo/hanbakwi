import { BRAND } from "@hanbakwi/domain";
import { useRouter } from "expo-router";
import { View } from "react-native";
import { CardRail } from "@/components/MeetupCard";
import { TableArt } from "@/components/TableArt";
import { TopBar } from "@/components/TopBar";
import { Button, Screen, Status, T } from "@/components/ui";
import { api, useSession } from "@/lib/session";
import { useLoad } from "@/lib/useLoad";

export default function Home() {
  const router = useRouter();
  const { me } = useSession();
  const { data, error, onRefresh, refreshing, reload } = useLoad(api.home);
  return (
    <Screen onRefresh={onRefresh} refreshing={refreshing} top>
      <TopBar>
        <T style={{ fontWeight: "800" }} tone="h2">
          {BRAND}
        </T>
      </TopBar>
      <TableArt aspectRatio={1.4} id="hero-3" radius={24} />
      <View style={{ gap: 10 }}>
        <T tone="h1">한 테이블에서,{"\n"}모두와 한 번씩.</T>
        <T>한 사람과 10분씩 이야기하고 자리를 옮겨요. 한 바퀴를 돌면 오늘의 모두를 만나요.</T>
        <Button label="모임 보기" onPress={() => router.navigate("/explore")} />
        {!me && <Button label="첫 모임 10% 할인받기" light onPress={() => router.push("/login")} />}
      </View>
      <Status error={error} loading={!data} onRetry={reload} />
      {data && (
        <>
          <CardRail
            bookmarkedIds={data.bookmarkedIds}
            cards={data.thisWeek}
            title="이번 주, 서울에서"
          />
          <CardRail bookmarkedIds={data.bookmarkedIds} cards={data.nearby} title="우리 동네에서" />
          <CardRail
            bookmarkedIds={data.bookmarkedIds}
            cards={data.themed}
            title="조금 다른 한 바퀴"
          />
        </>
      )}
    </Screen>
  );
}
