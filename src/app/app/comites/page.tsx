import type { Metadata } from "next";
import { roleInCommittee } from "@/app/_lib/person-labels";
import { single } from "@/app/_lib/search";
import { excerpt } from "@/modules/content";
import { requireActor } from "@/modules/identity";
import { getCurrentMembership, listInternalCommittees, myCandidacies } from "@/modules/people";
import { t } from "@/shared/copy";
import { Candidacies } from "./_ui/Candidacies";
import { CommitteeDirectory } from "./CommitteeDirectory";

export const metadata: Metadata = { title: t("T-309") };

export default async function CommitteesPage({ searchParams }: PageProps<"/app/comites">) {
  const actor = await requireActor("/app/comites");
  const [mine, all, candidacies, query] = await Promise.all([
    getCurrentMembership(actor.personId),
    listInternalCommittees(),
    myCandidacies(actor.personId),
    searchParams,
  ]);
  const mineIds = new Set(mine.committees.map((item) => item.committeeId));
  const byId = new Map(all.map((item) => [item.id, item]));
  return (
    <>
      <CommitteeDirectory
        mine={mine.committees.map((item) => ({
          id: item.committeeId,
          slug: item.committeeSlug,
          name: item.committeeName,
          logoKey: byId.get(item.committeeId)?.logoKey ?? null,
          summary: roleInCommittee(item, item.committeeName),
        }))}
        others={all
          .filter((item) => !mineIds.has(item.id))
          .map((item) => ({
            id: item.id,
            slug: item.slug,
            name: item.name,
            logoKey: item.logoKey,
            summary: excerpt(item.presentation ?? "", 220),
          }))}
      />
      <Candidacies
        candidacies={candidacies}
        committees={all}
        error={single(query.error)}
        saved={query.guardado === "1"}
      />
    </>
  );
}
