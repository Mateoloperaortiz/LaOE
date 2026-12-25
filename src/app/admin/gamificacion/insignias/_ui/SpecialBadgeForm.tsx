import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { controlClass } from "@/shared/ui/field-class";
import { createSpecialBadgeAction } from "../actions";

type Target = { id: string; title: string };

/** Alta de una edición especial, ligada a una ocasión o a un reto del semestre. */
export function SpecialBadgeForm({
  occasions,
  challenges,
}: {
  occasions: readonly Target[];
  challenges: readonly Target[];
}) {
  const [name, description, link, occasion, challenge] = tList("T-2543");
  return (
    <section className="flex max-w-3xl flex-col gap-4" aria-labelledby="especial-titulo">
      <h2 id="especial-titulo" className="text-display-md">
        {t("T-2542")}
      </h2>
      <p className="text-sm text-tinta-suave">{t("T-2544")}</p>
      <ActionForm action={createSpecialBadgeAction} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm">
          <span className="eyebrow text-xs">{name}</span>
          <input name="name" required maxLength={80} className={controlClass} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="eyebrow text-xs">{description}</span>
          <input name="description" maxLength={300} className={controlClass} />
        </label>
        <fieldset className="flex flex-col gap-2">
          <legend className="eyebrow text-xs">{link}</legend>
          <div className="flex flex-wrap items-end gap-4">
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" name="vinculo" value="ocasion" defaultChecked />
              {occasion}
            </label>
            <select name="occasionId" aria-label={occasion} className={controlClass}>
              <option value="">—</option>
              {occasions.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.title}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-end gap-4">
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" name="vinculo" value="reto" />
              {challenge}
            </label>
            <select name="challengeId" aria-label={challenge} className={controlClass}>
              <option value="">—</option>
              {challenges.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.title}
                </option>
              ))}
            </select>
          </div>
        </fieldset>
        <AdminSubmitButton type="submit" className="boton-primario self-start">
          {t("T-2542")}
        </AdminSubmitButton>
      </ActionForm>
    </section>
  );
}
