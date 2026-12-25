import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireAdminAreaRoles } from "@/app/_authz/admin-area";
import { single } from "@/app/_lib/search";
import { listPeopleWithPassword } from "@/modules/identity";
import {
  listCommitteesForSelection,
  listInternalRoster,
  listSignInMemberIds,
  listTermRoster,
  type RosterMember,
} from "@/modules/people";
import { getCurrentTerm } from "@/modules/terms";
import { Insignia, ProgressBar } from "@/shared/brand";
import { t } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { IssueGrantPanel } from "../IssueGrantPanel";
import { activationProgress, type CommitteeProgress } from "./progreso";

export const metadata: Metadata = { title: t("T-2128") };

const PATH = "/admin/personas/activacion";

/**
 * Jornada de activación (ADR-051): un QR vivo a la vez, el de la persona elegida. Una hoja con varios
 * enlaces sería una pila de secretos con una hora de vida cada uno.
 */
export default async function ActivationPage({
  searchParams,
}: PageProps<"/admin/personas/activacion">) {
  const roles = await requireAdminAreaRoles(PATH);
  if (!roles.isAdmin && !roles.isBoard) {
    redirect("/admin");
  }
  const params = await searchParams;
  const committeeSlug = single(params.comite);
  const [committees, current, roster, eligibleIds] = await Promise.all([
    listCommitteesForSelection(),
    getCurrentTerm(),
    committeeSlug ? listInternalRoster(committeeSlug) : null,
    listSignInMemberIds(),
  ]);
  const termRoster = current ? await listTermRoster(current.id) : [];
  const withPassword = await listPeopleWithPassword([
    ...new Set([...eligibleIds, ...termRoster.map((row) => row.personId)]),
  ]);
  const { people, activated, byCommittee } = activationProgress(
    eligibleIds,
    termRoster,
    withPassword,
  );
  const progressText = t("T-2138", { activadas: activated, personas: people });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-display-lg">{t("T-2128")}</h1>
        <p className="max-w-prose">{t("T-2129")}</p>
      </div>

      {current ? (
        <section aria-label={t("T-2128")} className="flex max-w-md flex-col gap-2">
          <p className="text-titulo-lg">{progressText}</p>
          <ProgressBar
            value={activated}
            maximum={people}
            name={t("T-2128")}
            valueText={progressText}
          />
        </section>
      ) : (
        <p className="text-tinta-suave">{t("T-2140")}</p>
      )}

      <nav aria-label={t("T-2135")} className="flex flex-wrap gap-2">
        {committees.map((item) => (
          <CommitteeLink
            key={item.id}
            committee={item}
            active={item.slug === committeeSlug}
            progress={byCommittee.get(item.id)}
          />
        ))}
      </nav>

      {roster ? (
        <Members
          members={roster.members}
          chosenId={single(params.persona)}
          withPassword={withPassword}
          base={`${PATH}?comite=${encodeURIComponent(committeeSlug)}`}
        />
      ) : (
        <p className="text-tinta-suave">{t("T-2136")}</p>
      )}
    </div>
  );
}

function CommitteeLink({
  committee: { id, slug, name },
  active,
  progress,
}: {
  committee: { id: string; slug: string; name: string };
  active: boolean;
  progress: CommitteeProgress | undefined;
}) {
  return (
    <Link
      href={`${PATH}?comite=${encodeURIComponent(slug)}`}
      aria-current={active ? "page" : undefined}
      aria-describedby={progress ? `avance-${id}` : undefined}
      className={`rounded-full px-3 py-1 text-sm no-underline ${
        active ? "bg-oe-navy text-oe-paper" : "border border-borde"
      }`}
    >
      {name}
      {progress ? (
        <>
          {" "}
          <span id={`avance-${id}`} className="tabular-nums opacity-70">
            {progress.activated}/{progress.total}
          </span>
          <span className="sr-only">
            {" "}
            {t("T-2139", { activadas: progress.activated, total: progress.total, comité: name })}
          </span>
        </>
      ) : null}
    </Link>
  );
}

function Members({
  members,
  chosenId,
  withPassword,
  base,
}: {
  members: RosterMember[];
  chosenId: string;
  withPassword: ReadonlySet<string>;
  base: string;
}) {
  const chosen = members.find((item) => item.personId === chosenId);
  return (
    <div className="flex flex-col gap-6 md:flex-row">
      <ul className="flex list-none flex-col gap-1 p-0 md:w-72">
        {members.map((item) => (
          <li key={item.personId}>
            <Link
              href={`${base}&persona=${item.personId}`}
              aria-current={item === chosen ? "true" : undefined}
              className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 no-underline ${
                item === chosen ? "bg-fondo-suave" : ""
              }`}
            >
              <span>{item.preferredName ?? item.fullName}</span>
              {withPassword.has(item.personId) ? null : (
                <Insignia background="amarillo">{t("T-2137")}</Insignia>
              )}
            </Link>
          </li>
        ))}
      </ul>
      {chosen ? (
        <section aria-label={chosen.fullName} className="flex flex-1 flex-col gap-4">
          <h2 className="text-titulo-lg">{chosen.fullName}</h2>
          {withPassword.has(chosen.personId) ? (
            <p className="rounded-xl bg-oe-yellow-soft px-4 py-3 text-oe-navy">{t("T-2131")}</p>
          ) : null}
          <IssueGrantPanel
            key={chosen.personId}
            personId={chosen.personId}
            returnTo={`${base}&persona=${chosen.personId}`}
          />
          <Link href={base} className="text-enlace text-sm underline underline-offset-4">
            {t("T-2130")}
          </Link>
        </section>
      ) : null}
    </div>
  );
}
