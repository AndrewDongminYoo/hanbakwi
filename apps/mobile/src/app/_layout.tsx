import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Platform } from "react-native";
import { CaptureBlock } from "@/components/CaptureBlock";
import { colors } from "@/components/ui";
import { CupidProvider } from "@/lib/cupidStore";
import { PushTap } from "@/lib/push";
import { SessionProvider } from "@/lib/session";

/** A link that starts the app still gets the tabs below it, so there is a way back. */
export const unstable_settings = { anchor: "(tabs)" };

export default function Layout() {
  return (
    <SessionProvider>
      <StatusBar style="dark" />
      <CupidProvider>
        <Stack
          screenOptions={{
            contentStyle: { backgroundColor: "#FFF" },
            headerBackButtonDisplayMode: "minimal",
            headerShadowVisible: false,
            headerTintColor: colors.ink,
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false, title: "홈" }} />
          <Stack.Screen
            name="apply/[scheduleId]"
            options={{ presentation: "modal", title: "신청하기" }}
          />
          <Stack.Screen name="bookmarks" options={{ title: "찜한 모임" }} />
          <Stack.Screen name="checks" options={{ title: "인증" }} />
          <Stack.Screen name="cupids" options={{ title: "큐피드" }} />
          <Stack.Screen name="day/[scheduleId]" options={{ title: "모임 화면" }} />
          <Stack.Screen name="faq" options={{ title: "자주 묻는 질문" }} />
          <Stack.Screen name="login" options={{ presentation: "modal", title: "로그인" }} />
          <Stack.Screen name="meetup/[id]" options={{ title: "" }} />
          <Stack.Screen name="notifications" options={{ title: "알림" }} />
          <Stack.Screen name="orders" options={{ title: "내 신청" }} />
          <Stack.Screen name="profile" options={{ title: "내 프로필" }} />
          <Stack.Screen name="report" options={{ title: "나의 매력 보고서" }} />
          <Stack.Screen name="reviews" options={{ title: "모임 후기" }} />
          <Stack.Screen name="waitlist" options={{ title: "대기 등록" }} />
        </Stack>
      </CupidProvider>
      {Platform.OS !== "web" && (
        <>
          <CaptureBlock />
          <PushTap />
        </>
      )}
    </SessionProvider>
  );
}
