import { Tabs } from "expo-router";
import { colors } from "@/components/ui";

const TABS = [
  ["index", "홈"],
  ["explore", "탐색"],
  ["matching", "매칭"],
  ["recommend", "추천"],
  ["my", "마이"],
] as const;

export default function Layout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarIconStyle: { display: "none" },
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelPosition: "beside-icon",
        tabBarLabelStyle: { fontSize: 15, fontWeight: "700", marginStart: 0 },
      }}
    >
      {TABS.map(([name, title]) => (
        <Tabs.Screen key={name} name={name} options={{ title }} />
      ))}
    </Tabs>
  );
}
