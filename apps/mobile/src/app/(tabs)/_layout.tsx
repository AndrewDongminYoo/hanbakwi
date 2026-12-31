import { Ionicons } from "@react-native-vector-icons/ionicons";
import { Tabs } from "expo-router";
import { colors } from "@/components/ui";

const TABS = [
  ["index", "홈", "home"],
  ["explore", "탐색", "search"],
  ["matching", "매칭", "heart"],
  ["recommend", "추천", "star"],
  ["my", "마이", "person"],
] as const;

export default function Layout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        // The bar has a fixed height and would cut larger text.
        tabBarAllowFontScaling: false,
        tabBarIconStyle: { height: 24 },
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelPosition: "below-icon",
        tabBarLabelStyle: { fontSize: 11, fontWeight: "700", lineHeight: 14 },
      }}
    >
      {TABS.map(([name, title, icon]) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            tabBarIcon: ({ color, focused }) => (
              <Ionicons color={color} name={focused ? icon : `${icon}-outline`} size={22} />
            ),
            title,
          }}
        />
      ))}
    </Tabs>
  );
}
