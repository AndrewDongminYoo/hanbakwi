import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

const SIZE = 220;
const RADIUS = SIZE / 2;
const HOLE = 156;
/** The width of the text in the middle. Two lines of it stay inside the round hole. */
const TEXT_WIDTH = 124;
const LINE = 2;
/** A line would hide a part whose outer arc is shorter than this. */
const MIN_ARC = 8;

export interface DonutPart {
  color: string;
  /** In degrees, clockwise from the top. */
  from: number;
  to: number;
}

const arc = ({ from, to }: DonutPart) => ((to - from) * Math.PI * RADIUS) / 180;

/**
 * Draws a ring with plain views, as `PersonQr` does. A library for SVG would need native code.
 * The parts start at 0 and end at 360.
 */
export function Donut({
  children,
  label,
  parts,
}: {
  children: ReactNode;
  label: string;
  parts: readonly DonutPart[];
}) {
  // The border at the start of each part. The one before the first part is the last one.
  const lines = parts.filter((part, i) => {
    const before = parts.at(i - 1);
    return parts.length > 1 && before && arc(before) >= MIN_ARC && arc(part) >= MIN_ARC;
  });
  return (
    <View accessibilityLabel={label} accessibilityRole="image" accessible style={styles.donut}>
      {/* Each disc starts at the top and covers a part of the larger one below it. */}
      {[...parts].reverse().map((part) => (
        <Disc color={part.color} key={part.from} to={part.to} />
      ))}
      {lines.map(({ from }) => (
        <View key={from} style={[styles.full, { transform: [{ rotate: `${from}deg` }] }]}>
          <View style={styles.line} />
        </View>
      ))}
      <View style={styles.hole}>
        <View style={{ width: TEXT_WIDTH }}>{children}</View>
      </View>
    </View>
  );
}

/** The part of a disc from the top to this angle. */
function Disc({ color: backgroundColor, to }: { color: string; to: number }) {
  // Not two halves, because a thin gap could show between them.
  if (to >= 360) return <View style={[styles.full, { backgroundColor, borderRadius: RADIUS }]} />;
  // It covers the 180 degrees before `to`.
  const turned = (
    <View style={[styles.full, { transform: [{ rotate: `${to}deg` }] }]}>
      <View style={[styles.leftHalf, { backgroundColor }]} />
    </View>
  );
  if (to > 180)
    return (
      <>
        <View style={[styles.rightHalf, { backgroundColor }]} />
        {turned}
      </>
    );
  return (
    <View style={styles.rightClip}>
      <View style={[styles.full, { left: -RADIUS }]}>{turned}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  donut: { alignSelf: "center", height: SIZE, width: SIZE },
  full: { height: SIZE, left: 0, position: "absolute", top: 0, width: SIZE },
  hole: {
    alignItems: "center",
    backgroundColor: "#FFF",
    borderRadius: HOLE / 2,
    height: HOLE,
    justifyContent: "center",
    left: (SIZE - HOLE) / 2,
    position: "absolute",
    top: (SIZE - HOLE) / 2,
    width: HOLE,
  },
  leftHalf: {
    borderBottomLeftRadius: RADIUS,
    borderTopLeftRadius: RADIUS,
    height: SIZE,
    width: RADIUS,
  },
  line: { backgroundColor: "#FFF", height: RADIUS, left: RADIUS - LINE / 2, width: LINE },
  rightClip: {
    height: SIZE,
    left: RADIUS,
    overflow: "hidden",
    position: "absolute",
    top: 0,
    width: RADIUS,
  },
  rightHalf: {
    borderBottomRightRadius: RADIUS,
    borderTopRightRadius: RADIUS,
    height: SIZE,
    left: RADIUS,
    position: "absolute",
    top: 0,
    width: RADIUS,
  },
});
