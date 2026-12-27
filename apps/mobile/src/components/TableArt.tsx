import { tableArt } from "@hanbakwi/domain";
import { useState } from "react";
import { View, type DimensionValue } from "react-native";

/** Same picture as the web SVG, drawn with round views and cropped to the box. */
export function TableArt({
  aspectRatio = 1.5,
  id,
  radius = 16,
}: {
  aspectRatio?: number;
  id: string;
  radius?: number;
}) {
  const [width, setWidth] = useState(0);
  const art = tableArt(id);
  const offset = (width - width / aspectRatio) / 2;
  const full: DimensionValue = "100%";
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{
        aspectRatio,
        backgroundColor: art.background,
        borderRadius: radius,
        overflow: "hidden",
        width: full,
      }}
    >
      {width > 0 &&
        art.circles.map((c, i) => (
          <View
            key={i}
            style={{
              backgroundColor: c.color,
              borderRadius: c.r * width,
              height: c.r * 2 * width,
              left: (c.x - c.r) * width,
              position: "absolute",
              top: (c.y - c.r) * width - offset,
              width: c.r * 2 * width,
            }}
          />
        ))}
    </View>
  );
}
