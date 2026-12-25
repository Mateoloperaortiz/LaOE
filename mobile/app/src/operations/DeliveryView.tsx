import { useState } from "react";
import { useWindowDimensions, View } from "react-native";
import type { Delivery, DeliveryItem } from "../../../../src/shared/lib/mobile-delivery";
import type { Row } from "../api";
import { t } from "../copy";
import { QRReader } from "../Scanner";
import { Button, Card, ErrorText, Label, useColors } from "../theme";
import { DeliveryInput } from "./DeliveryInput";
import { MaterialRow } from "./MaterialRow";
import { type DeliveryTask, useDelivery } from "./useDelivery";

type Reservation = Pick<Row, "title" | "meta" | "detail">;
type Props = { delivery: Delivery; task: DeliveryTask };

function MaterialReader({ task, guided }: { task: DeliveryTask; guided: boolean }) {
  const { code, blocked, add } = task;
  return (
    <>
      <QRReader
        formats={["qr", "code128"]}
        showPhoto={false}
        station={guided}
        disabled={blocked}
        accept={add}
        labels={{
          buttons: [t("T-4366"), t("T-4367")],
          cameraError: t("T-5295"),
          photoError: t("T-5295"),
          noCode: t("T-4371"),
          invalid: t("T-4371"),
        }}
      />
      <Label kind="card">{t("T-4369")}</Label>
      <DeliveryInput
        label={t("T-4369")}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={160}
        editable={!blocked}
        value={code}
        onChangeText={task.setCode}
        onSubmitEditing={() => add(code)}
      />
      <Button secondary disabled={blocked || !code} label={t("T-4370")} onPress={() => add(code)} />
    </>
  );
}

function LatestRead({ item, guided }: { item: DeliveryItem | undefined; guided: boolean }) {
  const c = useColors();
  if (!item) return null;
  return (
    <View
      style={
        guided ? { borderLeftColor: c.orange, borderLeftWidth: 3, paddingLeft: 12, gap: 2 } : {}
      }
    >
      <Label kind="label" color={c.muted}>
        {t("T-5071")}
      </Label>
      <Label kind="card">{item.name}</Label>
      <Label kind="secondary" selectable>
        {[guided && item.code, item.place].filter(Boolean).join(" · ")}
      </Label>
    </View>
  );
}

function ReturnNote({ task }: { task: DeliveryTask }) {
  return (
    <>
      <Label>{t("T-4380")}</Label>
      <DeliveryInput
        label={t("T-4380")}
        value={task.draft.note}
        onChangeText={(note) => task.edit({ note })}
        editable={!task.blocked}
        maxLength={2000}
        multiline
      />
    </>
  );
}

function Notice({ text }: { text: string }) {
  return text ? (
    <Label kind="secondary" accessibilityLiveRegion="polite">
      {text}
    </Label>
  ) : null;
}

/** Los materiales leídos, el más reciente primero, y el último que se leyó. */
function readMaterials({ delivery, task: { draft, lastRead } }: Props) {
  const byCode = new Map(delivery.items.map((item) => [item.code, item]));
  const read = draft.scans.map((code) => byCode.get(code)).filter((item) => !!item);
  return { read, last: byCode.get(lastRead || read[0]?.code || "") };
}

function PlainDelivery({ delivery, task }: Props) {
  const returning = delivery.status === "OUT";
  const { read, last } = readMaterials({ delivery, task });
  const title = t(returning ? "T-4376" : "T-4375");
  return (
    <View style={{ gap: 12 }}>
      <Label kind="section">{title}</Label>
      <MaterialReader task={task} guided={false} />
      <LatestRead item={last} guided={false} />
      <Label kind="section">{t("T-4374")}</Label>
      {read.map((item) => (
        <MaterialRow
          key={item.code}
          item={item}
          task={task}
          returning={returning}
          guided={false}
          latest={false}
        />
      ))}
      {returning && <ReturnNote task={task} />}
      <Notice text={task.notice} />
      <ErrorText text={task.error} />
      <Button
        label={title}
        disabled={!task.draft.scans.length}
        busy={task.busy}
        onPress={() => void task.send()}
      />
    </View>
  );
}

function ReservationSummary({ reservation }: { reservation: Reservation }) {
  const c = useColors();
  return (
    <Card>
      {reservation.meta && (
        <Label kind="label" color={c.muted}>
          {reservation.meta}
        </Label>
      )}
      <Label kind="section">{reservation.title}</Label>
      {reservation.detail && <Label kind="secondary">{reservation.detail}</Label>}
    </Card>
  );
}

function Progress({ count, total }: { count: number; total: number }) {
  const c = useColors();
  const label = t("T-5291", { n: count, total });
  return (
    <>
      <Label kind="card" accessibilityLiveRegion="polite">
        {label}
      </Label>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={label}
        accessibilityValue={{ min: 0, max: total, now: count }}
        style={{ height: 6, borderRadius: 4, overflow: "hidden", backgroundColor: c.subtle }}
      >
        <View
          style={{
            width: `${total ? (count / total) * 100 : 0}%`,
            height: 6,
            backgroundColor: c.orange,
          }}
        />
      </View>
    </>
  );
}

/** Con la reserva a la vista se marca cada material y no se manda nada que no cuadre. */
function GuidedDelivery({ delivery, task, reservation }: Props & { reservation: Reservation }) {
  const [width, setWidth] = useState(0);
  const { fontScale } = useWindowDimensions();
  const split = width >= 670 && width / fontScale >= 580;
  const readerWidth = Math.round((width - 16) * 0.38);
  const returning = delivery.status === "OUT";
  const { plan } = task;
  const { last } = readMaterials({ delivery, task });
  const partialReturn = returning && plan.partial && plan.count > 0;
  const summary = <ReservationSummary reservation={reservation} />;
  return (
    <View
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={{
        flexDirection: split ? "row" : "column",
        gap: 16,
        alignItems: split ? "flex-start" : "stretch",
      }}
    >
      {!split && summary}
      <Card style={split ? { width: readerWidth } : undefined}>
        <Label kind="section">{t("T-5290")}</Label>
        <Label kind="secondary">{t("T-4383")}</Label>
        <MaterialReader task={task} guided />
        <ErrorText text={task.error} />
      </Card>
      <View style={[{ gap: 12 }, split && { width: width - readerWidth - 16 }]}>
        {split && summary}
        <Card>
          <Label kind="section">{t("T-4374")}</Label>
          <Progress count={plan.count} total={plan.items.length} />
          <LatestRead item={last} guided />
          <Notice text={task.notice} />
          {returning && <ReturnNote task={task} />}
          <ErrorText text={plan.error ? t(plan.error) : null} />
          <Button
            label={t(partialReturn ? "T-5294" : returning ? "T-4376" : "T-4375")}
            disabled={!plan.ready && !task.draft.pending}
            busy={task.busy}
            onPress={() => void task.send()}
          />
          {plan.items.map((item) => (
            <MaterialRow
              key={item.code}
              item={item}
              task={task}
              returning={returning}
              guided
              latest={last?.code === item.code}
            />
          ))}
        </Card>
      </View>
    </View>
  );
}

export function DeliveryView({
  delivery,
  reservation,
  refresh,
}: {
  delivery: Delivery;
  reservation?: Reservation;
  refresh: () => void;
}) {
  const task = useDelivery(delivery, !!reservation, refresh);
  return reservation ? (
    <GuidedDelivery delivery={delivery} task={task} reservation={reservation} />
  ) : (
    <PlainDelivery delivery={delivery} task={task} />
  );
}
