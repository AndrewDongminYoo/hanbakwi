import { notificationsLabel } from "@hanbakwi/domain";
import { Ionicons } from "@react-native-vector-icons/ionicons";
import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { useSession } from "@/lib/session";
import { useFreshMember } from "@/lib/useFreshMember";
import { colors, styles } from "./ui";

/** The first row of a tab screen. */
export function TopBar({ children }: { children?: ReactNode }) {
  return (
    <View style={styles.between}>
      <View style={{ flex: 1 }}>{children}</View>
      <Bell />
    </View>
  );
}

function Bell() {
  const { me } = useSession();
  const router = useRouter();
  useFreshMember();
  if (!me) return null;
  return (
    <Pressable
      accessibilityLabel={notificationsLabel(me.unread)}
      accessibilityRole="button"
      onPress={() => router.push("/notifications")}
      style={{ alignItems: "center", height: 44, justifyContent: "center", width: 44 }}
    >
      <View>
        <Ionicons color={colors.ink} name="notifications-outline" size={24} />
        {me.unread > 0 && (
          <View
            style={{
              backgroundColor: colors.warn,
              borderColor: "#FFF",
              borderRadius: 7,
              borderWidth: 2,
              // 10 points inside the border.
              height: 14,
              position: "absolute",
              right: -2,
              top: -2,
              width: 14,
            }}
          />
        )}
      </View>
    </Pressable>
  );
}
