import type { ReactNode } from "react";
import { ActivityIndicator, View } from "react-native";
import type { Screen } from "../api";
import { t } from "../copy";
import { LogisticsPanel } from "../logistics/LogisticsPanel";
import { MemberHomeHeader } from "../MemberHomeHeader";
import { DeliveryView } from "../operations/DeliveryView";
import { TabletGamesHeader } from "../TabletCatalogue";
import { TabletHome } from "../TabletHome";
import { TabletAlumniNotice } from "../TabletMemberCards";
import { TabletPhotos } from "../TabletPhotos";
import { Button, Card, ErrorText, Label, useColors } from "../theme";
import type { Layout } from "./layout";
import type { ScreenSource } from "./useScreen";
import type { ScreenActions } from "./useScreenActions";

/** Lo que va encima de la lista: título, cabeceras propias, módulos en vivo y avisos de carga. */
export function ScreenHeader({
  path,
  layout,
  source,
  focused,
  actions,
  children,
}: {
  path: string;
  layout: Layout;
  source: ScreenSource;
  focused: boolean;
  actions: ScreenActions;
  children: ReactNode;
}) {
  const { desktop } = layout;
  const { screen, error, refresh } = source;
  return (
    <View style={{ gap: 8, marginBottom: screen ? (desktop ? 24 : 20) : 0 }}>
      {children}
      {screen && <Heading path={path} layout={layout} screen={screen} actions={actions} />}
      {screen?.delivery && focused && (
        <DeliveryView
          key={screen.delivery.id + screen.delivery.status}
          delivery={screen.delivery}
          reservation={layout.reservation?.rows[0]}
          refresh={refresh}
        />
      )}
      {screen?.logistics &&
        (focused || ["availability", "inventory"].includes(screen.logistics.kind)) && (
          <LogisticsPanel
            screen={screen}
            polls={layout.polls}
            open={actions.open}
            reload={refresh}
          />
        )}
      {!screen && <FirstLoad desktop={desktop} source={source} />}
      {!actions.form && <ErrorText text={actions.error} />}
      {(!desktop || screen) && error && <LoadError error={error} retry={refresh} />}
    </View>
  );
}

function Heading({
  path,
  layout,
  screen,
  actions,
}: {
  path: string;
  layout: Layout;
  screen: Screen;
  actions: ScreenActions;
}) {
  const { desktop, innerWidth } = layout;
  const { open, activate } = actions;
  if (layout.photos)
    return <TabletPhotos screen={screen} path={path} width={innerWidth} open={activate} />;
  if (layout.home)
    return (
      <TabletHome
        screen={screen}
        width={innerWidth}
        open={activate}
        onRowPress={actions.pressRow}
        busy={actions.busy}
      />
    );
  if (desktop && layout.games) return <TabletGamesHeader screen={screen} open={activate} />;
  // En estas pantallas el título lo pone `TabletPageHeading`.
  if (layout.workspace) return null;
  return (
    <>
      <Title screen={screen} alumni={desktop && layout.page === "/app/egresados"} open={open} />
      {screen.links && (
        <View style={{ gap: 8, flexDirection: "row", flexWrap: "wrap" }}>
          {screen.links.map((link) => (
            <Button
              secondary
              key={link.id}
              label={link.title}
              onPress={() => void activate(link.href)}
            />
          ))}
        </View>
      )}
    </>
  );
}

function Title({
  screen,
  alumni,
  open,
}: {
  screen: Screen;
  alumni: boolean;
  open: (path: string) => void;
}) {
  const c = useColors();
  // La casa manda el aviso de egresados en el segundo renglón del subtítulo.
  const [subtitle, notice] = alumni ? (screen.subtitle ?? "").split("\n") : [screen.subtitle];
  return (
    <>
      {screen.eyebrow && (
        <Label kind="label" color={c.muted}>
          {screen.eyebrow}
        </Label>
      )}
      {screen.home ? (
        <MemberHomeHeader screen={screen} home={screen.home} open={open} />
      ) : (
        <>
          <Label kind="title">{screen.title}</Label>
          {subtitle && <Label color={c.muted}>{subtitle}</Label>}
          {notice && <TabletAlumniNotice text={notice} />}
        </>
      )}
    </>
  );
}

function FirstLoad({
  desktop,
  source: { loading, error, refresh },
}: {
  desktop: boolean;
  source: ScreenSource;
}) {
  const c = useColors();
  const spinner = loading && (
    <ActivityIndicator
      accessibilityLabel={t("T-3020")}
      size="large"
      color={c.action}
      style={desktop ? undefined : { marginTop: 48 }}
    />
  );
  if (!desktop) return spinner;
  if (!loading && !error) return null;
  return (
    <Card style={{ alignSelf: "center", width: "100%", maxWidth: 520, marginTop: 32 }}>
      {spinner}
      {error && <LoadError error={error} retry={refresh} />}
    </Card>
  );
}

function LoadError({ error, retry }: { error: string; retry: () => void }) {
  return (
    <>
      <ErrorText text={error} />
      <Button label={t("T-245")} onPress={retry} />
    </>
  );
}
