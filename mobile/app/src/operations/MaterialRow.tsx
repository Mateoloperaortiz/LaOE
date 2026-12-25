import { Pressable, Switch, View } from "react-native";
import type { DeliveryItem } from "../../../../src/shared/lib/mobile-delivery";
import { t } from "../copy";
import { Button, Label, useColors } from "../theme";
import { DeliveryInput } from "./DeliveryInput";
import type { DeliveryTask } from "./useDelivery";

type Props = { item: DeliveryItem; task: DeliveryTask };

/** Marca «leído» o «falta leer» de la entrega con reserva; lo leído se quita tocándola. */
function ReadMark({ item, task }: Props) {
  const c = useColors();
  if (!task.draft.scans.includes(item.code))
    return (
      <Label kind="label" color={c.muted}>
        {t("T-5293")}
      </Label>
    );
  return (
    <Pressable
      disabled={task.blocked}
      accessibilityRole="button"
      accessibilityLabel={[t("T-5292"), item.name, t("T-4373"), item.code].join(". ")}
      onPress={() => task.remove(item)}
      style={({ pressed }) => ({
        minHeight: 48,
        justifyContent: "center",
        alignItems: "flex-end",
        opacity: pressed ? 0.65 : 1,
      })}
    >
      <Label kind="label">{t("T-5292")}</Label>
      <Label kind="secondary" style={{ textDecorationLine: "underline" }}>
        {t("T-4373")}
      </Label>
    </Pressable>
  );
}

function UnitDamage({ item, task: { draft, blocked, edit } }: Props) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Label>{t("T-4379")}</Label>
      <Switch
        accessibilityLabel={t("T-4379")}
        disabled={blocked}
        value={draft.damaged.includes(item.code)}
        onValueChange={(on) =>
          edit({
            damaged: on
              ? [...draft.damaged, item.code]
              : draft.damaged.filter((v) => v !== item.code),
          })
        }
      />
    </View>
  );
}

function ReturnedAmounts({ item, task: { draft, blocked, edit } }: Props) {
  const fields = [
    { key: "quantities", label: t("T-4378"), initial: item.quantity },
    { key: "damagedQuantities", label: t("T-4379"), initial: 0 },
  ] as const;
  return (
    <>
      <Label>
        {t("T-4377")} · {item.quantity}
      </Label>
      {fields.map(({ key, label, initial }) => (
        <View key={key} style={{ gap: 4 }}>
          <Label>{label}</Label>
          <DeliveryInput
            label={label}
            editable={!blocked}
            keyboardType="number-pad"
            value={String(draft[key][item.lineId] ?? initial)}
            onChangeText={(s) => {
              if (/^\d{0,5}$/.test(s)) edit({ [key]: { ...draft[key], [item.lineId]: Number(s) } });
            }}
          />
        </View>
      ))}
    </>
  );
}

export function MaterialRow({
  item,
  task,
  returning,
  guided,
  latest,
}: Props & { returning: boolean; guided: boolean; latest: boolean }) {
  const c = useColors();
  const Return = item.unitId ? UnitDamage : ReturnedAmounts;
  return (
    <View
      style={
        guided
          ? {
              paddingVertical: 10,
              paddingHorizontal: 12,
              gap: 6,
              backgroundColor: latest ? c.selected : c.surface,
              borderTopColor: c.line,
              borderTopWidth: 1,
            }
          : { gap: 6, padding: 14, backgroundColor: c.surface, borderRadius: 12 }
      }
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Label kind="card">{item.name}</Label>
          <Label kind="secondary" selectable>
            {[item.code, item.place].filter(Boolean).join(" · ")}
          </Label>
        </View>
        {guided && <ReadMark item={item} task={task} />}
      </View>
      {returning && task.draft.scans.includes(item.code) && <Return item={item} task={task} />}
      {!guided && (
        <Button
          secondary
          disabled={task.blocked}
          label={t("T-4373")}
          accessibilityLabel={`${t("T-4373")} ${item.code}`}
          onPress={() => task.remove(item)}
        />
      )}
    </View>
  );
}
