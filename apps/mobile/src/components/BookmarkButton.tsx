import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text } from "react-native";
import { api, useSession } from "@/lib/session";
import { colors } from "./ui";

export function BookmarkButton({
  initial,
  meetupId,
  title,
}: {
  initial: boolean;
  meetupId: string;
  title: string;
}) {
  const router = useRouter();
  const { me } = useSession();
  const [on, setOn] = useState(initial);
  async function toggle() {
    if (!me) {
      router.push("/login");
      return;
    }
    setOn(!on);
    try {
      await api.bookmark(meetupId, !on);
    } catch {
      setOn(on);
    }
  }
  return (
    <Pressable
      accessibilityLabel={`${title} 찜하기`}
      accessibilityRole="button"
      aria-selected={on}
      onPress={toggle}
      style={{
        alignItems: "center",
        backgroundColor: "rgba(255,255,255,0.94)",
        borderRadius: 22,
        height: 44,
        justifyContent: "center",
        width: 44,
      }}
    >
      <Text style={{ color: on ? colors.warn : colors.ink, fontSize: 22, lineHeight: 26 }}>
        {on ? "♥" : "♡"}
      </Text>
    </Pressable>
  );
}
