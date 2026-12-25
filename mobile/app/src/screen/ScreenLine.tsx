import { Pressable, View } from "react-native";
import type { Screen, Section } from "../api";
import { GameCard } from "../GameCatalogue";
import { NativePush } from "../Push";
import { Scanner } from "../Scanner";
import { TabletCatalogueSection } from "../TabletCatalogue";
import { TabletDirectory } from "../TabletDirectory";
import { TabletMemberCard } from "../TabletMemberCards";
import { TabletLinks } from "../TabletPage";
import { TabletPhotoRow } from "../TabletPhotos";
import { Label, useColors } from "../theme";
import type { Layout } from "./layout";
import type { Line } from "./lines";
import { ScreenRow } from "./ScreenRow";
import type { ScreenActions } from "./useScreenActions";

export function ScreenLine({
  line,
  layout,
  screen,
  focused,
  actions,
}: {
  line: Line;
  layout: Layout;
  screen: Screen;
  focused: boolean;
  actions: ScreenActions;
}) {
  const { page, innerWidth } = layout;
  const { open, activate, pressRow } = actions;
  const { section } = line;
  const busy = !!actions.busy;
  const memberCard = { path: page, sections: screen.sections, open, focused };
  switch (line.kind) {
    case "attendance":
      return (
        <View style={{ flexDirection: "row", gap: 20, marginBottom: 24 }}>
          {[section, line.card].map((card) => (
            <View key={card.id} style={{ flex: 1, minWidth: 0 }}>
              <TabletMemberCard {...memberCard} section={card} />
            </View>
          ))}
        </View>
      );
    case "member-card":
      return (
        <View style={{ marginBottom: layout.desktop ? 32 : 16 }}>
          <TabletMemberCard {...memberCard} section={section} />
        </View>
      );
    case "directory":
      return (
        <TabletDirectory
          path={page}
          section={section}
          width={innerWidth}
          execute={actions.execute}
          busy={busy}
        />
      );
    case "catalogue":
      return (
        <TabletCatalogueSection
          kind={line.catalogue}
          section={section}
          open={activate}
          width={innerWidth}
        />
      );
    case "photo-strip":
      return <TabletPhotoRow group={line.group} open={activate} />;
    case "tablet-links":
      return <TabletLinks rows={line.rows} open={pressRow} busy={busy} />;
    case "section":
      return <SectionHeading section={section} open={open} focused={focused} />;
    case "row": {
      const { row } = line;
      if (layout.games && row.href && ["color", "catalogue"].includes(section.id))
        return (
          <GameCard
            hero={section.id === "color"}
            title={section.title ?? row.title}
            row={row}
            open={open}
          />
        );
      return <ScreenRow line={line} reader={layout.reader} focused={focused} actions={actions} />;
    }
  }
}

function SectionHeading({
  section: { id, title, link, description },
  open,
  focused,
}: {
  section: Section;
  open: (path: string) => void;
  focused: boolean;
}) {
  const c = useColors();
  return (
    <View style={{ gap: 12, marginTop: 8, marginBottom: 12 }}>
      {title && (
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "baseline",
            justifyContent: "space-between",
            gap: 6,
          }}
        >
          <Label kind="section">{title}</Label>
          {link && (
            <Pressable
              accessibilityRole="link"
              hitSlop={5}
              onPress={() => open(link.href)}
              style={{ minHeight: 44, justifyContent: "center" }}
            >
              <Label kind="secondary" color={c.action} style={{ textDecorationLine: "underline" }}>
                {link.title}
              </Label>
            </Pressable>
          )}
        </View>
      )}
      {description && (
        <Label kind="label" color={c.muted}>
          {description}
        </Label>
      )}
      {id === "scanner" && focused && <Scanner open={open} />}
      {id === "native-push" && <NativePush />}
    </View>
  );
}
