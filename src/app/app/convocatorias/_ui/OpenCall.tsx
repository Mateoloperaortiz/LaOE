import { callTerms } from "@/app/_lib/call-terms";
import type { loadCalls } from "@/app/_reads/calls";
import { Cartel } from "@/shared/brand";
import { t } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";

export function OpenCall({
  call,
  group,
  onLeave,
}: {
  call: Awaited<ReturnType<typeof loadCalls>>["open"][number];
  group: string;
  onLeave: boolean;
}) {
  const terms = callTerms(call);
  return (
    <Cartel variant="navy" title={call.title} eyebrow={group} level="h3">
      <p className="text-sm">{terms.places}</p>
      <p className="text-sm">{terms.selection}</p>
      {call.blocked ? (
        <p className={onLeave ? "text-sm" : "text-sm font-semibold"}>{call.blocked}</p>
      ) : (
        <Link href={`/app/convocatorias/${call.id}`} className="boton-calido mt-2 self-start">
          {t("T-146")}
        </Link>
      )}
    </Cartel>
  );
}
