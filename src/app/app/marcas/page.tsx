import { createId } from "@paralleldrive/cuid2";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { single, withQuery } from "@/app/_lib/search";
import {
  BRAND_STATUSES,
  brandFormFor,
  getBrandCommitment,
  listBrandCommitments,
} from "@/modules/crm";
import { requireActor } from "@/modules/identity";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDay, todayKey } from "@/shared/lib/dates";
import { AppLink } from "@/shared/ui/AppLink";
import { Badge } from "@/shared/ui/Badge";
import { Banner } from "@/shared/ui/Banner";
import { Button, buttonClass } from "@/shared/ui/Button";
import { Field, Select } from "@/shared/ui/Field";
import { ChevronRightIcon } from "@/shared/ui/icons/ChevronRightIcon";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { BriefForm } from "./BriefForm";
import { CommitmentDetail } from "./CommitmentDetail";

const path = "/app/marcas";
const labels = tLabels("T-5563", BRAND_STATUSES);
const [create, back, , showAll, expired, empty, help] = tList("T-5565");
const [committeeLabel] = tList("T-5566");
const [, , , noResults] = tList("T-5582");
const [, , choose, all, filter, any, state] = tList("T-5581");
const tones = {
  PENDING: "neutral",
  IN_PROGRESS: "info",
  DELIVERED: "warning",
  CONFIRMED: "success",
} as const;

export const metadata: Metadata = { title: t("T-5561") };

type Board = NonNullable<Awaited<ReturnType<typeof listBrandCommitments>>>;

function StatusBadge({ status }: { status: Board["rows"][number]["status"] }) {
  return <Badge tone={tones[status]}>{labels[status]}</Badge>;
}

function BoardFilters({
  committees,
  committeeId,
  status,
}: {
  committees: Board["committees"];
  committeeId: string;
  status: string;
}) {
  return (
    <form method="get" action={path} className="flex flex-wrap items-end gap-3">
      {committees.length > 1 && (
        <Field id="comite" label={committeeLabel} className="flex-1 basis-48">
          <Select id="comite" name="comite" defaultValue={committeeId}>
            <option value="">{all}</option>
            {committees.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <Field id="estado" label={state} className="flex-1 basis-44 sm:max-w-xs">
        <Select id="estado" name="estado" defaultValue={status}>
          <option value="">{any}</option>
          {BRAND_STATUSES.map((item) => (
            <option key={item} value={item}>
              {labels[item]}
            </option>
          ))}
        </Select>
      </Field>
      <Button variant="secondary" type="submit">
        {filter}
      </Button>
      {(status || committeeId) && (
        <AppLink href={path} className={buttonClass({ variant: "link" })}>
          {showAll}
        </AppLink>
      )}
    </form>
  );
}

function CommitmentRow({ row, today }: { row: Board["rows"][number]; today: string }) {
  const overdue = row.dueOn < today && (row.status === "PENDING" || row.status === "IN_PROGRESS");
  return (
    <AppLink
      href={withQuery(path, { id: row.id })}
      className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-control px-3 py-4 text-tinta no-underline hover:bg-relleno sm:grid-cols-[minmax(0,1fr)_auto_auto]"
    >
      <span className="flex min-w-0 flex-col gap-1 [overflow-wrap:anywhere]">
        <strong className="font-semibold text-titulo">{row.title}</strong>
        <span className="text-secundario text-tinta-secundaria">
          {row.brand} · {row.committee} · {row.channel}
        </span>
      </span>
      <span className="flex flex-wrap items-center gap-2 sm:flex-col sm:items-end">
        <StatusBadge status={row.status} />
        <span
          className={
            overdue
              ? "text-secundario font-semibold text-error"
              : "text-secundario text-tinta-secundaria"
          }
        >
          {overdue && <>{expired} · </>}
          {formatDay(row.dueOn)}
        </span>
      </span>
      <ChevronRightIcon
        size={17}
        className="col-start-2 row-span-2 row-start-1 text-tinta-secundaria sm:col-start-3 sm:row-span-1"
      />
    </AppLink>
  );
}

function CommitmentList({
  board,
  committeeId,
  status,
}: {
  board: Board;
  committeeId: string;
  status: string;
}) {
  const { marketingCommittees, committees } = board;
  const onlyCommittee = marketingCommittees.length === 1 ? marketingCommittees[0] : undefined;
  const rows = board.rows.filter(
    (row) =>
      (!committeeId || row.committeeId === committeeId) && (!status || row.status === status),
  );
  const today = todayKey();
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <ScreenHeader
        title={t("T-5561")}
        description={t("T-5562")}
        actions={
          onlyCommittee ? (
            <AppLink
              className={buttonClass({})}
              href={withQuery(path, { nuevo: onlyCommittee.id })}
            >
              {create}
            </AppLink>
          ) : null
        }
      />
      {marketingCommittees.length > 1 && (
        <form method="get" action={path} className="flex flex-wrap items-end gap-3">
          <Field id="nuevo" label={choose} className="flex-1">
            <Select id="nuevo" name="nuevo" required>
              {marketingCommittees.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </Select>
          </Field>
          <Button type="submit">{create}</Button>
        </form>
      )}
      {board.rows.length > 0 && (
        <BoardFilters committees={committees} committeeId={committeeId} status={status} />
      )}
      {rows.length === 0 ? (
        <div className="grid gap-1 rounded-tarjeta bg-superficie p-5">
          <h2>{board.rows.length === 0 ? empty : noResults}</h2>
          {!board.rows.length && <p className="text-tinta-secundaria">{help}</p>}
        </div>
      ) : (
        <ul className="member-row-list m-0 list-none divide-y divide-linea-tenue rounded-tarjeta bg-superficie p-1">
          {rows.map((row) => (
            <li key={row.id}>
              <CommitmentRow row={row} today={today} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default async function BrandsPage({ searchParams }: PageProps<"/app/marcas">) {
  const actor = await requireActor(path);
  const query = await searchParams;
  const id = single(query.id);
  const committeeId = single(query.nuevo);
  const backLink = (
    <AppLink href={path} className={buttonClass({ variant: "link", className: "self-start" })}>
      {back}
    </AppLink>
  );
  if (id) {
    const row = await getBrandCommitment(actor.personId, id);
    if (!row) notFound();
    const saved = single(query.guardado);
    const error = single(query.error);
    return (
      <div className="flex min-w-0 flex-col gap-4">
        {backLink}
        {error && <Banner tone="error" title={error} />}
        {saved && <Banner tone="success" title={t(saved === "alta" ? "T-5571" : "T-5572")} />}
        <CommitmentDetail row={row} status={<StatusBadge status={row.status} />} />
      </div>
    );
  }
  if (committeeId) {
    const options = await brandFormFor(actor.personId, committeeId);
    if (!options) notFound();
    return (
      <div className="flex min-w-0 flex-col gap-4">
        {backLink}
        <ScreenHeader title={create} description={options.committee.name} />
        {!options.liaisons.length || !options.marketing.length ? (
          <Banner tone="warning" title={t("T-5576")} />
        ) : (
          <BriefForm
            key={committeeId}
            id={createId()}
            options={options}
            today={todayKey()}
            actorId={actor.personId}
          />
        )}
      </div>
    );
  }
  const board = await listBrandCommitments(actor.personId);
  if (!board) notFound();
  return (
    <CommitmentList
      board={board}
      committeeId={single(query.comite)}
      status={single(query.estado)}
    />
  );
}
