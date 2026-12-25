import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireAdminAreaRoles } from "@/app/_authz/admin-area";
import { decidesAs } from "@/app/_authz/seats";
import { ResultBanner } from "@/app/admin/_kit/ResultBanner";
import { getMatchCap, listPredictionMatches } from "@/modules/predictions";
import { tList } from "@/shared/copy";
import { Button } from "@/shared/ui/Button";
import { Field, TextInput } from "@/shared/ui/Field";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { EmptyState } from "@/shared/ui/States";
import { Match } from "./_ui/Match";
import { setCapAction } from "./actions";

// Los pronósticos del Athletic en la Operación (ADR-197): quien lidera el Athletic crea, abre,
// resuelve y cancela los pronósticos de cada partido; quien decide por la VP de Gestión Humana fija
// el tope por persona y por partido.

const [pageTitle] = tList("T-5146");
export const metadata: Metadata = { title: pageTitle };

export default async function Page({ searchParams }: PageProps<"/admin/pronosticos">) {
  const roles = await requireAdminAreaRoles("/admin/pronosticos");
  const setsCap = decidesAs(roles, "VP_GH");
  if (!roles.leadsAthletic && !setsCap) redirect("/admin");
  const query = await searchParams;
  const now = new Date();
  const [matches, cap] = await Promise.all([listPredictionMatches(now), getMatchCap()]);
  const [heading, intro, capTitle, capLabel, saveCapLabel, noCapText, currentCapText] =
    tList("T-5146");

  return (
    <div className="flex flex-col gap-6">
      <ScreenHeader title={heading} description={intro} />
      <ResultBanner query={query} />
      <p className="text-sm">
        {cap === null ? noCapText : currentCapText.replace("{n}", String(cap))}
      </p>
      {setsCap ? (
        <form action={setCapAction} className="flex flex-wrap items-end gap-3">
          <h2 className="w-full text-display-md">{capTitle}</h2>
          <Field id="pronosticos-tope" label={capLabel}>
            <TextInput
              id="pronosticos-tope"
              name="cap"
              type="number"
              min={1}
              max={1000}
              required
              defaultValue={cap ?? ""}
            />
          </Field>
          <Button type="submit" variant="secundaria" area="operacion">
            {saveCapLabel}
          </Button>
        </form>
      ) : null}
      {matches.length === 0 ? <EmptyState title={tList("T-5147")[10]} /> : null}
      {matches.map((match) => (
        <Match key={match.id} match={match} now={now} managed={roles.leadsAthletic} />
      ))}
    </div>
  );
}
