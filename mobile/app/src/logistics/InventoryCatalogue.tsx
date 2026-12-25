import { View } from "react-native";
import type { InventoryPanelData } from "@/shared/lib/mobile-logistics";
import { Field } from "../controls";
import { t, tList } from "../copy";
import { isTabletDevice } from "../tabletDevice";
import { Button, Card, Label } from "../theme";
import type { InventoryRequest } from "./useInventoryRequest";

type Item = InventoryPanelData["items"][number];
const PAGE_SIZE = 24;

function Stepper({ item, request }: { item: Item; request: InventoryRequest }) {
  const amount = request.amounts[item.id] ?? 0;
  return (
    <View style={{ flexDirection: "row", gap: 9, alignItems: "center" }}>
      <Button
        secondary
        label="−"
        accessibilityLabel={t("T-5067", { material: item.name })}
        disabled={amount <= 0 || request.busy}
        onPress={() => request.add(item.id, -1, item.available)}
      />
      <Label>{amount}</Label>
      <Button
        secondary
        label="+"
        accessibilityLabel={t("T-5068", { material: item.name })}
        disabled={amount >= item.available || request.busy}
        onPress={() => request.add(item.id, 1, item.available)}
      />
    </View>
  );
}

function Material({ item, request }: { item: Item; request: InventoryRequest }) {
  return (
    <View style={{ gap: 4, paddingVertical: isTabletDevice ? 10 : 5 }}>
      <View
        style={
          isTabletDevice
            ? {
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                flexWrap: "wrap",
              }
            : { gap: 4 }
        }
      >
        <View
          style={
            isTabletDevice ? { flexGrow: 1, flexShrink: 1, flexBasis: 180, gap: 2 } : { gap: 4 }
          }
        >
          <Label kind="card">{item.name}</Label>
          <Label kind="secondary">
            {item.location} · {item.box} · {t("T-4309")}: {item.available}
          </Label>
        </View>
        {request.source && <Stepper item={item} request={request} />}
      </View>
    </View>
  );
}

function Pages({ request: { found, page, setPage } }: { request: InventoryRequest }) {
  const total = Math.ceil(found.length / PAGE_SIZE);
  const [previous, next] = tList("T-258");
  return (
    <View style={{ gap: 8 }}>
      <Label>{t("T-257", { n: page + 1, total })}</Label>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Button
          secondary
          label={previous}
          disabled={page === 0}
          onPress={() => setPage(page - 1)}
        />
        <Button
          secondary
          label={next}
          disabled={page + 1 >= total}
          onPress={() => setPage(page + 1)}
        />
      </View>
    </View>
  );
}

export function InventoryCatalogue({
  data,
  request,
}: {
  data: InventoryPanelData;
  request: InventoryRequest;
}) {
  const { found, page } = request;
  return (
    <Card>
      <Label kind="section">{t("T-4309")}</Label>
      {data.items.length > 0 ? (
        <>
          <Field label={t("T-250")} value={request.filter} change={request.search} />
          {found.slice(PAGE_SIZE * page, PAGE_SIZE * (page + 1)).map((item) => (
            <Material key={item.id} item={item} request={request} />
          ))}
          {found.length > PAGE_SIZE && <Pages request={request} />}
        </>
      ) : (
        <Label>{t("T-4358")}</Label>
      )}
      {!request.source && <Label kind="secondary">{t("T-4319")}</Label>}
    </Card>
  );
}
