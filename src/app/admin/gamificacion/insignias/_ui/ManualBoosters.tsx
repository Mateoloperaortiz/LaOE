import { BOOSTER_STATES, type listBoostersForTerm } from "@/modules/participation";
import type { getPeopleByIds, searchPeople } from "@/modules/people";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { ScrollRegion } from "../../_ui/ScrollRegion";
import { grantBoosterAction, revokeBoosterAction } from "../actions";

type TermBooster = Awaited<ReturnType<typeof listBoostersForTerm>>[number];
type People = Awaited<ReturnType<typeof getPeopleByIds>>;

export function PersonSearch({
  termId,
  query,
  found,
  selected,
}: {
  termId: string;
  query: string;
  found: Awaited<ReturnType<typeof searchPeople>>;
  selected: string;
}) {
  return (
    <>
      <ActionForm
        key={query}
        action="/admin/gamificacion/insignias"
        method="get"
        className="flex flex-wrap items-end gap-2"
      >
        <input type="hidden" name="termId" value={termId} />
        <label className="flex flex-col gap-1 text-sm">
          <span className="eyebrow text-xs">{tList("T-2546")[0]}</span>
          <input
            name="q"
            defaultValue={query}
            className="rounded-xl border-2 border-borde bg-fondo px-3 py-2"
            placeholder={t("T-264")}
          />
        </label>
        <AdminSubmitButton type="submit" className="boton-secundario">
          {t("T-250")}
        </AdminSubmitButton>
      </ActionForm>

      {query && found.length === 0 ? <p className="text-tinta-suave">{t("T-256")}</p> : null}
      {found.length > 0 ? (
        <ul className="flex list-none flex-wrap gap-2 p-0">
          {found.map((item) => (
            <li key={item.id} className="rounded-full border border-borde px-3 py-1 text-sm">
              <Link
                href={`/admin/gamificacion/insignias?termId=${termId}&q=${encodeURIComponent(query)}&persona=${item.id}`}
                className={item.id === selected ? "font-bold" : "font-semibold"}
              >
                {item.fullName.trim()}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

export function GrantBoosterForm({
  termId,
  personId,
  name,
}: {
  termId: string;
  personId: string;
  name: string | undefined;
}) {
  const [person, kind, reason] = tList("T-2546");
  const [plus50, plus100] = tList("T-2451");
  return (
    <ActionForm action={grantBoosterAction} className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="personId" value={personId} />
      <input type="hidden" name="termId" value={termId} />
      <p className="w-full text-sm">
        {person}: <span className="font-semibold">{name}</span>
      </p>
      <label className="flex flex-col gap-1 text-sm">
        <span className="eyebrow text-xs">{kind}</span>
        <select name="kind" className="rounded-xl border-2 border-borde bg-fondo px-3 py-2">
          <option value="PLUS_50">{plus50}</option>
          <option value="PLUS_100">{plus100}</option>
        </select>
      </label>
      <label className="flex min-w-56 flex-1 flex-col gap-1 text-sm">
        <span className="eyebrow text-xs">{reason}</span>
        <input
          name="reason"
          required
          maxLength={300}
          className="rounded-xl border-2 border-borde bg-fondo px-3 py-2"
        />
      </label>
      <AdminSubmitButton type="submit" className="boton-primario">
        {t("T-2545")}
      </AdminSubmitButton>
    </ActionForm>
  );
}

function originText(origin: TermBooster["origin"]): string {
  if (origin?.kind === "ACHIEVEMENT") return t("T-2467", { origen: origin.label });
  if (origin?.kind === "MANUAL") return t("T-2468", { motivo: origin.reason });
  return "—";
}

export function BoosterTable({
  termId,
  boosters,
  people,
}: {
  termId: string;
  boosters: readonly TermBooster[];
  people: People;
}) {
  const states = tLabels("T-2455", BOOSTER_STATES);
  const [person, kind, reason] = tList("T-2546");
  const [plus50, plus100] = tList("T-2451");
  const [revoke, revokeReason] = tList("T-2547");
  return (
    <ScrollRegion>
      <table className="w-full min-w-[40rem] border-collapse text-sm">
        <thead>
          <tr className="border-b border-borde text-left">
            <th className="py-2 pr-4">{person}</th>
            <th className="py-2 pr-4">{kind}</th>
            <th className="py-2 pr-4">{tList("T-2518")[1]}</th>
            <th className="py-2 pr-4">{tList("T-2533")[4]}</th>
            <th className="py-2 pr-4">{reason}</th>
            <th className="py-2" aria-label={revoke} />
          </tr>
        </thead>
        <tbody>
          {boosters.map((item) => (
            <tr key={item.id} className="border-b border-borde align-top">
              <td className="py-2 pr-4 font-semibold">
                {people.get(item.personId)?.fullName?.trim() ?? item.personId}
              </td>
              <td className="py-2 pr-4">{item.kind === "PLUS_100" ? plus100 : plus50}</td>
              <td className="py-2 pr-4">{states[item.state] ?? item.state}</td>
              <td className="py-2 pr-4">{formatDate(item.expiresAt)}</td>
              <td className="py-2 pr-4">{originText(item.origin)}</td>
              <td className="py-2">
                {item.state === "AVAILABLE" ? (
                  <ActionForm action={revokeBoosterAction} className="flex items-center gap-2">
                    <input type="hidden" name="boosterId" value={item.id} />
                    <input type="hidden" name="termId" value={termId} />
                    <input
                      name="reason"
                      required
                      maxLength={300}
                      placeholder={revokeReason}
                      aria-label={revokeReason}
                      className="rounded-xl border-2 border-borde bg-fondo px-3 py-1 text-sm"
                    />
                    <AdminSubmitButton
                      type="submit"
                      className="boton-secundario min-h-8 px-3 py-1 text-sm"
                    >
                      {revoke}
                    </AdminSubmitButton>
                  </ActionForm>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}
