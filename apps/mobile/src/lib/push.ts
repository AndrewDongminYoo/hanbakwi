import { meetupIdFromPush } from "@hanbakwi/domain";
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

/** Asks for the system permission when it can still be asked. */
export async function requestPushPermission(): Promise<boolean> {
  if (Platform.OS === "web") return false;
  // Android 13 and later ask only when the app already has a channel.
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    importance: Notifications.AndroidImportance.HIGH,
    name: "혜택 알림",
  });
  const current = await Notifications.getPermissionsAsync();
  if (current.granted || !current.canAskAgain) return current.granted;
  return (await Notifications.requestPermissionsAsync()).granted;
}

/** The token of this installation, or null when push is not available. Never asks and never throws. */
export async function getPushToken(): Promise<string | null> {
  const projectId: unknown = Constants.expoConfig?.extra?.eas?.projectId;
  if (Platform.OS === "web" || typeof projectId !== "string") return null;
  try {
    if (!(await Notifications.getPermissionsAsync()).granted) return null;
    return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  } catch (error) {
    console.warn("Push registration failed", error);
    return null;
  }
}

/** Opens the meetup of a tapped push, also when the tap started the app. Native only. */
export function PushTap() {
  const router = useRouter();
  const ready = useRootNavigationState()?.key !== undefined;
  const response = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!ready || !response) return;
    const id = meetupIdFromPush(response.notification.request.content.data);
    // Without this, the same tap would open the meetup again after a reload.
    Notifications.clearLastNotificationResponse();
    if (id) router.push({ params: { id }, pathname: "/meetup/[id]" });
  }, [ready, response, router]);
  return null;
}
