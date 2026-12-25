import type { Metadata } from "next";
import { single, withQuery } from "@/app/_lib/search";
import { LabeledField } from "@/app/admin/_kit/fields";
import { PlainTableHead } from "@/app/admin/_kit/table";
import { resolveTerm } from "@/app/admin/_kit/terms";
import { requireAdminActor } from "@/modules/identity";
import { CHALLENGE_KINDS, type ChallengeState, listChallengesAdmin } from "@/modules/participation";
import { Pagination } from "@/shared/admin-kit";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { AdminTableRegion } from "@/shared/admin-kit/AdminTableRegion";
import { optionsOf } from "@/shared/admin-kit/options";
import type { FilterOption } from "@/shared/admin-kit/types";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { controlClass } from "@/shared/ui/field-class";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";

// Lista de retos del admin (ADR-067): filtros por semestre, estado y formato.

export const metadata: Metadata = { title: tList("T-2405")[1] };

const PAGE_SIZE = 50;
const STATES = [
  "DRAFT",
  "SCHEDULED",
  "OPEN",
  "CLOSED",
  "CANCELLED",
] as const satisfies readonly ChallengeState[];

type ChallengeRow = Awaited<ReturnType<typeof listChallengesAdmin>>["rows"][number];

function FilterSelect({
  name,
  label,
  value,
  blank,
  options,
}: {
  name: string;
  label: string;
  value: string;
  blank?: string;
  options: readonly FilterOption[];
}) {
  return (
    <LabeledField label={label}>
      <select name={name} defaultValue={value} className={controlClass}>
        {blank === undefined ? null : <option value="">{blank}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </LabeledField>
  );
}

function ChallengeTable({
  title,
  rows,
  kindLabels,
  stateLabels,
}: {
  title: string;
  rows: readonly ChallengeRow[];
  kindLabels: Readonly<Record<ChallengeRow["kind"], string>>;
  stateLabels: Readonly<Record<ChallengeState, string>>;
}) {
  const columns = tList("T-2582");
  return (
    <AdminTableRegion label={title}>
      <table className="admin-data-table w-full text-sm">
        <PlainTableHead columns={columns} />
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-borde border-t">
              <td data-label={columns[0]} className="py-2 pr-4 font-semibold">
                <Link href={`/admin/gamificacion/retos/${row.id}`}>{row.title}</Link>
              </td>
              <td data-label={columns[1]} className="py-2 pr-4">
                {kindLabels[row.kind] ?? row.kind}
              </td>
              <td data-label={columns[2]} className="py-2 pr-4">
                {stateLabels[row.state] ?? row.state}
              </td>
              <td data-label={columns[3]} className="py-2 pr-4 whitespace-nowrap">
                {formatDateTime(row.opensAt)}
              </td>
              <td data-label={columns[4]} className="py-2 pr-4 whitespace-nowrap">
                {formatDateTime(row.closesAt)}
              </td>
              <td data-label={columns[5]} className="py-2 pr-4 tabular-nums">
                {row.basePoints}
              </td>
              <td data-label={columns[6]} className="py-2 pr-4 tabular-nums">
                {row.participants}
              </td>
              <td data-label={columns[7]} className="py-2 pr-4 tabular-nums">
                {row.pending}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </AdminTableRegion>
  );
}

export default async function RetosPage({ searchParams }: PageProps<"/admin/gamificacion/retos">) {
  await requireAdminActor("/admin/gamificacion/retos");
  const search = await searchParams;
  const estado = single(search.estado);
  const formato = single(search.formato);
  const page = Math.max(1, Number.parseInt(single(search.pagina) || "1", 10) || 1);
  const { terms, term } = await resolveTerm(search.termId);
  const filters = tList("T-2565");
  const kindLabels = tLabels("T-2409", CHALLENGE_KINDS);
  const stateLabels = tLabels("T-2511", STATES);
  const [title, empty] = tList("T-2574");

  const result = term
    ? await listChallengesAdmin({
        termId: term.id,
        state: STATES.find((value) => value === estado),
        kind: CHALLENGE_KINDS.find((value) => value === formato),
        page,
        pageSize: PAGE_SIZE,
      })
    : { rows: [], total: 0 };
  const hrefFor = (n: number) =>
    withQuery("/admin/gamificacion/retos", {
      ...(term && { termId: term.id }),
      ...(estado && { estado }),
      ...(formato && { formato }),
      pagina: String(n),
    });

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-display-lg">{title}</h1>
          <DoneNotice look="blue">{single(search.guardado) === "1" ? t("T-259") : null}</DoneNotice>
          <ErrorNotice>{single(search.error)}</ErrorNotice>
        </div>
        <Link href="/admin/gamificacion/retos/nuevo" className="boton-calido">
          {t("T-2503")}
        </Link>
      </header>

      <ActionForm
        key={JSON.stringify([term?.id ?? "", estado, formato])}
        action="/admin/gamificacion/retos"
        method="get"
        className="flex flex-wrap items-end gap-3"
      >
        <FilterSelect
          name="termId"
          label={filters[0]}
          value={term?.id ?? ""}
          options={terms.map((item) => ({ value: item.id, label: item.code }))}
        />
        <FilterSelect
          name="estado"
          label={filters[1]}
          value={estado}
          blank="—"
          options={optionsOf(STATES, stateLabels)}
        />
        <FilterSelect
          name="formato"
          label={filters[2]}
          value={formato}
          blank="—"
          options={optionsOf(CHALLENGE_KINDS, kindLabels)}
        />
        <AdminSubmitButton type="submit" className="boton-secundario">
          {t("T-250")}
        </AdminSubmitButton>
      </ActionForm>

      {result.rows.length === 0 ? (
        <p className="text-tinta-suave">{empty}</p>
      ) : (
        <ChallengeTable
          title={title}
          rows={result.rows}
          kindLabels={kindLabels}
          stateLabels={stateLabels}
        />
      )}
      <Pagination
        page={page}
        totalPages={Math.max(1, Math.ceil(result.total / PAGE_SIZE))}
        hrefFor={hrefFor}
      />
    </div>
  );
}
