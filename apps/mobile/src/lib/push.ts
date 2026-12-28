import { pushTarget } from "@hanbakwi/domain";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { useRootNavigationState, useRouter } from "expo-router";
import { useEffect } from "react";
import { Platform } from "react-native";

const CHANNEL = "offers";

if (Platform.OS !== "web") {
  Notifications.setNotificationHandler({
    // Android shows no banner in the foreground when the sound is off.
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

export async function hasPushPermission(): Promise<boolean> {
  return Platform.OS !== "web" && (await Notifications.getPermissionsAsync()).granted;
}

/** Android 13 and later ask only when a channel exists, and Android shows no push for a missing one. */
const createChannel = () =>
  Notifications.setNotificationChannelAsync(CHANNEL, {
    importance: Notifications.AndroidImportance.HIGH,
    name: "혜택 알림",
  });

/** `blocked` means that the system does not ask again, so only its settings can turn push on. */
export async function requestPushPermission(): Promise<"blocked" | "granted" | "refused"> {
  if (Platform.OS === "web") return "refused";
  await createChannel();
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return "granted";
  if (!current.canAskAgain) return "blocked";
  return (await Notifications.requestPermissionsAsync()).granted ? "granted" : "refused";
}

/** The token of this installation, or null when push is not available. Never asks and never throws. */
export async function getPushToken(): Promise<string | null> {
  const projectId: unknown = Constants.expoConfig?.extra?.eas?.projectId;
  if (Platform.OS === "web" || typeof projectId !== "string") return null;
  try {
    if (!(await Notifications.getPermissionsAsync()).granted) return null;
    await createChannel();
    return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  } catch (error) {
    console.warn("Push registration failed", error);
    return null;
  }
}

/** Opens a meetup with the date that a notification was about. */
export const meetupHref = (target: { meetupId: string; scheduleId: string | null }) => ({
  params: { id: target.meetupId, ...(target.scheduleId && { scheduleId: target.scheduleId }) },
  pathname: "/meetup/[id]" as const,
});

/** Opens the meetup of a tapped push, also when the tap started the app. Native only. */
export function PushTap() {
  const router = useRouter();
  const ready = useRootNavigationState()?.key !== undefined;
  const response = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!ready || !response) return;
    const target = pushTarget(response.notification.request.content.data);
    // Without this, the same tap would open the meetup again after a reload.
    Notifications.clearLastNotificationResponse();
    if (target) router.push(meetupHref(target));
  }, [ready, response, router]);
  return null;
}
