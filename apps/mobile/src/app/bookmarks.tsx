import { MeetupCard } from "@/components/MeetupCard";
import { SignInGate } from "@/components/SignInGate";
import { Screen, Status } from "@/components/ui";
import { api } from "@/lib/session";
import { useLoad } from "@/lib/useLoad";

export default function Bookmarks() {
  return (
    <SignInGate title="찜한 모임">
      <List />
    </SignInGate>
  );
}

function List() {
  const { data, error, onRefresh, refreshing, reload } = useLoad(api.bookmarks);
  return (
    <Screen onRefresh={onRefresh} refreshing={refreshing}>
      <Status
        empty={data?.items.length === 0 && "찜한 모임이 없어요."}
        error={error}
        loading={!data}
        onRetry={reload}
      />
      {data?.items.map((card) => (
        <MeetupCard bookmarked card={card} key={card.id} />
      ))}
    </Screen>
  );
}
