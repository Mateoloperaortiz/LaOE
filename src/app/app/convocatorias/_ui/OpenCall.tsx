import { Cartel } from "@/shared/brand";
import { t } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { callTerms, type OpenCallView } from "./call-terms";

type Standing = { onLeave: boolean; inGroup: boolean; applied: boolean };

export function OpenCall({
  call,
  group,
  standing,
}: {
  call: OpenCallView;
  group: string;
  /** Lo que impide apuntarse: la licencia, estar ya en el grupo o haberse inscrito. */
  standing: Standing;
}) {
  const terms = callTerms(call);
  return (
    <Cartel variante="navy" titulo={call.title} eyebrow={group} nivel="h3">
      <p className="text-sm">{terms.places}</p>
      <p className="text-sm">{terms.selection}</p>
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
