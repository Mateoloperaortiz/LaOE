import { BOOSTER_KINDS, type BoosterView } from "@/modules/participation";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { HiddenFields } from "@/shared/ui/HiddenFields";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { setBoosterTargetAction } from "../../../boosters/actions";

/** Apunta un booster disponible al reto, o suelta el que ya lo apunta. */
export function BoosterSelector({
  challengeId,
  available,
  saved,
  error,
}: {
  challengeId: string;
  available: readonly BoosterView[];
  saved: boolean;
  error: string;
}) {
  const targeted = available.find(
    (item) => item.target?.kind === "CHALLENGE" && item.target.id === challengeId,
  );
  const names = tLabels("T-2451", BOOSTER_KINDS);
  const [none, option] = tList("T-2578");
  const [, , , , apply, release] = tList("T-2420");
  return (
    <section className="flex flex-col gap-3" aria-labelledby="booster-titulo">
      <h2 id="booster-titulo" className="eyebrow text-xs">
        {t("T-2452")}
      </h2>
      {targeted ? (
        <p className="text-sm font-semibold">
          {t("T-2415", {
            booster: names[targeted.kind] ?? targeted.kind,
          })}
        </p>
      ) : null}
      <ActionForm action={setBoosterTargetAction} className="flex flex-wrap items-end gap-3">
        <HiddenFields
          values={{
            target: `challenge:${challengeId}`,
            back: `/app/gh-points/retos/${challengeId}`,
            currentBoosterId: targeted?.id ?? "",
          }}
        />
        <label className="flex flex-col gap-1 text-sm font-semibold">
          <select
            name="boosterId"
            defaultValue={targeted?.id ?? ""}
            className="rounded-xl border border-borde bg-fondo px-3 py-2"
          >
            <option value="">{none}</option>
            {available.map((item) => (
              <option key={item.id} value={item.id}>
                {option
                  .replace("{booster}", names[item.kind] ?? item.kind)
                  .replace("{fecha}", formatDate(item.expiresAt))}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" name="op" value="apuntar" className="boton-secundario">
          {apply}
        </button>
        {targeted ? (
          <button type="submit" name="op" value="quitar" className="boton-secundario text-sm">
            {release}
          </button>
        ) : null}
      </ActionForm>
      <DoneNotice>{saved ? t("T-259") : null}</DoneNotice>
      <ErrorNotice>{error}</ErrorNotice>
    </section>
  );
}
