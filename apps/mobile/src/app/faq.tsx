import { FAQ } from "@hanbakwi/domain";
import { View } from "react-native";
import { Screen, T } from "@/components/ui";

export default function Faq() {
  return (
    <Screen>
      {FAQ.map((group) => (
        <View key={group.title} style={{ gap: 16 }}>
          <T tone="h2">{group.title}</T>
          {group.items.map((item) => (
            <View key={item.q} style={{ gap: 4 }}>
              <T tone="strong">{item.q}</T>
              <T>{item.a}</T>
            </View>
          ))}
        </View>
      ))}
    </Screen>
  );
}
