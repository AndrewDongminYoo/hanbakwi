import { personText } from "@hanbakwi/domain";
import { useMemo } from "react";
import { View } from "react-native";
import { encode } from "uqr";

const SIZE = 200;

/** Draws the code with plain views. It needs no network and no image library. */
export function PersonQr({ value }: { value: string }) {
  const rows = useMemo(() => {
    const { data } = encode(personText(value), { border: 4 });
    return data.map((row) => {
      const runs: Array<{ dark: boolean; length: number }> = [];
      for (const dark of row) {
        const last = runs[runs.length - 1];
        if (last?.dark === dark) last.length += 1;
        else runs.push({ dark, length: 1 });
      }
      return runs;
    });
  }, [value]);
  // Whole points, because a gap between two modules can make the code unreadable.
  const module = Math.floor(SIZE / rows.length);
  return (
    <View
      accessibilityLabel="내 QR 코드"
      accessibilityRole="image"
      accessible
      style={{ alignSelf: "center", backgroundColor: "#FFF" }}
    >
      {rows.map((runs, y) => (
        <View key={y} style={{ flexDirection: "row", height: module }}>
          {runs.map((run, x) => (
            <View
              key={x}
              style={{
                backgroundColor: run.dark ? "#000" : "#FFF",
                height: module,
                width: run.length * module,
              }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}
