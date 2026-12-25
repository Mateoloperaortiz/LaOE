import type { ReactNode } from "react";
import type { MemberEdition } from "@/modules/events";
import { findOpenRegistrationForm, isRegistered } from "@/modules/forms";
import { OCCASION_CATEGORIES, type OccasionRow, windowState } from "@/modules/participation";
import { Insignia } from "@/shared/brand";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateRange, formatDateTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { ArrowUpRightIcon } from "@/shared/ui/icons/ArrowUpRightIcon";
import { PlusIcon } from "@/shared/ui/icons/PlusIcon";
import { Markdown } from "@/shared/ui/Markdown";
import { EmptyMessage } from "./EmptyMessage";

type AgendaItem = {
  key: string;
  title: string;
  label: string;
  startsAt: Date;
  endsAt: Date | null;
  location: string;
  description: string;
} & ({ occasion: OccasionRow; edition?: never } | { edition: MemberEdition; occasion?: never });

export function agendaItems(occasions: OccasionRow[], editions: MemberEdition[]): AgendaItem[] {
  const categories = tLabels("T-521", OCCASION_CATEGORIES);
  return [
    ...occasions.map((occasion) => ({
      key: `ocasion-${occasion.id}`,
      title: occasion.title,
      label:
        occasion.kind === "ASSEMBLY" ? tList("T-522")[1] : (categories[occasion.category] ?? ""),
      startsAt: occasion.startsAt,
      endsAt: occasion.endsAt,
      location: occasion.location,
      description: occasion.description,
      occasion,
    })),
    ...editions.map((edition) => ({
      key: `edicion-${edition.id}`,
      title: edition.name,
      label: edition.event.name,
      startsAt: edition.startsAt,
      endsAt: edition.endsAt,
      location: edition.location,
      description: edition.description,
      edition,
    })),
  ].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}

export function MemberAgenda({
  items,
  personId,
  preview = false,
  selected = "",
  participationAllowed,
}: {
  items: AgendaItem[];
  personId: string;
  preview?: boolean;
  selected?: string;
  participationAllowed: boolean;
}) {
  if (!items.length)
    return (
      <div className="flex flex-col items-start gap-3">
        <EmptyMessage text={t("T-1681")} />
        <Link className="boton-secundario" href="/app/cartelera">
          {t("T-5307")}
        </Link>
      </div>
    );
  return (
    <ul className="member-agenda-list">
      {items.map((item) => (
        <li key={item.key} className="member-agenda-item">
          {preview ? (
            <Preview item={item} participationAllowed={participationAllowed} />
          ) : (
            <details id={item.key} open={selected === item.key}>
              <summary className="member-agenda-summary">
                <Summary item={item} icon={<PlusIcon />} />
              </summary>
              <div className="member-agenda-details">
                {item.occasion ? (
                  <OccasionDetails
                    occasion={item.occasion}
                    participationAllowed={participationAllowed}
                  />
                ) : (
                  <EditionDetails
                    edition={item.edition}
                    personId={personId}
                    participationAllowed={participationAllowed}
                  />
                )}
              </div>
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}

const isOpen = (occasion: OccasionRow) => windowState(occasion, new Date()) === "OPEN";

function Summary({ item, icon }: { item: AgendaItem; icon: ReactNode }) {
  const open = item.occasion && isOpen(item.occasion);
  return (
    <>
      <span>
        <small>{item.label}</small>
        {item.occasion ? (
          <span>
            <Insignia background={open ? "amarillo" : "sky"}>
              {open ? t("T-553") : t("T-554")}
            </Insignia>
          </span>
        ) : null}
        <strong>{item.title}</strong>
        <small>
          {formatDateRange(item.startsAt, item.endsAt)}
          {item.location ? ` · ${item.location}` : ""}
        </small>
      </span>
      {icon}
    </>
  );
}

function CheckInLink({ occasion }: { occasion: OccasionRow }) {
  return (
    <Link href={`/a/${occasion.publicId}`} className="boton-calido">
      {t("T-1670")}
    </Link>
  );
}

function Preview({
  item,
  participationAllowed,
}: {
  item: AgendaItem;
  participationAllowed: boolean;
}) {
  return (
    <>
      <Link
        href={`/app/agenda?actividad=${item.key}#${item.key}`}
        className="member-agenda-summary"
      >
        <Summary item={item} icon={<ArrowUpRightIcon />} />
      </Link>
      {item.occasion && participationAllowed && isOpen(item.occasion) ? (
        <div className="member-agenda-preview-action">
          <CheckInLink occasion={item.occasion} />
        </div>
      ) : null}
    </>
  );
}

function OccasionDetails({
  occasion,
  participationAllowed,
}: {
  occasion: OccasionRow;
  participationAllowed: boolean;
}) {
  const open = isOpen(occasion);
  return (
    <>
      {occasion.kind === "ASSEMBLY" ? (
        <span>
          <Insignia background="naranja">{t("T-556")}</Insignia>
        </span>
      ) : null}
      {occasion.description.trim() ? <Markdown source={occasion.description} /> : null}
      <p className="text-sm text-tinta-suave">
        {t("T-1684")}: {formatDateRange(occasion.checkInOpensAt, occasion.checkInClosesAt)}
      </p>
      {open ? null : (
        <p className="text-sm">{t("T-1671", { fecha: formatDateTime(occasion.checkInOpensAt) })}</p>
      )}
      <div className="member-agenda-actions">
        {open && participationAllowed ? <CheckInLink occasion={occasion} /> : null}
      </div>
    </>
  );
}

function EditionDetails({
  edition,
  personId,
  participationAllowed,
}: {
  edition: MemberEdition;
  personId: string;
  participationAllowed: boolean;
}) {
  return (
    <>
      {edition.audience === "MEMBERS" ? (
        <span>
          <Insignia background="sky">{t("T-380")}</Insignia>
        </span>
      ) : null}
      {edition.description.trim() ? <Markdown source={edition.description} /> : null}
      <div className="member-agenda-actions">
        {participationAllowed ? <Registration editionId={edition.id} personId={personId} /> : null}
        {participationAllowed && edition.registrationUrl ? (
          <a
            href={edition.registrationUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="boton-calido"
          >
            {t("T-020")}
          </a>
        ) : null}
        {edition.audience === "PUBLIC" ? (
          <Link
            href={`/eventos/${edition.event.slug}/${edition.slug}`}
            className="boton-secundario"
          >
            {t("T-1685")}
          </Link>
        ) : null}
      </div>
    </>
  );
}

async function Registration({ editionId, personId }: { editionId: string; personId: string }) {
  const form = await findOpenRegistrationForm(editionId);
  if (!form) return null;
  return (await isRegistered(editionId, personId)) ? (
    <p className="font-semibold">{t("T-869")}</p>
  ) : (
    <Link href={`/f/${form.slug}`} className="boton-calido">
      {t("T-019")}
    </Link>
  );
}
