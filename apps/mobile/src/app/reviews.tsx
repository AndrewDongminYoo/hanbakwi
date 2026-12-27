import { Box, Screen, Status, T } from "@/components/ui";
import { api } from "@/lib/session";
import { useLoad } from "@/lib/useLoad";

export default function Reviews() {
  const { data, error, onRefresh, refreshing, reload } = useLoad(api.reviews);
  return (
    <Screen onRefresh={onRefresh} refreshing={refreshing}>
      <T tone="muted">데모를 위해 만든 예시 후기예요.</T>
      <Status error={error} loading={!data} onRetry={reload} />
      {data?.map((r) => (
        <Box key={r.id}>
          <T tone="accent">{"★".repeat(r.rating)}</T>
          <T>{r.text}</T>
          <T tone="muted">
            {r.author} · {r.meetupTitle}
          </T>
        </Box>
      ))}
    </Screen>
  );
}
