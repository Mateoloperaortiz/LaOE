import type { listOpenCalls } from "@/modules/crm";
import { Cartel } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";

type Call = Awaited<ReturnType<typeof listOpenCalls>>[number];

type Standing = { onLeave: boolean; inGroup: boolean; applied: boolean };

export function OpenCall({
  call,
  group,
  standing,
}: {
  call: Call;
  group: string;
  /** Lo que impide apuntarse: la licencia, estar ya en el grupo o haberse inscrito. */
  standing: Standing;
}) {
  const [firstCome, manual] = tList("T-905");
  return (
    <Cartel variante="navy" titulo={call.title} eyebrow={group} nivel="h3">
      <p className="text-sm">
        {call.capacity !== null
          ? t("T-897", { cupo: call.capacity, fecha: formatDate(call.closesAt) })
          : t("T-898", { fecha: formatDate(call.closesAt) })}
      </p>
      <p className="text-sm">{call.selection === "FIRST_COME" ? firstCome : manual}</p>
      <CallAction callId={call.id} group={group} standing={standing} />
    </Cartel>
  );
}

function CallAction({
  callId,
  group,
  standing,
}: {
  callId: string;
  group: string;
  standing: Standing;
}) {
  if (standing.onLeave) return <p className="text-sm">{t("T-2041")}</p>;
  if (standing.inGroup) {
    return <p className="text-sm font-semibold">{t("T-900", { grupo: group })}</p>;
  }
  if (standing.applied) return <p className="text-sm font-semibold">{t("T-903")}</p>;
  return (
    <Link href={`/app/convocatorias/${callId}`} className="boton-calido mt-2 self-start">
      {t("T-146")}
    </Link>
  );
}
