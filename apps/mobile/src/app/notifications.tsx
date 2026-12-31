import { formatDate } from "@hanbakwi/domain";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useRef } from "react";
import { Pressable, View } from "react-native";
import { SignInGate } from "@/components/SignInGate";
import { Box, Screen, T } from "@/components/ui";
import { meetupHref } from "@/lib/push";
import { api, useSession } from "@/lib/session";
import { useFreshMember } from "@/lib/useFreshMember";
import { isActive } from "@/lib/usePoll";

export default function NotificationsScreen() {
  return (
    <SignInGate title="알림">
      <List />
    </SignInGate>
  );
}

function List() {
  const { me, refresh } = useSession();
  const router = useRouter();
  const error = useFreshMember();
  /** The last report that is on its way or arrived, so that a load in the meantime sends no copy. */
  const reported = useRef<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      const newest = me?.notifications[0];
      if (!me?.unread || !newest || !isActive()) return;
      const report = `${me.id} ${newest.id}`;
      if (reported.current === report) return;
      reported.current = report;
      // After an error, the next load gives a new `me`, which sends the report again. A load
      // here would do that at once, in a loop without a pause.
      api.seeNotifications(newest.id).then(
        () => refresh().catch(() => undefined),
        () => {
          if (reported.current === report) reported.current = null;
        }
      );
    }, [me, refresh])
  );
  if (!me) return null;
  return (
    <Screen>
      {error && <T tone="warn">{error}</T>}
      {me.notifications.length === 0 && <T tone="muted">새로운 알림이 없어요.</T>}
      {me.notifications.map(({ createdAt, id, meetupId, scheduleId, text }) => {
        const body = (
          <Box>
            <T>{text}</T>
            <T tone="muted">{formatDate(createdAt)}</T>
          </Box>
        );
        if (!meetupId) return <View key={id}>{body}</View>;
        return (
          <Pressable
            accessibilityRole="link"
            key={id}
            onPress={() => router.push(meetupHref({ meetupId, scheduleId }))}
          >
            {body}
          </Pressable>
        );
      })}
    </Screen>
  );
}
