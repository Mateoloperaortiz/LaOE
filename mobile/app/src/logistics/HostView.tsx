import { useState } from "react";
import { View } from "react-native";
import { t, tList } from "../copy";
import { QRReader } from "../Scanner";
import { isTabletDevice } from "../tabletDevice";
import { Button, Card, ErrorText, Label } from "../theme";
import { Field } from "./controls";
import { looksLikeCarnet } from "./hostQueue";
import { TabletWorkArea } from "./TabletWorkArea";
import type { HostPanelData } from "./types";
import { countText, useHostReader } from "./useHostReader";

function CarnetReader({ data, reload }: { data: HostPanelData; reload: () => void }) {
  const reader = useHostReader(data, reload);
  const { connect, feedback, pending, working, rejected } = reader;
  return (
    <Card>
      {isTabletDevice && <Label kind="section">{tList("T-616")[0]}</Label>}
      {data.canRegister ? (
        <QRReader
          station={isTabletDevice}
          disabled={!reader.enabled}
          labels={{
            buttons: tList("T-616"),
            cameraError: t("T-617"),
            photoError: t("T-3256"),
            noCode: t("T-618"),
            invalid: t("T-618"),
          }}
          accept={(token) => {
            if (!looksLikeCarnet(token) || !connect.current) return false;
            void connect.current.scan(token);
            return true;
          }}
        />
      ) : (
        <Label>{t("T-620")}</Label>
      )}
      {feedback?.ok ? (
        <Label accessibilityLiveRegion="polite">{feedback.message}</Label>
      ) : (
        <ErrorText text={feedback?.message ?? null} />
      )}
      {pending > 0 && (
        <>
          <Label>{countText("T-5007", 1, pending)}</Label>
          <Button
            secondary
            busy={working}
            label={tList("T-5221")[working ? 1 : 0]}
            onPress={() => void connect.current?.flush()}
          />
        </>
      )}
      {rejected.length > 0 && (
        <>
          <Label kind="card">{tList("T-5222")[0]}</Label>
          {rejected.map((m) => (
            <Label key={m.id}>{m.message}</Label>
          ))}
          <Button secondary label={tList("T-5222")[1]} onPress={reader.clearRejected} />
        </>
      )}
    </Card>
  );
}

function PersonSearch({ data, open }: { data: HostPanelData; open: (href: string) => void }) {
  const [q, setQ] = useState(data.q);
  const base = `/admin/ocasiones/${data.occasionId}/anfitrion`;
  const query = q.trim();
  return (
    <Card>
      {isTabletDevice && <Label kind="section">{tList("T-598")[0]}</Label>}
      <Field label={t("T-599")} value={q} change={setQ} limit={160} />
      <Button
        secondary
        label={t("T-250")}
        onPress={() => open(query ? `${base}?q=${encodeURIComponent(query)}` : base)}
      />
    </Card>
  );
}

export function HostView({
  data,
  open,
  reload,
}: {
  data: HostPanelData;
  open: (href: string) => void;
  reload: () => void;
}) {
  const reader = <CarnetReader data={data} reload={reload} />;
  const search = data.canRegister && <PersonSearch data={data} open={open} />;
  if (isTabletDevice) return <TabletWorkArea first={reader} second={search} firstShare={0.52} />;
  return (
    <View style={{ gap: 12, marginVertical: 8 }}>
      {reader}
      {search}
    </View>
  );
}
