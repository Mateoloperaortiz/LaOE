import type { readCatalog } from "@/modules/inventory";
import { t } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Button, buttonClass } from "@/shared/ui/Button";
import { DetailPanel } from "@/shared/ui/DetailPanel";
import { Field, Select, TextInput } from "@/shared/ui/Field";
import { adjustStockAction, createItemAction, updateItemAction } from "../actions";
import { ReasonField, UnitCheckboxes } from "./fields";
import { INVENTORY_PATHS } from "./tabs";

type Item = Awaited<ReturnType<typeof readCatalog>>[number];
type ItemProps = { item: Item };

/** Cómo se lleva la cuenta de un material: por unidad identificada o por cantidad. */
export function modeLabel(mode: Item["mode"]): string {
  return t(mode === "UNIT" ? "T-4336" : "T-4337");
}

export function ItemPanel({ item }: ItemProps) {
  return (
    <DetailPanel
      title={item.name}
      eyebrow={<code>{item.code}</code>}
      closeHref={INVENTORY_PATHS.materiales}
      closeLabel={t("T-4407")}
    >
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <dt className="text-tinta-secundaria">{t("T-4310")}</dt>
        <dd className="font-semibold">{item.total}</dd>
        <dt className="text-tinta-secundaria">{t("T-4399")}</dt>
        <dd className="font-semibold">{item.quarantined}</dd>
        <dt className="text-tinta-secundaria">{t("T-4335")}</dt>
        <dd>{modeLabel(item.mode)}</dd>
      </dl>
      <Link
        href={`/admin/inventario/etiquetas?material=${item.id}`}
        className={buttonClass({ variant: "secundaria", area: "operacion", size: "compacto" })}
      >
        {t("T-4404")}
      </Link>
      <ItemForm item={item} />
      <StockForm item={item} />
      {item.mode === "UNIT" ? (
        <>
          <UnitStateForm item={item} intent="remove" />
          <UnitStateForm item={item} intent="release" />
        </>
      ) : null}
    </DetailPanel>
  );
}

function ItemForm({ item }: ItemProps) {
  return (
    <form action={updateItemAction} className="flex flex-col gap-3">
      <input type="hidden" name="itemId" value={item.id} />
      <h3 className="font-semibold">{t("T-4342")}</h3>
      <Field id="editar-nombre" label={t("T-4334")}>
        <TextInput
          id="editar-nombre"
          name="name"
          defaultValue={item.name}
          minLength={2}
          maxLength={160}
          required
        />
      </Field>
      <Field id="editar-ubicacion" label={t("T-4311")}>
        <TextInput
          id="editar-ubicacion"
          name="location"
          defaultValue={item.location}
          maxLength={160}
          required
        />
      </Field>
      <Field id="editar-caja" label={t("T-4312")}>
        <TextInput id="editar-caja" name="box" defaultValue={item.box} maxLength={160} required />
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="active" defaultChecked={item.active} />
        {t("T-4397")}
      </label>
      <Button type="submit" area="operacion" className="self-start">
        {t("T-4342")}
      </Button>
    </form>
  );
}

function StockForm({ item }: ItemProps) {
  return (
    <form action={adjustStockAction} className="flex flex-col gap-3">
      <input type="hidden" name="itemId" value={item.id} />
      <h3 className="font-semibold">{t("T-4339")}</h3>
      <Field id="ajuste-delta" label={t("T-4340")}>
        <TextInput
          id="ajuste-delta"
          name="delta"
          type="number"
          step="1"
          min={item.mode === "UNIT" ? 0 : -10000}
          max="10000"
          defaultValue="0"
          required
        />
      </Field>
      {item.mode === "QUANTITY" ? (
        <Field id="ajuste-liberar" label={t("T-4341")}>
          <TextInput
            id="ajuste-liberar"
            name="releaseQuarantine"
            type="number"
            min="0"
            max={item.quarantined}
            step="1"
            defaultValue="0"
          />
        </Field>
      ) : null}
      <ReasonField id="ajuste-motivo" />
      <Button type="submit" variant="secundaria" area="operacion" className="self-start">
        {t("T-4339")}
      </Button>
    </form>
  );
}

/** Da de baja unidades disponibles o devuelve al servicio las que están en revisión. */
function UnitStateForm({ item, intent }: ItemProps & { intent: "remove" | "release" }) {
  const units = item.units.filter(
    (unit) => unit.state === (intent === "remove" ? "AVAILABLE" : "QUARANTINED"),
  );
  if (units.length === 0) return null;
  return (
    <form action={adjustStockAction} className="flex flex-col gap-3">
      <input type="hidden" name="itemId" value={item.id} />
      <input type="hidden" name="intent" value={intent} />
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 font-semibold">
          {t(intent === "remove" ? "T-4401" : "T-4341")}
        </legend>
        <UnitCheckboxes units={units} />
      </fieldset>
      <ReasonField id={`unidades-${intent}-motivo`} />
      <Button type="submit" variant="secundaria" area="operacion" className="self-start">
        {t("T-4342")}
      </Button>
    </form>
  );
}

export function NewItemPanel() {
  return (
    <DetailPanel
      title={t("T-4333")}
      closeHref={INVENTORY_PATHS.materiales}
      closeLabel={t("T-4407")}
    >
      <form action={createItemAction} className="flex flex-col gap-3">
        <Field id="nuevo-nombre" label={t("T-4334")}>
          <TextInput id="nuevo-nombre" name="name" minLength={2} maxLength={160} required />
        </Field>
        <Field id="nuevo-modo" label={t("T-4335")}>
          <Select id="nuevo-modo" name="mode" defaultValue="UNIT">
            <option value="UNIT">{modeLabel("UNIT")}</option>
            <option value="QUANTITY">{modeLabel("QUANTITY")}</option>
          </Select>
        </Field>
        <Field id="nuevo-total" label={t("T-4310")}>
          <TextInput
            id="nuevo-total"
            name="total"
            type="number"
            min="1"
            max="10000"
            step="1"
            required
          />
        </Field>
        <Field id="nuevo-ubicacion" label={t("T-4311")}>
          <TextInput id="nuevo-ubicacion" name="location" maxLength={160} required />
        </Field>
        <Field id="nuevo-caja" label={t("T-4312")}>
          <TextInput id="nuevo-caja" name="box" maxLength={160} required />
        </Field>
        <Button type="submit" area="operacion" className="self-start">
          {t("T-4338")}
        </Button>
      </form>
    </DetailPanel>
  );
}
