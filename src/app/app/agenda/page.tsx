import type { Metadata } from "next";
import { loadAgenda } from "@/app/_reads/agenda";
import { requireActor } from "@/modules/identity";
import { canParticipate } from "@/modules/people";
import { t } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { MemberAgenda } from "../_ui/MemberAgenda";

export const metadata: Metadata = { title: t("T-1661") };

export default async function AgendaPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await requireActor("/app/agenda");
  const participationAllowed = canParticipate(actor.membershipStatus);
  const [items, params] = await Promise.all([loadAgenda(new Date()), searchParams]);
  const selected = typeof params.actividad === "string" ? params.actividad : "";
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1>{t("T-1661")}</h1>
          <p className="mt-3 max-w-prose text-tinta-suave">{t("T-1672")}</p>
        </div>
        {participationAllowed ? (
          <Link href="/app/ajustes#calendario" className="boton-secundario">
            {t("T-308")}
          </Link>
        ) : null}
      </header>
      <Link href="/app/disponibilidad" className="self-start font-semibold underline">
        {t("T-4600")}
      </Link>
      {selected && !items.some((item) => item.key === selected) ? (
        <output>{t("T-1687")}</output>
      ) : null}
      <MemberAgenda
        items={items}
        personId={actor.personId}
        selected={selected}
        participationAllowed={participationAllowed}
      />
    </div>
  );
}
