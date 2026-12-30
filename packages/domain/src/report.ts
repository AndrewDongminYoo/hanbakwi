import {
  IMPRESSION_GROUPS,
  IMPRESSIONS,
  type ImpressionGroup,
  type ImpressionId,
} from "./answers.ts";

export interface ReportItem {
  count: number;
  id: ImpressionId;
  /** Of the conversations, so a group can add up to more than 100. */
  percent: number;
  /** One of the most frequent phrases of its group. */
  top: boolean;
}

export interface ReportGroup {
  id: ImpressionGroup;
  /** Only received phrases, the most frequent one first. */
  items: ReportItem[];
}

/** `received` has one entry for each conversation, also an empty one. */
export function impressionReport(received: ReadonlyArray<readonly ImpressionId[]>): {
  conversations: number;
  givers: number;
  groups: ReportGroup[];
} {
  const conversations = received.length;
  const groups = IMPRESSION_GROUPS.map((group) => {
    const counted = IMPRESSIONS.filter((i) => i.group === group.id)
      .map(({ id }) => ({ count: received.filter((ids) => ids.includes(id)).length, id }))
      .filter((i) => i.count > 0)
      // The sort is stable, so phrases with the same count keep the order of the list.
      .sort((a, b) => b.count - a.count);
    const items = counted.map(({ count, id }) => ({
      count,
      id,
      // The multiplication comes first, because 29 / 200 * 100 is slightly below 14.5.
      percent: Math.round((count * 100) / conversations),
      top: count === counted[0]?.count,
    }));
    return { id: group.id, items };
  });
  return { conversations, givers: received.filter((ids) => ids.length > 0).length, groups };
}

/** The parts of a ring in degrees, clockwise from the top. */
export function ringParts(counts: readonly number[]): Array<{ from: number; to: number }> {
  const total = counts.reduce((sum, count) => sum + count, 0);
  let before = 0;
  return counts.map((count) => {
    const from = (before * 360) / total;
    before += count;
    return { from, to: (before * 360) / total };
  });
}
