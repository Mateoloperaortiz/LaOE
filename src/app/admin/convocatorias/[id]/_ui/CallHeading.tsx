import { RecordForm } from "@/app/admin/_kit/RecordForm";
import { CALL_SELECTIONS, CALL_STATUSES, type getCall } from "@/modules/crm";
import type { getGroup } from "@/modules/permanence";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { Insignia } from "@/shared/brand";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Markdown } from "@/shared/ui/Markdown";
import { setStatusAction } from "../actions";

type Call = NonNullable<Awaited<ReturnType<typeof getCall>>>;

const TONE = {
  DRAFT: "sky",
  OPEN: "amarillo",
  CLOSED: "paper",
} as const satisfies Record<Call["status"], string>;

/** Título, ventana, cupo y descripción de la convocatoria, con abrir o cerrar. */
export function CallHeading({
  call,
  group,
  accepted,
  isAdmin,
}: {
  call: Call;
  group: Awaited<ReturnType<typeof getGroup>>;
  accepted: number;
  isAdmin: boolean;
}) {
  const [open, close] = tList("T-1020");
  const [firstCome, manual] = tList("T-905");
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-display-lg">{call.title}</h1>
        <Insignia fondo={TONE[call.status]}>
          {tLabels("T-1019", CALL_STATUSES)[call.status] ?? call.status}
        </Insignia>
        <Insignia fondo="sky">
          {tLabels("T-1018", CALL_SELECTIONS)[call.selection] ?? call.selection}
        </Insignia>
      </div>
      <p className="text-tinta-suave">
        {group ? (
          <Link href={`/admin/permanencia/grupos/${group.id}`} className="underline">
            {group.name}
          </Link>
        ) : null}
        {" · "}
        {formatDateTime(call.opensAt)} → {formatDateTime(call.closesAt)}
        {call.capacity !== null
          ? ` · ${t("T-1027", { aceptados: accepted, cupo: call.capacity })}`
          : ""}
      </p>
      <p className="text-sm">{call.selection === "FIRST_COME" ? firstCome : manual}</p>
      {call.description.trim() ? <Markdown source={call.description} /> : null}
      <div className="flex flex-wrap items-center gap-3">
        <RecordForm
          action={setStatusAction}
          hidden={{ callId: call.id, status: call.status === "OPEN" ? "CLOSED" : "OPEN" }}
        >
          <AdminSubmitButton className="boton-secundario min-h-10 px-4 py-2 text-sm">
            {call.status === "OPEN" ? close : open}
          </AdminSubmitButton>
        </RecordForm>
        {isAdmin ? (
          <>
            <Link href={`/admin/convocatorias?editar=${call.id}`} className="text-sm underline">
              {t("T-252")}
            </Link>
            <Link href="/admin/convocatorias" className="text-sm underline">
              {tList("T-1016")[1]}
            </Link>
          </>
        ) : null}
      </div>
    </>
  );
}
