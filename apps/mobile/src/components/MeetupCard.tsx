import {
  formatDateTime,
  formatWon,
  GENDER_NAMES,
  regionLabel,
  type MeetupCard as Card,
} from "@hanbakwi/domain";
import { Link } from "expo-router";
import { Pressable, ScrollView, View } from "react-native";
import { BookmarkButton } from "./BookmarkButton";
import { TableArt } from "./TableArt";
import { colors, T } from "./ui";

export function MeetupCard({
  bookmarked,
  card,
  width,
}: {
  bookmarked: boolean;
  card: Card;
  width?: number;
}) {
  return (
    <View style={{ width }}>
      <Link asChild href={{ params: { id: card.id }, pathname: "/meetup/[id]" }}>
        <Pressable accessibilityRole="link" style={{ gap: 2 }}>
          <TableArt id={card.id} />
          <T style={{ marginTop: 8 }} tone="accent">
            {formatDateTime(card.nextStartsAt)}
            {card.soldOut.map((g) => ` · ${GENDER_NAMES[g]} 마감`)}
          </T>
          <T numberOfLines={1} tone="strong">
            {card.title}
          </T>
          <T tone="muted">
            {regionLabel(card.regionId)}
            {card.scheduleCount > 1 ? ` · 일정 ${card.scheduleCount}개` : ""}
          </T>
          <T style={{ fontSize: 17 }} tone="strong">
            {formatWon(card.price)}~{" "}
            {card.price < card.listPrice && (
              <T style={{ color: colors.muted, textDecorationLine: "line-through" }} tone="muted">
                {formatWon(card.listPrice)}
              </T>
            )}
          </T>
        </Pressable>
      </Link>
      <View style={{ position: "absolute", right: 8, top: 8 }}>
        <BookmarkButton
          initial={bookmarked}
          key={String(bookmarked)}
          meetupId={card.id}
          title={card.title}
        />
      </View>
    </View>
  );
}

export function CardRail({
  bookmarkedIds,
  cards,
  title,
}: {
  bookmarkedIds: string[];
  cards: Card[];
  title: string;
}) {
  if (cards.length === 0) return null;
  return (
    <View style={{ gap: 12 }}>
      <T tone="h2">{title}</T>
      <ScrollView
        contentContainerStyle={{ gap: 14, paddingHorizontal: 16 }}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -16 }}
      >
        {cards.map((card) => (
          <MeetupCard
            bookmarked={bookmarkedIds.includes(card.id)}
            card={card}
            key={card.id}
            width={250}
          />
        ))}
      </ScrollView>
    </View>
  );
}
