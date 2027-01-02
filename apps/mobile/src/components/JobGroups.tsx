import { JOB_EXAMPLES, JOB_GROUP_HINT, JOB_GROUPS, type JobGroup } from "@hanbakwi/domain";
import { Pressable, View } from "react-native";
import { colors, T } from "./ui";

/** The choice of the own job group, with examples, because some people fit two. */
export function JobGroups({
  onChange,
  value,
}: {
  onChange: (group: JobGroup) => void;
  value: string | null;
}) {
  return (
    <View style={{ gap: 8 }}>
      <T tone="muted">{JOB_GROUP_HINT}</T>
      <View accessibilityLabel="직군" accessibilityRole="radiogroup" style={{ gap: 6 }}>
        {JOB_GROUPS.map((group) => {
          const on = group === value;
          return (
            <Pressable
              accessibilityRole="radio"
              aria-checked={on}
              key={group}
              onPress={() => onChange(group)}
              style={{
                borderColor: on ? colors.ink : colors.line,
                borderRadius: 12,
                borderWidth: on ? 2 : 1,
                minHeight: 44,
                paddingHorizontal: on ? 13 : 14,
                paddingVertical: on ? 7 : 8,
              }}
            >
              <T tone="strong">{group}</T>
              <T tone="muted">{JOB_EXAMPLES[group]}</T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
